package com.mjl.csp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mjl.csp.ai.SecretScanner;
import com.mjl.csp.common.ApiException;
import com.mjl.csp.security.AuthUser;
import jakarta.annotation.PostConstruct;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;

import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 片段服务：增删改查、版本、标签、评论、复用/验证/导出。
 * 全部查询都带可见性条件：本人 OR 公开 OR 所属团队。
 */
@Service
public class SnippetService {

    private static final String COLS = "s.id, s.owner_id, s.team_id, s.title, s.language, s.code, s.description, "
            + "s.env, s.dependencies, s.extra, s.visibility, s.is_verified, s.pinned, s.ref_count, s.status, "
            + "s.`views`, s.created_at, s.updated_at, u.username AS owner_name";

    private static final String ACCESS = "(s.owner_id = ? OR s.visibility = 'public' OR "
            + "(s.team_id IS NOT NULL AND s.team_id IN (SELECT tm.team_id FROM team_members tm WHERE tm.user_id = ?)))";

    private final JdbcTemplate jdbc;
    private final SearchService searchService;
    private final AiService aiService;
    private final ObjectMapper om = new ObjectMapper();

    public SnippetService(JdbcTemplate jdbc, SearchService searchService, AiService aiService) {
        this.jdbc = jdbc;
        this.searchService = searchService;
        this.aiService = aiService;
    }

    /**
     * 兼容老数据卷：如果 snippets 表是旧版 init.sql 建的、没有 views 列，启动时自动补上（最多重试约 30 秒等数据库就绪）。
     * 新装环境由 init.sql 直接带 views 列，这里查一下就直接返回。
     */
    @PostConstruct
    void ensureViewsColumn() {
        for (int attempt = 1; attempt <= 20; attempt++) {
            try {
                Integer n = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() "
                                + "AND TABLE_NAME = 'snippets' AND COLUMN_NAME = 'views'", Integer.class);
                if (n != null && n == 0) {
                    jdbc.execute("ALTER TABLE snippets ADD COLUMN `views` INT NOT NULL DEFAULT 0");
                    System.out.println("[CSP] 已为 snippets 表补上 views 列");
                }
                return;
            } catch (Exception e) {
                try {
                    Thread.sleep(1500);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
        System.out.println("[CSP] 检查 snippets.views 列失败：数据库长时间不可用");
    }

    public record Req(String title, String language, String code, String description, String env,
                      String dependencies, String extra, String visibility, Long teamId,
                      List<String> tags, Boolean force) {
    }

    public record Page(long total, int page, int size, List<Map<String, Object>> items) {
    }

    public record CommentReq(String content) {
    }

    // ======================= 查询 =======================

    public Page list(AuthUser u, int page, int size, String keyword, String language, String tag,
                     Long teamId, String scope) {
        if (page < 1) {
            page = 1;
        }
        if (size < 1) {
            size = 10;
        }
        if (size > 100) {
            size = 100;
        }

        StringBuilder where = new StringBuilder(" WHERE " + ACCESS);
        List<Object> args = new ArrayList<>();
        args.add(u.id());
        args.add(u.id());

        if (scope != null) {
            if ("mine".equals(scope)) {
                where.append(" AND s.owner_id = ?");
                args.add(u.id());
            } else if ("public".equals(scope)) {
                where.append(" AND s.visibility = 'public'");
            }
        }
        if (keyword != null && !keyword.isBlank()) {
            String like = "%" + keyword.trim() + "%";
            where.append(" AND (s.title LIKE ? OR s.description LIKE ? OR s.code LIKE ?)");
            args.add(like);
            args.add(like);
            args.add(like);
        }
        if (language != null && !language.isBlank()) {
            where.append(" AND s.language = ?");
            args.add(language.trim());
        }
        if (teamId != null) {
            where.append(" AND s.team_id = ?");
            args.add(teamId);
        }
        if (tag != null && !tag.isBlank()) {
            where.append(" AND EXISTS (SELECT 1 FROM snippet_tags st JOIN tags t ON t.id = st.tag_id "
                    + "WHERE st.snippet_id = s.id AND t.name = ?)");
            args.add(tag.trim());
        }

        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM snippets s" + where, Long.class, args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(size);
        pageArgs.add((page - 1) * size);

        List<Map<String, Object>> items = jdbc.query(
                "SELECT " + COLS + " FROM snippets s LEFT JOIN users u ON u.id = s.owner_id" + where
                        + " ORDER BY s.pinned DESC, s.updated_at DESC LIMIT ? OFFSET ?",
                (rs, i) -> map(rs), pageArgs.toArray());
        for (Map<String, Object> item : items) {
            item.put("tags", tagsOf(((Number) item.get("id")).longValue()));
        }
        return new Page(total == null ? 0 : total, page, size, items);
    }

    public Map<String, Object> detail(long id, AuthUser u) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT " + COLS + " FROM snippets s LEFT JOIN users u ON u.id = s.owner_id WHERE s.id = ? AND " + ACCESS,
                (rs, i) -> map(rs), id, u.id(), u.id());
        if (rows.isEmpty()) {
            throw new ApiException(404, "片段不存在或无权访问");
        }
        Map<String, Object> m = rows.get(0);
        m.put("tags", tagsOf(id));
        return m;
    }

