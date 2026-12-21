package com.mjl.csp.service;

import com.mjl.csp.common.ApiException;
import com.mjl.csp.security.AuthUser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 团队与成员：团队空间是「共享片段」的载体（R-10）。 */
@Service
public class TeamService {

    private final JdbcTemplate jdbc;

    public TeamService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Object> create(String name, AuthUser u) {
        if (name == null || name.isBlank()) {
            throw new ApiException("团队名称不能为空");
        }
        String code = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        jdbc.update("INSERT INTO teams (name, owner_id, invite_code) VALUES (?,?,?)",
                name.trim(), u.id(), code);
        Integer teamId = jdbc.queryForObject("SELECT id FROM teams WHERE invite_code = ?", Integer.class, code);
        if (teamId == null) {
            throw new ApiException(500, "创建团队失败");
        }
        jdbc.update("INSERT IGNORE INTO team_members (team_id, user_id, role) VALUES (?,?, 'owner')",
                teamId, u.id());
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM teams WHERE id = ?", teamId);
        return rows.get(0);
    }

    public List<Map<String, Object>> mine(AuthUser u) {
        return jdbc.queryForList(
                "SELECT t.id, t.name, t.owner_id, t.invite_code, t.created_at, tm.role AS my_role "
                        + "FROM teams t JOIN team_members tm ON tm.team_id = t.id WHERE tm.user_id = ? ORDER BY t.id", u.id());
    }

    public Map<String, Object> join(String inviteCode, AuthUser u) {
        if (inviteCode == null || inviteCode.isBlank()) {
            throw new ApiException("邀请码不能为空");
        }
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, name FROM teams WHERE invite_code = ?", inviteCode.trim());
        if (rows.isEmpty()) {
            throw new ApiException(404, "邀请码无效");
        }
        long teamId = ((Number) rows.get(0).get("id")).longValue();
        jdbc.update("INSERT IGNORE INTO team_members (team_id, user_id, role) VALUES (?,?, 'member')",
                teamId, u.id());
        return rows.get(0);
    }

    public List<Map<String, Object>> members(long teamId, AuthUser u) {
        Integer in = jdbc.queryForObject(
                "SELECT COUNT(*) FROM team_members WHERE team_id = ? AND user_id = ?", Integer.class, teamId, u.id());
        if ((in == null || in == 0) && !u.isAdmin()) {
            throw new ApiException(403, "你不是该团队成员");
        }
        return jdbc.queryForList(
                "SELECT u.id, u.username, u.display_name, tm.role, tm.joined_at FROM team_members tm "
                        + "JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ? ORDER BY tm.joined_at", teamId);
    }
}
