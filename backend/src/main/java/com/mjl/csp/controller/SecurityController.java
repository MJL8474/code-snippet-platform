package com.mjl.csp.controller;

import com.mjl.csp.ai.SecretScanner;
import com.mjl.csp.common.Result;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 密钥扫描预检接口。
 * 前端在新建/编辑页输入停顿后调用它做“服务端复扫”，返回结构与前端 SecretScanResult 对齐；
 * 真正入库时 SnippetService.create/update 还会再扫一次（命中且未带 force 时 409）。
 */
@RestController
@RequestMapping("/api/security")
public class SecurityController {

    public record ScanReq(String code) {
    }

    @PostMapping("/scan")
    public Result<Map<String, Object>> scan(@RequestBody ScanReq req) {
        String code = req == null || req.code() == null ? "" : req.code();
        List<SecretScanner.Hit> hits = SecretScanner.scan(code);
        List<Map<String, Object>> findings = new ArrayList<>();
        int i = 1;
        for (SecretScanner.Hit h : hits) {
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("id", "srv-" + i++);
            f.put("type", h.type());
            f.put("line", h.line());
            f.put("column", 1);
            // 后端只回显打码后的片段（SecretScanner 的 preview 已是 mask 过的）
            f.put("match", h.preview());
            f.put("masked", h.preview());
            f.put("severity", isHigh(h.type()) ? "high" : "medium");
            f.put("envVar", envVar(h.type()));
            f.put("suggestion", "改为从环境变量 " + envVar(h.type()) + " 读取，不要写入代码仓库");
            findings.add(f);
        }
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("safe", findings.isEmpty());
        data.put("findings", findings);
        data.put("source", "server");
        return Result.ok(data);
    }

    private static boolean isHigh(String type) {
        return type.contains("AWS") || type.contains("私钥") || type.contains("sk-");
    }

    private static String envVar(String type) {
        if (type.contains("AWS")) {
            return "AWS_ACCESS_KEY_ID";
        }
        if (type.contains("私钥")) {
            return "PRIVATE_KEY";
        }
        if (type.contains("数据库")) {
            return "DB_PASSWORD";
        }
        if (type.contains("sk-")) {
            return "OPENAI_API_KEY";
        }
        return "API_KEY";
    }
}
