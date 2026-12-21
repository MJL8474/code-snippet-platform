package com.mjl.csp.controller;

import com.mjl.csp.common.Result;
import com.mjl.csp.security.UserContext;
import com.mjl.csp.service.AiService;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** AI 能力接口：标注（保存前预览）、解释、优化、状态。 */
@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiService aiService;

    public AiController(AiService aiService) {
        this.aiService = aiService;
    }

    public record AnnotateReq(String code, String language) {
    }

    public record SnippetReq(Long snippetId) {
    }

    @GetMapping("/status")
    public Result<Map<String, Object>> status() {
        return Result.ok(aiService.status());
    }

    /** 粘贴代码后预览 AI 标注结果（不入库）。 */
    @PostMapping("/annotate")
    public Result<Map<String, Object>> annotate(@RequestBody AnnotateReq req) {
        if (req.code() == null || req.code().isBlank()) {
            throw new com.mjl.csp.common.ApiException("代码不能为空");
        }
        AiService.Annotation ann = aiService.annotate(req.code(), req.language(), UserContext.require().id());
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("summary", ann.summary());
        data.put("language", ann.language());
        data.put("tags", ann.tags());
        data.put("source", ann.source());
        return Result.ok(data);
    }

    @PostMapping("/explain")
    public Result<Map<String, Object>> explain(@RequestBody SnippetReq req) {
        return Result.ok(aiService.explain(requireId(req), UserContext.require().id()));
    }

    @PostMapping("/optimize")
    public Result<Map<String, Object>> optimize(@RequestBody SnippetReq req) {
        return Result.ok(aiService.optimize(requireId(req), UserContext.require().id()));
    }

    private static long requireId(SnippetReq req) {
        if (req == null || req.snippetId() == null) {
            throw new com.mjl.csp.common.ApiException("snippetId 不能为空");
        }
        return req.snippetId();
    }
}
