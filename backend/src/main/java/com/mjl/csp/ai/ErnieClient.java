package com.mjl.csp.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.mjl.csp.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 文心一言（百度千帆）调用客户端。
 *
 * 支持两种接入方式（用 csp.llm.mode 切换）：
 *   v2      —— 千帆 ModelBuilder V2，OpenAI 兼容接口（推荐）
 *              需要 API Key（千帆控制台 → 应用接入 → API Key），Bearer 鉴权
 *   classic —— 旧版：API Key + Secret Key 换 access_token，再调 wenxinworkshop
 */
@Component
public class ErnieClient {

    public record LlmReply(String text, int tokens, String model) {
    }

    private static final String V2_URL = "https://qianfan.baidubce.com/v2/chat/completions";
    private static final String TOKEN_URL = "https://aip.baidubce.com/oauth/2.0/token";
    private static final String CLASSIC_URL = "https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/";

    private final ObjectMapper om = new ObjectMapper();
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .build();

    @Value("${csp.llm.mode:v2}")
    private String mode;

    @Value("${csp.llm.api-key:}")
    private String apiKey;

    @Value("${csp.llm.secret-key:}")
    private String secretKey;

    @Value("${csp.llm.model:ernie-3.5-8k}")
    private String model;

    @Value("${csp.llm.timeout-seconds:20}")
    private int timeoutSeconds;

    private volatile String accessToken;
    private volatile long accessTokenExpireAt;

    public boolean available() {
        if (mode == null || "none".equalsIgnoreCase(mode)) {
            return false;
        }
        if (isClassic()) {
            return notBlank(apiKey) && notBlank(secretKey);
        }
        return notBlank(apiKey);
    }

    public String mode() {
        return mode == null ? "none" : mode;
    }

    public String model() {
        return model;
    }

    public LlmReply chat(String system, String user) {
        if (!available()) {
            throw new ApiException(503, "未配置文心一言 API Key（csp.llm.api-key / 环境变量 ERNIE_API_KEY）");
        }
        try {
            return isClassic() ? chatClassic(system, user) : chatV2(system, user);
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new ApiException(502, "调用文心一言失败：" + e.getMessage());
        }
    }

    // ---------------- V2：OpenAI 兼容 ----------------

    private LlmReply chatV2(String system, String user) throws Exception {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("model", model);
        payload.put("messages", List.of(
                Map.of("role", "system", "content", system),
                Map.of("role", "user", "content", user)));
        payload.put("temperature", 0.2);
        payload.put("stream", false);

        HttpRequest request = HttpRequest.newBuilder(URI.create(V2_URL))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(payload), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new ApiException(502, "文心一言返回 " + response.statusCode() + "：" + abbreviate(response.body()));
        }
        JsonNode root = om.readTree(response.body());
        String text = root.path("choices").path(0).path("message").path("content").asText("");
        int tokens = root.path("usage").path("total_tokens").asInt(0);
        if (text.isBlank()) {
            // 有些版本把错误放在 error 字段里
            throw new ApiException(502, "文心一言未返回内容：" + abbreviate(response.body()));
        }
        return new LlmReply(text, tokens, model);
    }

    // ---------------- classic：AK/SK + access_token ----------------

    private boolean isClassic() {
        return mode != null && mode.toLowerCase().startsWith("classic");
    }

    private LlmReply chatClassic(String system, String user) throws Exception {
        String token = accessToken();
        String url = CLASSIC_URL + model + "?access_token=" + enc(token);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("messages", List.of(Map.of("role", "user", "content", system + "\n\n" + user)));
        payload.put("temperature", 0.2);

        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(timeoutSeconds))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(om.writeValueAsString(payload), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new ApiException(502, "文心一言返回 " + response.statusCode() + "：" + abbreviate(response.body()));
        }
        JsonNode root = om.readTree(response.body());
        String text = root.path("result").asText("");
        int tokens = root.path("usage").path("total_tokens").asInt(0);
        if (text.isBlank()) {
            throw new ApiException(502, "文心一言未返回内容：" + abbreviate(response.body()));
        }
        return new LlmReply(text, tokens, model);
    }

    private String accessToken() throws Exception {
        long now = System.currentTimeMillis();
        if (accessToken != null && now < accessTokenExpireAt) {
            return accessToken;
        }
        String url = TOKEN_URL + "?grant_type=client_credentials&client_id=" + enc(apiKey)
                + "&client_secret=" + enc(secretKey);
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(10))
                .POST(HttpRequest.BodyPublishers.noBody())
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new ApiException(502, "获取文心一言 access_token 失败：" + abbreviate(response.body()));
        }
        JsonNode root = om.readTree(response.body());
        String token = root.path("access_token").asText("");
        long expiresIn = root.path("expires_in").asLong(2592000L);
        if (token.isBlank()) {
            throw new ApiException(502, "获取文心一言 access_token 失败：" + abbreviate(response.body()));
        }
        accessToken = token;
        accessTokenExpireAt = now + Math.max(60, expiresIn - 120) * 1000;
        return token;
    }

    private static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8);
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static String abbreviate(String s) {
        if (s == null) {
            return "";
        }
        return s.length() <= 200 ? s : s.substring(0, 200) + "...";
    }
}
