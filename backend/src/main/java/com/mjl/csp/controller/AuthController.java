package com.mjl.csp.controller;

import com.mjl.csp.common.ApiException;
import com.mjl.csp.common.Result;
import com.mjl.csp.security.AuthUser;
import com.mjl.csp.security.JwtUtil;
import com.mjl.csp.security.UserContext;
import com.mjl.csp.service.UserService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 认证与用户管理接口。 */
@RestController
@RequestMapping("/api")
public class AuthController {

    private final UserService userService;

    @Value("${csp.jwt.secret}")
    private String jwtSecret;

    @Value("${csp.jwt.expire-hours:72}")
    private long expireHours;

    public AuthController(UserService userService) {
        this.userService = userService;
    }

    public record RegisterReq(String username, String password, String email, String displayName) {
    }

    public record LoginReq(String username, String password) {
    }

    public record RoleReq(String role) {
    }

    @GetMapping("/ping")
    public Result<String> ping() {
        return Result.ok("pong");
    }

    @PostMapping("/auth/register")
    public Result<Map<String, Object>> register(@RequestBody RegisterReq req) {
        Map<String, Object> user = userService.register(req.username(), req.password(), req.email(), req.displayName());
        return Result.ok(user);
    }

    @PostMapping("/auth/login")
    public Result<Map<String, Object>> login(@RequestBody LoginReq req) {
        Map<String, Object> user = userService.login(req.username(), req.password());
        String token = JwtUtil.create(((Number) user.get("id")).longValue(),
                String.valueOf(user.get("username")), String.valueOf(user.get("role")),
                jwtSecret, expireHours);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("token", token);
        data.put("user", user);
        return Result.ok(data);
    }

    @GetMapping("/auth/me")
    public Result<Map<String, Object>> me() {
        AuthUser u = UserContext.require();
        return Result.ok(userService.findById(u.id()));
    }

    /** 管理员：用户列表 / 改角色。 */
    @GetMapping("/admin/users")
    public Result<List<Map<String, Object>>> users() {
        AuthUser u = UserContext.require();
        if (!u.isAdmin()) {
            throw new ApiException(403, "需要管理员权限");
        }
        return Result.ok(userService.list());
    }

    @PutMapping("/admin/users/{id}/role")
    public Result<Void> setRole(@PathVariable long id, @RequestBody RoleReq req) {
        AuthUser u = UserContext.require();
        if (!u.isAdmin()) {
            throw new ApiException(403, "需要管理员权限");
        }
        userService.setRole(id, req.role());
        return Result.ok();
    }
}
