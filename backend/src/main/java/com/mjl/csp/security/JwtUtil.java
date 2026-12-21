package com.mjl.csp.security;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/**
 * 手写 HS256 JWT（纯 JDK，不引第三方库，便于离线编译）。
 * 只用于本项目：payload 为 { uid, name, role, exp }。
 */
public final class JwtUtil {

    private JwtUtil() {
    }

    private static String b64(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String sign(String data, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return b64(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("JWT 签名失败", e);
        }
    }

    /** 生成 token，expireHours 小时后过期。 */
    public static String create(long userId, String username, String role, String secret, long expireHours) {
        String header = b64("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
        long exp = System.currentTimeMillis() / 1000 + expireHours * 3600;
        String safeName = username == null ? "" : username.replace("\"", "");
        String safeRole = role == null ? "dev" : role.replace("\"", "");
        String payload = b64(("{\"uid\":" + userId + ",\"name\":\"" + safeName + "\",\"role\":\"" + safeRole
                + "\",\"exp\":" + exp + "}").getBytes(StandardCharsets.UTF_8));
        String data = header + "." + payload;
        return data + "." + sign(data, secret);
    }

    /**
     * 校验签名与过期时间。
     *
     * @return payload 字符串；非法或过期返回 null
     */
    public static String verify(String token, String secret) {
        if (token == null || token.isEmpty()) {
            return null;
        }
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return null;
        }
        String data = parts[0] + "." + parts[1];
        if (!sign(data, secret).equals(parts[2])) {
            return null;
        }
        try {
            String payload = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);
            long exp = readLong(payload, "exp");
            if (exp > 0 && exp * 1000 < System.currentTimeMillis()) {
                return null;
            }
            return payload;
        } catch (Exception e) {
            return null;
        }
    }

    public static long readLong(String payload, String key) {
        if (payload == null) {
            return 0;
        }
        int i = payload.indexOf("\"" + key + "\":");
        if (i < 0) {
            return 0;
        }
        int j = i + key.length() + 3;
        StringBuilder sb = new StringBuilder();
        while (j < payload.length() && Character.isDigit(payload.charAt(j))) {
            sb.append(payload.charAt(j));
            j++;
        }
        return sb.length() == 0 ? 0 : Long.parseLong(sb.toString());
    }

    public static String readString(String payload, String key) {
        if (payload == null) {
            return "";
        }
        int i = payload.indexOf("\"" + key + "\":\"");
        if (i < 0) {
            return "";
        }
        int start = i + key.length() + 4;
        int end = payload.indexOf('"', start);
        return end < 0 ? "" : payload.substring(start, end);
    }
}
