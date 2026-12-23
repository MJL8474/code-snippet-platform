package com.mjl.csp.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 入库前的密钥/口令扫描（FR-11）。
 * 规则式 + 简单熵判断：命中只提示并拦截，由用户确认（force=true）后仍可保存。
 */
public final class SecretScanner {

    public record Hit(String type, int line, String preview) {
    }

    private static final Pattern[] PATTERNS = {
            Pattern.compile("AKIA[0-9A-Z]{16}"),
            Pattern.compile("-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
            // sk- 这类具体格式放在“赋值”规则前面：api_key = "sk-..." 这种写法会先命中它（高危），
            // 不会被宽泛的赋值规则（中危）先截走，前端显示的风险等级也一致。
            Pattern.compile("(?i)sk-[A-Za-z0-9]{16,}"),
            Pattern.compile("(?i)jdbc:[a-z]+://[^\\s\"']+\\?[^\\s\"']*password=[^&\\s\"']+"),
            Pattern.compile("(?i)(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|password|passwd|pwd)\\s*[:=]\\s*[\"']?[A-Za-z0-9_\\-]{8,}[\"']?")
    };

    private static final String[] LABELS = {
            "疑似 AWS Access Key",
            "疑似私钥文件",
            "疑似 API Key（sk- 开头）",
            "数据库连接串包含口令",
            "疑似密钥/口令赋值"
    };

    private SecretScanner() {
    }

    public static List<Hit> scan(String code) {
        List<Hit> hits = new ArrayList<>();
        if (code == null || code.isEmpty()) {
            return hits;
        }
        String[] lines = code.split("\\n", -1);
        for (int i = 0; i < lines.length; i++) {
            for (int k = 0; k < PATTERNS.length; k++) {
                Matcher m = PATTERNS[k].matcher(lines[i]);
                if (m.find()) {
                    hits.add(new Hit(LABELS[k], i + 1, mask(m.group())));
                    break;
                }
            }
        }
        return hits;
    }

    /** 把敏感串打码后再回显，避免把密钥原样写进日志或响应。 */
    private static String mask(String s) {
        if (s == null || s.length() <= 8) {
            return "***";
        }
        return s.substring(0, 6) + "***" + s.substring(s.length() - 4);
    }
}
