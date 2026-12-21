package com.mjl.csp.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * 轻量 JWT 鉴权过滤器。
 * 说明：为了让部署尽量简单，这里没有引入完整的 Spring Security，
 * 只做「校验 token → 把用户放进 UserContext → 放行/401」。
 * 放行清单：登录、注册、健康检查；其余接口都需要 Authorization: Bearer <token>。
 */
@Component
public class AuthFilter extends OncePerRequestFilter {

    private static final Set<String> OPEN_PATHS = Set.of(
            "/api/auth/login", "/api/auth/register", "/api/ping");

    @Value("${csp.jwt.secret}")
    private String secret;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {

        String path = request.getRequestURI();
        boolean open = OPEN_PATHS.contains(path) || "OPTIONS".equalsIgnoreCase(request.getMethod());

        String token = null;
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            token = header.substring(7).trim();
        }
        if (token == null) {
            token = request.getParameter("token");
        }

        String payload = (token == null) ? null : JwtUtil.verify(token, secret);
        if (payload != null) {
            UserContext.set(new AuthUser(
                    JwtUtil.readLong(payload, "uid"),
                    JwtUtil.readString(payload, "name"),
                    JwtUtil.readString(payload, "role")));
        }

        try {
            if (open || payload != null) {
                chain.doFilter(request, response);
                return;
            }
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"code\":401,\"msg\":\"未登录或登录已过期\"}");
        } finally {
            UserContext.clear();
        }
    }
}
