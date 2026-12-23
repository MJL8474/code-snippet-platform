package com.mjl.csp.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mjl.csp.ai.ErnieClient;
import com.mjl.csp.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * AI 能力编排：自动标注 / 逻辑解释 / 优化建议。
 * 约定：
 *   - 未配置大模型时自动降级为规则式结果，不阻塞主流程（NFR-04）；
 *   - 结果按（片段/代码 + 类型）缓存 24 小时（NFR-06）；
 *   - 每个用户每分钟最多 N 次模型调用（NFR-06）；
 *   - 每次调用都写 ai_results，便于统计 token 与效果。
 */
@Service
public class AiService {

    public static final String PROMPT_VER = "v2";

    private static final String ANNOTATE_SYSTEM =
            "你是一个代码片段管理助手。请阅读用户给出的代码，只输出一个 JSON 对象（不要 markdown 代码块，不要多余文字），格式："
                    + "{\"summary\":\"一句话中文说明，不超过60字\",\"language\":\"编程语言小写\",\"tags\":[\"标签1\",\"标签2\",\"标签3\"]}。"
                    + "标签 2-4 个，描述用途或技术点，例如：字符串处理、接口封装、SQL 优化。";
    private static final String EXPLAIN_SYSTEM =
            "你是一个代码讲解助手。请用中文分点解释用户给出的代码：1) 整体作用；2) 关键步骤；3) 输入与输出；4) 注意事项或潜在风险。"
                    + "控制在 200 字以内，不要输出与讲解无关的内容。"
                    + "最后另起一行写“最小调用示例：”，并用 ``` 代码块给出 3-6 行最小可用调用示例（沿用原代码的编程语言）。";
    private static final String OPTIMIZE_SYSTEM =
            "你是一个代码审查助手。请用中文指出用户给出的代码在可读性、性能、安全三方面值得改进的地方，每条给出具体做法。"
                    + "控制在 200 字以内，不要编造代码里没有的上下文。";

    private final JdbcTemplate jdbc;
    private final ErnieClient client;
    private final ObjectMapper om = new ObjectMapper();

    @Value("${csp.ai.rate-per-minute:20}")
    private int ratePerMinute;

    @Value("${csp.ai.cache-hours:24}")
    private int cacheHours;

    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<>();
    private final Map<Long, Deque<Long>> buckets = new ConcurrentHashMap<>();

    public record Annotation(String summary, String language, List<String> tags, String source) {
    }

    private record CacheEntry(Map<String, Object> data, long expireAt) {
    }

    public AiService(JdbcTemplate jdbc, ErnieClient client) {
        this.jdbc = jdbc;
        this.client = client;
    }

    // ======================= 自动标注 =======================

    public Annotation annotate(String code, String languageHint, long userId) {
        String key = "ann:" + md5(code) + ":" + (languageHint == null ? "" : languageHint);
        Map<String, Object> cached = cacheGet(key);
        if (cached != null) {
            return new Annotation(str(cached.get("summary")), str(cached.get("language")),
                    toList(cached.get("tags")), "cache");
        }
        if (!client.available() || !tryAcquire(userId)) {
            return ruleAnnotation(code, languageHint);
        }
        try {
            String user = "语言提示：" + (languageHint == null || languageHint.isBlank() ? "未知" : languageHint)
                    + "\n代码：\n" + cut(code, 4000);
            ErnieClient.LlmReply reply = client.chat(ANNOTATE_SYSTEM, user);
            Annotation ann = parseAnnotation(reply.text());
            if (ann != null) {
                Annotation withSource = new Annotation(ann.summary(), ann.language(), ann.tags(), "llm");
                Map<String, Object> save = new LinkedHashMap<>();
                save.put("summary", withSource.summary());
                save.put("language", withSource.language());
                save.put("tags", withSource.tags());
                cachePut(key, save);
                return withSource;
            }
        } catch (Exception e) {
            System.out.println("[CSP] AI 标注失败，走规则兜底：" + e.getMessage());
        }
        return ruleAnnotation(code, languageHint);
    }

