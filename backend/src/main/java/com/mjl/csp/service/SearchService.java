package com.mjl.csp.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.mjl.csp.ai.EmbeddingUtil;
import com.mjl.csp.security.AuthUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * 检索服务（基础版）：
 *  - 关键词：MySQL LIKE + 标题/描述/代码加权打分
 *  - 语义：本地 n-gram 向量（EmbeddingUtil）+ 余弦相似度
 *  - 混合：0.6 语义 + 0.4 关键词归一化
 * 后续接入 Elasticsearch 时，只需把这三段 SQL 换成 ES 查询，接口不变。
 */
@Service
public class SearchService {

    private static final String ACCESS = "(s.owner_id = ? OR s.visibility = 'public' OR (s.team_id IS NOT NULL AND s.team_id IN (SELECT tm.team_id FROM team_members tm WHERE tm.user_id = ?)))";

    private final JdbcTemplate jdbc;
    private final ObjectMapper om = new ObjectMapper();

    @Value("${csp.embedding.dim:256}")
    private int dim;

    public SearchService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record Scored(long id, double score) {
    }

    /** 为片段生成/更新向量（保存片段后调用）。 */
    public void index(long snippetId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT title, description, code FROM snippets WHERE id = ?", snippetId);
        if (rows.isEmpty()) {
            return;
        }
        Map<String, Object> r = rows.get(0);
        String text = nvl(r.get("title")) + " " + nvl(r.get("description")) + " " + nvl(r.get("code"));
        if (text.length() > 4000) {
            text = text.substring(0, 4000);
        }
        double[] vec = EmbeddingUtil.embed(text, dim);
        try {
            jdbc.update("INSERT INTO snippet_embeddings (snippet_id, model, dim, vector_json) VALUES (?,?,?,?) "
                            + "ON DUPLICATE KEY UPDATE model = VALUES(model), dim = VALUES(dim), vector_json = VALUES(vector_json)",
                    snippetId, "hash-ngram-v1", dim, om.writeValueAsString(vec));
        } catch (Exception e) {
            throw new IllegalStateException("写入向量失败：" + e.getMessage(), e);
        }
    }

    public List<Map<String, Object>> keyword(AuthUser u, String q, int topK) {
        String like = "%" + q.trim() + "%";
        String sql = "SELECT s.id, s.title, s.language, s.description, s.code, s.visibility, "
                + "(CASE WHEN s.title LIKE ? THEN 3 ELSE 0 END"
                + " + CASE WHEN s.description LIKE ? THEN 2 ELSE 0 END"
                + " + CASE WHEN s.code LIKE ? THEN 1 ELSE 0 END) AS score "
                + "FROM snippets s WHERE " + ACCESS
                + " AND (s.title LIKE ? OR s.description LIKE ? OR s.code LIKE ?) "
                + "ORDER BY score DESC, s.updated_at DESC LIMIT ?";
        return jdbc.query(sql, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", rs.getLong("id"));
            m.put("title", rs.getString("title"));
            m.put("language", rs.getString("language"));
            m.put("description", rs.getString("description"));
            m.put("visibility", rs.getString("visibility"));
            m.put("code", preview(rs.getString("code")));
            m.put("score", rs.getInt("score"));
            return m;
        }, like, like, like, u.id(), u.id(), like, like, like, topK);
    }

    public List<Map<String, Object>> semantic(AuthUser u, String q, int topK) {
        double[] qv = EmbeddingUtil.embed(q, dim);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT e.snippet_id, e.vector_json FROM snippet_embeddings e "
                        + "JOIN snippets s ON s.id = e.snippet_id WHERE " + ACCESS, u.id(), u.id());
        List<Scored> scored = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            try {
                double[] v = om.readValue(String.valueOf(row.get("vector_json")), double[].class);
                scored.add(new Scored(((Number) row.get("snippet_id")).longValue(), EmbeddingUtil.cosine(qv, v)));
            } catch (Exception ignored) {
                // 单个坏向量不影响整体检索
            }
        }
        scored.sort((a, b) -> Double.compare(b.score(), a.score()));
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < Math.min(topK, scored.size()); i++) {
            Map<String, Object> meta = meta(u, scored.get(i).id());
            if (meta != null) {
                meta.put("score", Math.round(scored.get(i).score() * 10000) / 10000.0);
                out.add(meta);
            }
        }
        return out;
    }

    public List<Map<String, Object>> hybrid(AuthUser u, String q, int topK) {
        List<Map<String, Object>> sem = semantic(u, q, topK * 2);
        List<Map<String, Object>> kw = keyword(u, q, topK * 2);

        Map<Long, double[]> scores = new LinkedHashMap<>();
        Map<Long, Map<String, Object>> metas = new LinkedHashMap<>();

        for (Map<String, Object> m : sem) {
            long id = ((Number) m.get("id")).longValue();
            scores.computeIfAbsent(id, k -> new double[2])[0] = ((Number) m.get("score")).doubleValue();
            metas.putIfAbsent(id, m);
        }
        double maxKw = 1;
        for (Map<String, Object> m : kw) {
            maxKw = Math.max(maxKw, ((Number) m.get("score")).doubleValue());
        }
        for (Map<String, Object> m : kw) {
            long id = ((Number) m.get("id")).longValue();
            scores.computeIfAbsent(id, k -> new double[2])[1] = ((Number) m.get("score")).doubleValue() / maxKw;
            metas.putIfAbsent(id, m);
        }

        List<Long> ids = new ArrayList<>(scores.keySet());
        ids.sort((a, b) -> {
            double[] sa = scores.get(a);
            double[] sb = scores.get(b);
            return Double.compare(0.6 * sb[0] + 0.4 * sb[1], 0.6 * sa[0] + 0.4 * sa[1]);
        });

        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < Math.min(topK, ids.size()); i++) {
            long id = ids.get(i);
            Map<String, Object> m = metas.get(id);
            if (m == null) {
                m = meta(u, id);
                if (m == null) {
                    continue;
                }
            }
            double[] s = scores.get(id);
            m.put("score", Math.round((0.6 * s[0] + 0.4 * s[1]) * 10000) / 10000.0);
            m.put("semanticScore", Math.round(s[0] * 10000) / 10000.0);
            m.put("keywordScore", Math.round(s[1] * 10000) / 10000.0);
            out.add(m);
        }
        return out;
    }

    /** 按 id 取片段概要（仍受可见性约束）。 */
    public Map<String, Object> meta(AuthUser u, long id) {
        List<Map<String, Object>> rows = jdbc.query(
                "SELECT s.id, s.title, s.language, s.description, s.code, s.visibility, s.is_verified "
                        + "FROM snippets s WHERE s.id = ? AND " + ACCESS,
                (rs, i) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getLong("id"));
                    m.put("title", rs.getString("title"));
                    m.put("language", rs.getString("language"));
                    m.put("description", rs.getString("description"));
                    m.put("visibility", rs.getString("visibility"));
                    m.put("verified", rs.getBoolean("is_verified"));
                    m.put("code", preview(rs.getString("code")));
                    return m;
                }, id, u.id(), u.id());
        return rows.isEmpty() ? null : rows.get(0);
    }

    private static String preview(String code) {
        if (code == null) {
            return "";
        }
        return code.length() <= 200 ? code : code.substring(0, 200) + "…";
    }

    private static String nvl(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
