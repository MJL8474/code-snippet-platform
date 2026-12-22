package com.mjl.csp.service;

import com.mjl.csp.common.ApiException;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 用户注册 / 登录 / 角色。 */
@Service
public class UserService {

    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    @Value("${csp.bootstrap.enabled:true}")
    private boolean bootstrap;

    public UserService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * 首次启动自动创建管理员 admin / admin123（也可由注册后手动改库把 role 改成 admin）。
     * 注意：Docker 首次启动时 MySQL 容器可能还在导入 init.sql，健康检查通过不代表表已建完，
     * 所以这里带重试，最多等约 90 秒再做初始化。
     */
    @PostConstruct
    void bootstrapAdmin() {
        if (!bootstrap) {
            return;
        }
        for (int attempt = 1; attempt <= 30; attempt++) {
            try {
                Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE username = 'admin'", Integer.class);
                if (n != null && n > 0) {
                    return;
                }
                jdbc.update("INSERT INTO users (username, email, password_hash, display_name, role) VALUES (?,?,?,?,?)",
                        "admin", "admin@local", encoder.encode("admin123"), "管理员", "admin");
                System.out.println("[CSP] 已创建默认管理员：admin / admin123（请尽快修改密码）");
                return;
            } catch (Exception e) {
                System.out.println("[CSP] 管理员初始化第 " + attempt + " 次失败（数据库可能还在导入）：" + e.getMessage());
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
        System.out.println("[CSP] 管理员初始化放弃：数据库长时间不可用，请手动检查 MySQL");
    }

    public Map<String, Object> register(String username, String password, String email, String displayName) {
        if (username == null || username.isBlank() || password == null || password.length() < 6) {
            throw new ApiException("用户名不能为空，密码至少 6 位");
        }
        String uname = username.trim();
        Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM users WHERE username = ?", Integer.class, uname);
        if (exists != null && exists > 0) {
            throw new ApiException(409, "用户名已被占用");
        }
        jdbc.update("INSERT INTO users (username, email, password_hash, display_name, role) VALUES (?,?,?,?,?)",
                uname, email, encoder.encode(password), displayName == null ? uname : displayName, "dev");
        return findByUsername(uname);
    }

    /** 校验用户名密码，返回用户信息（不含密码哈希）。 */
    public Map<String, Object> login(String username, String password) {
        if (username == null || password == null) {
            throw new ApiException("用户名和密码不能为空");
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, username, password_hash, role, display_name, email FROM users WHERE username = ?",
                username.trim());
        if (rows.isEmpty()) {
            throw new ApiException(401, "用户名或密码错误");
        }
        Map<String, Object> u = rows.get(0);
        String hash = String.valueOf(u.get("password_hash"));
        if (!encoder.matches(password, hash)) {
            throw new ApiException(401, "用户名或密码错误");
        }
        return toView(u);
    }

    public Map<String, Object> findByUsername(String username) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, username, role, display_name, email FROM users WHERE username = ?", username);
        if (rows.isEmpty()) {
            throw new ApiException(404, "用户不存在");
        }
        return rows.get(0);
    }

    public Map<String, Object> findById(long id) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, username, role, display_name, email, created_at FROM users WHERE id = ?", id);
        if (rows.isEmpty()) {
            throw new ApiException(404, "用户不存在");
        }
        return rows.get(0);
    }

    public List<Map<String, Object>> list() {
        return jdbc.queryForList("SELECT id, username, role, display_name, email, created_at FROM users ORDER BY id");
    }

    public void setRole(long id, String role) {
        if (role == null || !List.of("dev", "leader", "admin").contains(role)) {
            throw new ApiException("角色只能是 dev / leader / admin");
        }
        jdbc.update("UPDATE users SET role = ? WHERE id = ?", role, id);
    }

    private Map<String, Object> toView(Map<String, Object> u) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", ((Number) u.get("id")).longValue());
        view.put("username", u.get("username"));
        view.put("role", u.get("role"));
        view.put("displayName", u.get("display_name"));
        view.put("email", u.get("email"));
        return view;
    }
}
