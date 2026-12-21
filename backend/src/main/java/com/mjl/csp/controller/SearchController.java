package com.mjl.csp.controller;

import com.mjl.csp.common.Result;
import com.mjl.csp.security.AuthUser;
import com.mjl.csp.security.UserContext;
import com.mjl.csp.service.SearchService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 检索接口：关键词 / 语义 / 混合。
 * mode = keyword | semantic | hybrid（默认 hybrid）
 * 语义检索使用本地向量，不依赖外部服务；后续可平滑替换为 ES。
 */
@RestController
@RequestMapping("/api/search")
public class SearchController {

    private final SearchService searchService;

    public SearchController(SearchService searchService) {
        this.searchService = searchService;
    }

    @GetMapping
    public Result<Map<String, Object>> search(
            @RequestParam String q,
            @RequestParam(defaultValue = "hybrid") String mode,
            @RequestParam(defaultValue = "5") int topK) {
        AuthUser u = UserContext.require();
        if (q == null || q.isBlank()) {
            return Result.ok(Map.of("q", "", "mode", mode, "items", List.of()));
        }
        int k = Math.max(1, Math.min(topK, 20));
        List<Map<String, Object>> items;
        boolean degraded = false;
        try {
            if ("keyword".equalsIgnoreCase(mode)) {
                items = searchService.keyword(u, q, k);
            } else if ("semantic".equalsIgnoreCase(mode)) {
                items = searchService.semantic(u, q, k);
            } else {
                items = searchService.hybrid(u, q, k);
            }
        } catch (Exception e) {
            // 任一模式出错都退回关键词检索（NFR-04 降级要求）
            items = searchService.keyword(u, q, k);
            degraded = true;
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("q", q);
        data.put("mode", mode);
        data.put("degraded", degraded);
        data.put("items", items);
        return Result.ok(data);
    }
}
