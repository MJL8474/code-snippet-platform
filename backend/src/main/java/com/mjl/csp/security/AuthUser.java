package com.mjl.csp.security;

/** 当前登录用户（由 JWT 解出，放在 ThreadLocal 中）。 */
public record AuthUser(long id, String username, String role) {

    public boolean isAdmin() {
        return "admin".equalsIgnoreCase(role);
    }
}
