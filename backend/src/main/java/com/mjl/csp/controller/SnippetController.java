package com.mjl.csp.controller;

import com.mjl.csp.common.Result;
import com.mjl.csp.security.AuthUser;
import com.mjl.csp.security.UserContext;
import com.mjl.csp.service.SnippetService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/** 片段相关接口（增删改查、版本、标签、评论、复用、验证、置顶、导出）。 */
@RestController
@RequestMapping("/api/snippets")
public class SnippetController {

    private final SnippetService service;

    public SnippetController(SnippetService service) {
        this.service = service;
    }

    @GetMapping
    public Result<SnippetService.Page> list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String language,
            @RequestParam(required = false) String tag,
            @RequestParam(required = false) Long teamId,
            @RequestParam(required = false) String scope) {
        AuthUser u = UserContext.require();
        return Result.ok(service.list(u, page, size, keyword, language, tag, teamId, scope));
    }

    @GetMapping("/{id}")
    public Result<Map<String, Object>> detail(@PathVariable long id) {
        // view() 会顺便把浏览次数 +1
        return Result.ok(service.view(id, UserContext.require()));
    }

    @PostMapping
    public Result<Map<String, Object>> create(@RequestBody SnippetService.Req req) {
        return Result.ok(service.create(req, UserContext.require()));
    }

    @PutMapping("/{id}")
    public Result<Map<String, Object>> update(@PathVariable long id, @RequestBody SnippetService.Req req) {
        return Result.ok(service.update(id, req, UserContext.require()));
    }

    @DeleteMapping("/{id}")
    public Result<Void> delete(@PathVariable long id) {
        service.delete(id, UserContext.require());
        return Result.ok();
    }

    @GetMapping("/{id}/versions")
    public Result<List<Map<String, Object>>> versions(@PathVariable long id) {
        return Result.ok(service.listVersions(id, UserContext.require()));
    }

    @PostMapping("/{id}/versions/{versionNo}/rollback")
    public Result<Map<String, Object>> rollback(@PathVariable long id, @PathVariable int versionNo) {
        return Result.ok(service.rollback(id, versionNo, UserContext.require()));
    }

    @PostMapping("/{id}/copy")
    public Result<Map<String, Object>> copy(@PathVariable long id) {
        return Result.ok(service.copy(id, UserContext.require()));
    }

    @PostMapping("/{id}/verify")
    public Result<Map<String, Object>> verify(@PathVariable long id) {
        return Result.ok(service.verify(id, UserContext.require()));
    }

    @PostMapping("/{id}/pin")
    public Result<Map<String, Object>> pin(@PathVariable long id) {
        return Result.ok(service.pin(id, UserContext.require()));
    }

    @GetMapping("/{id}/export")
    public ResponseEntity<String> export(@PathVariable long id,
                                         @RequestParam(defaultValue = "md") String format) {
        String text = service.export(id, format, UserContext.require());
        boolean json = "json".equalsIgnoreCase(format);
        return ResponseEntity.ok()
                .contentType(json ? MediaType.APPLICATION_JSON
                        : new MediaType("text", "markdown", StandardCharsets.UTF_8))
                .body(text);
    }

    @GetMapping("/{id}/comments")
    public Result<List<Map<String, Object>>> comments(@PathVariable long id) {
        return Result.ok(service.comments(id, UserContext.require()));
    }

    @PostMapping("/{id}/comments")
    public Result<Map<String, Object>> addComment(@PathVariable long id,
                                                  @RequestBody SnippetService.CommentReq req) {
        return Result.ok(service.addComment(id, req.content(), UserContext.require()));
    }

    @GetMapping("/tags/all")
    public Result<List<Map<String, Object>>> allTags() {
        return Result.ok(service.allTags());
    }
}