    /** 详情页打开一次浏览次数 +1（其他内部调用 detail() 不计数）。 */
    public Map<String, Object> view(long id, AuthUser u) {
        Map<String, Object> m = detail(id, u);
        long views = m.get("views") == null ? 0 : ((Number) m.get("views")).longValue();
        jdbc.update("UPDATE snippets SET `views` = ? WHERE id = ?", views + 1, id);
        m.put("views", views + 1);
        return m;
    }

    public List<String> tagsOf(long snippetId) {
        return jdbc.queryForList(
                "SELECT t.name FROM tags t JOIN snippet_tags st ON st.tag_id = t.id "
                        + "WHERE st.snippet_id = ? ORDER BY t.name", String.class, snippetId);
    }

    public List<Map<String, Object>> listVersions(long id, AuthUser u) {
        detail(id, u);
        return jdbc.queryForList(
                "SELECT version_no, title, code, change_note, created_at FROM snippet_versions "
                        + "WHERE snippet_id = ? ORDER BY version_no DESC", id);
    }

    // ======================= 新增 / 修改 / 删除 =======================

    public Map<String, Object> create(Req r, AuthUser u) {
        requireTitleAndCode(r);
        scanOrThrow(r.code(), r.force());

        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.update(con -> {
            PreparedStatement ps = con.prepareStatement(
                    "INSERT INTO snippets (owner_id, team_id, title, language, code, description, env, "
                            + "dependencies, extra, visibility) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    Statement.RETURN_GENERATED_KEYS);
            ps.setLong(1, u.id());
            if (r.teamId() == null) {
                ps.setNull(2, Types.BIGINT);
            } else {
                ps.setLong(2, r.teamId());
            }
            ps.setString(3, r.title().trim());
            ps.setString(4, nvl(r.language()));
            ps.setString(5, r.code());
            ps.setString(6, nvl(r.description()));
            ps.setString(7, nvl(r.env()));
            ps.setString(8, nvl(r.dependencies()));
            ps.setString(9, nvl(r.extra()));
            ps.setString(10, visibility(r.visibility()));
            return ps;
        }, keyHolder);
        Number key = keyHolder.getKey();
        if (key == null) {
            throw new ApiException(500, "保存失败，未获取到片段编号");
        }
        long id = key.longValue();

        jdbc.update("INSERT INTO snippet_versions (snippet_id, version_no, title, code, change_note) "
                + "VALUES (?,?,?,?,?)", id, 1, r.title().trim(), r.code(), "初始版本");
        saveTags(id, r.tags());
        tryIndex(id);
        aiService.annotateAsync(id, r.code(), nvl(r.language()), u.id());
        return detail(id, u);
    }

    public Map<String, Object> update(long id, Req r, AuthUser u) {
        Map<String, Object> current = detail(id, u);
        if (((Number) current.get("ownerId")).longValue() != u.id() && !u.isAdmin()) {
            throw new ApiException(403, "只有创建者可以修改");
        }
        requireTitleAndCode(r);
        scanOrThrow(r.code(), r.force());

        int nextVersion = nextVersion(id);
        jdbc.update("UPDATE snippets SET title = ?, language = ?, code = ?, description = ?, env = ?, "
                        + "dependencies = ?, extra = ?, visibility = ?, team_id = ? WHERE id = ?",
                r.title().trim(), nvl(r.language()), r.code(), nvl(r.description()), nvl(r.env()),
                nvl(r.dependencies()), nvl(r.extra()), visibility(r.visibility()),
                r.teamId(), id);
        jdbc.update("INSERT INTO snippet_versions (snippet_id, version_no, title, code, change_note) "
                + "VALUES (?,?,?,?,?)", id, nextVersion, r.title().trim(), r.code(),
                nvl(r.description()).isBlank() ? "编辑保存" : r.description());
        saveTags(id, r.tags());
        tryIndex(id);
        aiService.annotateAsync(id, r.code(), nvl(r.language()), u.id());
        return detail(id, u);
    }

    public void delete(long id, AuthUser u) {
        Map<String, Object> current = detail(id, u);
        if (((Number) current.get("ownerId")).longValue() != u.id() && !u.isAdmin()) {
            throw new ApiException(403, "只有创建者可以删除");
        }
        jdbc.update("DELETE FROM snippets WHERE id = ?", id);
    }

    public Map<String, Object> rollback(long id, int versionNo, AuthUser u) {
        Map<String, Object> current = detail(id, u);
        if (((Number) current.get("ownerId")).longValue() != u.id() && !u.isAdmin()) {
            throw new ApiException(403, "只有创建者可以回滚");
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT title, code FROM snippet_versions WHERE snippet_id = ? AND version_no = ?", id, versionNo);
        if (rows.isEmpty()) {
            throw new ApiException(404, "版本不存在");
        }
        String title = String.valueOf(rows.get(0).get("title"));
        String code = String.valueOf(rows.get(0).get("code"));
        int nextVersion = nextVersion(id);
        jdbc.update("UPDATE snippets SET title = ?, code = ? WHERE id = ?", title, code, id);
        jdbc.update("INSERT INTO snippet_versions (snippet_id, version_no, title, code, change_note) "
                + "VALUES (?,?,?,?,?)", id, nextVersion, title, code, "回滚到 v" + versionNo);
        tryIndex(id);
        return detail(id, u);
    }

    /** 一键复用：引用计数 +1，并返回代码与语言供前端复制。 */
    public Map<String, Object> copy(long id, AuthUser u) {
        Map<String, Object> m = detail(id, u);
        jdbc.update("UPDATE snippets SET ref_count = ref_count + 1 WHERE id = ?", id);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("code", m.get("code"));
        out.put("language", m.get("language"));
        return out;
    }

    public Map<String, Object> verify(long id, AuthUser u) {
        Map<String, Object> m = detail(id, u);
        if (!"leader".equalsIgnoreCase(u.role()) && !u.isAdmin()) {
            throw new ApiException(403, "只有技术负责人或管理员可以标记验证");
        }
        jdbc.update("UPDATE snippets SET is_verified = 1 WHERE id = ?", id);
        m.put("verified", true);
        return m;
    }

    public Map<String, Object> pin(long id, AuthUser u) {
        Map<String, Object> m = detail(id, u);
        if (((Number) m.get("ownerId")).longValue() != u.id() && !u.isAdmin()) {
            throw new ApiException(403, "只有创建者可以置顶");
        }
        boolean pinned = Boolean.TRUE.equals(m.get("pinned"));
        jdbc.update("UPDATE snippets SET pinned = ? WHERE id = ?", pinned ? 0 : 1, id);
        m.put("pinned", !pinned);
        return m;
    }

    // ======================= 标签 / 评论 =======================

    public List<Map<String, Object>> allTags() {
        return jdbc.queryForList(
                "SELECT t.id, t.name, t.type, COUNT(st.snippet_id) AS count "
                        + "FROM tags t LEFT JOIN snippet_tags st ON st.tag_id = t.id "
                        + "GROUP BY t.id, t.name, t.type ORDER BY count DESC, t.name");
    }

    public List<Map<String, Object>> comments(long snippetId, AuthUser u) {
        detail(snippetId, u);
        return jdbc.queryForList(
                "SELECT c.id, c.content, c.created_at, u.username, u.display_name FROM comments c "
                        + "JOIN users u ON u.id = c.user_id WHERE c.snippet_id = ? ORDER BY c.id",
                snippetId);
    }

    public Map<String, Object> addComment(long snippetId, String content, AuthUser u) {
        detail(snippetId, u);
        if (content == null || content.isBlank()) {
            throw new ApiException("评论内容不能为空");
        }
        if (content.length() > 500) {
            throw new ApiException("评论不能超过 500 字");
        }
        jdbc.update("INSERT INTO comments (snippet_id, user_id, content) VALUES (?,?,?)",
                snippetId, u.id(), content.trim());
        List<Map<String, Object>> all = comments(snippetId, u);
        return all.get(all.size() - 1);
    }

    // ======================= 导出 =======================

    public String export(long id, String format, AuthUser u) {
        Map<String, Object> m = detail(id, u);
        if ("json".equalsIgnoreCase(format)) {
            try {
                return om.writerWithDefaultPrettyPrinter().writeValueAsString(m);
            } catch (Exception e) {
                throw new ApiException(500, "导出 JSON 失败：" + e.getMessage());
            }
        }
        StringBuilder sb = new StringBuilder();
        sb.append("# ").append(m.get("title")).append("\n\n");
        sb.append("- 语言：").append(m.get("language")).append("\n");
        sb.append("- 可见性：").append(m.get("visibility")).append("\n");
        sb.append("- 标签：").append(String.join(", ", toStrList(m.get("tags")))).append("\n");
        if (m.get("env") != null && !String.valueOf(m.get("env")).isBlank()) {
            sb.append("- 运行环境：").append(m.get("env")).append("\n");
        }
        sb.append("\n## 说明\n\n").append(nvl(m.get("description"))).append("\n\n");
        sb.append("## 代码\n\n```").append(nvl(m.get("language"))).append("\n");
        sb.append(m.get("code")).append("\n```\n");
        return sb.toString();
    }

    // ======================= 内部 =======================

    private void requireTitleAndCode(Req r) {
        if (r == null || r.title() == null || r.title().isBlank()) {
            throw new ApiException("标题不能为空");
        }
        if (r.code() == null || r.code().isBlank()) {
            throw new ApiException("代码不能为空");
        }
        if (r.title().length() > 200) {
            throw new ApiException("标题不能超过 200 字");
        }
    }

    /** 入库前密钥扫描：命中且未确认 force 时拦截（FR-11）。 */
    private void scanOrThrow(String code, Boolean force) {
        List<SecretScanner.Hit> hits = SecretScanner.scan(code);
        if (!hits.isEmpty() && !Boolean.TRUE.equals(force)) {
            String detail = hits.stream()
                    .map(h -> h.type() + "（第 " + h.line() + " 行：" + h.preview() + "）")
                    .collect(Collectors.joining("；"));
            throw new ApiException(409, "检测到疑似敏感信息：" + detail + "。请先脱敏后重试；确认保存请带 force=true");
        }
    }

    private void tryIndex(long id) {
        try {
            searchService.index(id);
        } catch (Exception e) {
            System.out.println("[CSP] 生成向量失败（不影响保存）：" + e.getMessage());
        }
    }

    private int nextVersion(long snippetId) {
        Integer max = jdbc.queryForObject(
                "SELECT COALESCE(MAX(version_no), 0) FROM snippet_versions WHERE snippet_id = ?",
                Integer.class, snippetId);
        return (max == null ? 0 : max) + 1;
    }

    private void saveTags(long snippetId, List<String> tags) {
        jdbc.update("DELETE FROM snippet_tags WHERE snippet_id = ?", snippetId);
        if (tags == null) {
            return;
        }
        for (String raw : tags) {
            if (raw == null) {
                continue;
            }
            String name = raw.trim();
            if (name.isEmpty()) {
                continue;
            }
            if (name.length() > 50) {
                name = name.substring(0, 50);
            }
            jdbc.update("INSERT IGNORE INTO tags (name, type) VALUES (?, 'custom')", name);
            Integer tagId = jdbc.queryForObject("SELECT id FROM tags WHERE name = ?", Integer.class, name);
            if (tagId != null) {
                jdbc.update("INSERT IGNORE INTO snippet_tags (snippet_id, tag_id) VALUES (?,?)", snippetId, tagId);
            }
        }
    }

    private Map<String, Object> map(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getLong("id"));
        m.put("ownerId", rs.getLong("owner_id"));
        long teamId = rs.getLong("team_id");
        m.put("teamId", rs.wasNull() ? null : teamId);
        m.put("title", rs.getString("title"));
        m.put("language", rs.getString("language"));
        m.put("code", rs.getString("code"));
        m.put("description", rs.getString("description"));
        m.put("env", rs.getString("env"));
        m.put("dependencies", rs.getString("dependencies"));
        m.put("extra", rs.getString("extra"));
        m.put("visibility", rs.getString("visibility"));
        m.put("verified", rs.getBoolean("is_verified"));
        m.put("pinned", rs.getBoolean("pinned"));
        m.put("refCount", rs.getInt("ref_count"));
        m.put("status", rs.getString("status"));
        m.put("views", rs.getInt("views"));
        m.put("ownerName", rs.getString("owner_name"));
        m.put("createdAt", rs.getString("created_at"));
        m.put("updatedAt", rs.getString("updated_at"));
        return m;
    }

    private static String nvl(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static String visibility(String v) {
        if ("public".equalsIgnoreCase(v) || "team".equalsIgnoreCase(v)) {
            return v.toLowerCase();
        }
        return "private";
    }

    @SuppressWarnings("unchecked")
    private static List<String> toStrList(Object o) {
        if (o instanceof List<?> list) {
            List<String> out = new ArrayList<>();
            for (Object x : list) {
                out.add(String.valueOf(x));
            }
            return out;
        }
        return List.of();
    }
}