    /** 保存片段后异步调用：补全说明/语言/标签，状态置为 active。 */
    @Async("aiExecutor")
    public void annotateAsync(long snippetId, String code, String language, long userId) {
        try {
            Annotation ann = annotate(code, language, userId);
            List<Map<String, Object>> rows = jdbc.queryForList(
                    "SELECT description, language FROM snippets WHERE id = ?", snippetId);
            if (rows.isEmpty()) {
                return;
            }
            String desc = str(rows.get(0).get("description"));
            String lang = str(rows.get(0).get("language"));
            // 命中缓存的 AI 结果（source=cache）同样是有效标注，只有规则兜底（rule）不能当真实标注
            if (!"rule".equals(ann.source())) {
                if (desc.isBlank()) {
                    jdbc.update("UPDATE snippets SET description = ? WHERE id = ?", ann.summary(), snippetId);
                }
                if (lang.isBlank()) {
                    jdbc.update("UPDATE snippets SET language = ? WHERE id = ?", ann.language(), snippetId);
                }
                Integer has = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM snippet_tags WHERE snippet_id = ?", Integer.class, snippetId);
                if (has != null && has == 0) {
                    for (String tag : ann.tags()) {
                        Integer tagId = ensureTag(tag);
                        jdbc.update("INSERT IGNORE INTO snippet_tags (snippet_id, tag_id) VALUES (?,?)", snippetId, tagId);
                    }
                }
                persist(snippetId, userId, "tag", client.model(),
                        Map.of("summary", ann.summary(), "language", ann.language(), "tags", ann.tags()), 0);
            }
            jdbc.update("UPDATE snippets SET status = 'active' WHERE id = ?", snippetId);
        } catch (Exception e) {
            System.out.println("[CSP] 异步标注异常：" + e.getMessage());
        }
    }

    // ======================= 解释 / 优化 =======================

    public Map<String, Object> explain(long snippetId, long userId) {
        return analyze(snippetId, userId, "explain");
    }

    public Map<String, Object> optimize(long snippetId, long userId) {
        return analyze(snippetId, userId, "optimize");
    }

    private Map<String, Object> analyze(long snippetId, long userId, String type) {
        String code = loadCode(snippetId, userId);
        String key = type + ":" + snippetId + ":" + PROMPT_VER + ":" + md5(code);
        Map<String, Object> cached = cacheGet(key);
        if (cached != null) {
            Map<String, Object> copy = new LinkedHashMap<>(cached);
            copy.put("cached", true);
            return copy;
        }
        if (!client.available()) {
            Map<String, Object> degraded = new LinkedHashMap<>();
            degraded.put("result", "（AI 服务未配置：请在 .env 填写 ERNIE_API_KEY 后重启后端）");
            degraded.put("degraded", true);
            degraded.put("model", client.mode());
            return degraded;
        }
        if (!tryAcquire(userId)) {
            throw new ApiException(429, "AI 调用过于频繁，请稍后再试");
        }
        String system = "explain".equals(type) ? EXPLAIN_SYSTEM : OPTIMIZE_SYSTEM;
        String user = "代码：\n" + cut(code, 4000);
        ErnieClient.LlmReply reply = client.chat(system, user);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("result", reply.text());
        result.put("model", reply.model());
        result.put("tokens", reply.tokens());
        result.put("promptVersion", PROMPT_VER);
        result.put("degraded", false);
        result.put("cached", false);
        persist(snippetId, userId, type, reply.model(), Map.of("result", reply.text()), reply.tokens());
        cachePut(key, result);
        return result;
    }

    // ======================= 状态 =======================

    public Map<String, Object> status() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("enabled", client.available());
        m.put("mode", client.mode());
        m.put("model", client.model());
        m.put("ratePerMinute", ratePerMinute);
        m.put("cacheHours", cacheHours);
        m.put("promptVersion", PROMPT_VER);
        return m;
    }

    // ======================= 内部工具 =======================

    private String loadCode(long snippetId, long userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT s.code FROM snippets s WHERE s.id = ? AND (s.owner_id = ? OR s.visibility = 'public' "
                        + "OR (s.team_id IS NOT NULL AND s.team_id IN (SELECT tm.team_id FROM team_members tm WHERE tm.user_id = ?)))",
                snippetId, userId, userId);
        if (rows.isEmpty()) {
            throw new ApiException(404, "片段不存在或无权访问");
        }
        return str(rows.get(0).get("code"));
    }

    private void persist(long snippetId, long userId, String type, String model, Object result, int tokens) {
        try {
            String json = (result instanceof String s) ? s : om.writeValueAsString(result);
            jdbc.update("INSERT INTO ai_results (snippet_id, user_id, type, model, prompt_ver, result_json, cost_tokens) "
                            + "VALUES (?,?,?,?,?,?,?)",
                    snippetId, userId, type, model, PROMPT_VER, json, tokens);
        } catch (Exception e) {
            System.out.println("[CSP] 写 ai_results 失败：" + e.getMessage());
        }
    }

    private Integer ensureTag(String name) {
        String tag = name == null ? "" : name.trim();
        if (tag.isEmpty() || tag.length() > 50) {
            tag = "其他";
        }
        jdbc.update("INSERT IGNORE INTO tags (name, type) VALUES (?, 'custom')", tag);
        Integer id = jdbc.queryForObject("SELECT id FROM tags WHERE name = ?", Integer.class, tag);
        return id == null ? 1 : id;
    }

    private Annotation parseAnnotation(String text) {
        try {
            String t = text == null ? "" : text.trim();
            int s = t.indexOf('{');
            int e = t.lastIndexOf('}');
            if (s < 0 || e <= s) {
                return null;
            }
            JsonNode root = om.readTree(t.substring(s, e + 1));
            String summary = root.path("summary").asText("");
            String language = root.path("language").asText("");
            List<String> tags = new ArrayList<>();
            JsonNode arr = root.path("tags");
            if (arr.isArray()) {
                for (JsonNode n : arr) {
                    if (tags.size() >= 4) {
                        break;
                    }
                    String v = n.asText("").trim();
                    if (!v.isEmpty()) {
                        tags.add(v);
                    }
                }
            }
            if (summary.isBlank()) {
                return null;
            }
            return new Annotation(summary, language, tags, "llm");
        } catch (Exception e) {
            return null;
        }
    }

    /** 没有大模型时的规则兜底：按特征猜语言 + 取首行注释当说明。 */
    private Annotation ruleAnnotation(String code, String languageHint) {
        String lang = (languageHint == null || languageHint.isBlank()) ? guessLanguage(code) : languageHint;
        String summary = firstComment(code);
        if (summary.isBlank()) {
            summary = "代码片段（约 " + countLines(code) + " 行，AI 标注暂不可用）";
        }
        return new Annotation(summary, lang, List.of(lang, "待人工标注"), "rule");
    }

    private static String guessLanguage(String code) {
        String c = code == null ? "" : code;
        if (c.contains("#include") || c.contains("std::") || c.contains("int main(")) {
            return "cpp";
        }
        if (c.contains("public class ") || c.contains("System.out") || c.contains("public static void main")) {
            return "java";
        }
        if (c.contains("def ") || c.contains("import ") && c.contains(":")) {
            return "python";
        }
        if (c.contains("function ") || c.contains("=>") || c.contains("const ")) {
            return "javascript";
        }
        if (c.toLowerCase().contains("select ") && c.toLowerCase().contains("from ")) {
            return "sql";
        }
        if (c.contains("<div") || c.contains("<html") || c.contains("</")) {
            return "html";
        }
        return "text";
    }

    private static String firstComment(String code) {
        if (code == null) {
            return "";
        }
        for (String line : code.split("\\n")) {
            String t = line.trim();
            if (t.startsWith("//")) {
                return t.substring(2).trim();
            }
            if (t.startsWith("#") && !t.startsWith("#include")) {
                return t.substring(1).trim();
            }
            if (t.startsWith("--")) {
                return t.substring(2).trim();
            }
            if (t.startsWith("/*")) {
                return t.substring(2).replace("*/", "").trim();
            }
            if (!t.isEmpty()) {
                break;
            }
        }
        return "";
    }

    private static int countLines(String code) {
        if (code == null || code.isEmpty()) {
            return 0;
        }
        return code.split("\\n", -1).length;
    }

    private boolean tryAcquire(long userId) {
        long now = System.currentTimeMillis();
        Deque<Long> deque = buckets.computeIfAbsent(userId, k -> new ArrayDeque<>());
        synchronized (deque) {
            while (!deque.isEmpty() && now - deque.peekFirst() > 60_000) {
                deque.pollFirst();
            }
            if (deque.size() >= ratePerMinute) {
                return false;
            }
            deque.addLast(now);
            return true;
        }
    }

    private Map<String, Object> cacheGet(String key) {
        CacheEntry e = cache.get(key);
        if (e == null) {
            return null;
        }
        if (e.expireAt() < System.currentTimeMillis()) {
            cache.remove(key);
            return null;
        }
        return e.data();
    }

    private void cachePut(String key, Map<String, Object> data) {
        cache.put(key, new CacheEntry(new LinkedHashMap<>(data), System.currentTimeMillis() + cacheHours * 3600_000L));
    }

    private static String cut(String s, int max) {
        if (s == null) {
            return "";
        }
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    @SuppressWarnings("unchecked")
    private static List<String> toList(Object o) {
        if (o instanceof List<?> list) {
            List<String> out = new ArrayList<>();
            for (Object x : list) {
                out.add(String.valueOf(x));
            }
            return out;
        }
        return List.of();
    }

    private static String md5(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] d = md.digest((s == null ? "" : s).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString((s == null ? "" : s).hashCode());
        }
    }
}
