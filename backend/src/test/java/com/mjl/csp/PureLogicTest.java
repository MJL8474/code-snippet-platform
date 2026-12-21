import com.mjl.csp.ai.EmbeddingUtil;
import com.mjl.csp.ai.SecretScanner;
import com.mjl.csp.security.JwtUtil;

import java.util.List;

/**
 * 纯 JDK 逻辑自检（不依赖 Spring）：JWT、向量、密钥扫描。
 * 用 javac 直接编译运行，可在没有 Maven 的机器上验证这几块核心逻辑。
 */
public class PureLogicTest {

    public static void main(String[] args) {
        testJwt();
        testEmbedding();
        testScanner();
        System.out.println("ALL PURE LOGIC TESTS PASSED");
    }

    static void testJwt() {
        String secret = "unit-test-secret-key-0123456789abcdef";
        String token = JwtUtil.create(42L, "mujianling", "leader", secret, 24);
        String payload = JwtUtil.verify(token, secret);
        assertTrue(payload != null, "JWT 校验失败");
        assertTrue(JwtUtil.readLong(payload, "uid") == 42L, "uid 解析错误");
        assertTrue("mujianling".equals(JwtUtil.readString(payload, "name")), "name 解析错误");
        assertTrue("leader".equals(JwtUtil.readString(payload, "role")), "role 解析错误");
        assertTrue(JwtUtil.verify(token, secret + "x") == null, "错误密钥不应通过");
        assertTrue(JwtUtil.verify(token + "tamper", secret) == null, "篡改签名不应通过");
        System.out.println("[OK] JWT");
    }

    static void testEmbedding() {
        double[] q = EmbeddingUtil.embed("把文本里的中文标点替换成英文", 256);
        double[] a = EmbeddingUtil.embed("中文标点替换工具：把中文标点转为英文标点", 256);
        double[] b = EmbeddingUtil.embed("MySQL 锁等待与死锁排查工具", 256);
        double simA = EmbeddingUtil.cosine(q, a);
        double simB = EmbeddingUtil.cosine(q, b);
        assertTrue(simA > simB + 0.05, "相似文本余弦应明显更高: " + simA + " vs " + simB);
        assertTrue(simA > 0.2, "相似文本余弦过低: " + simA);
        System.out.println("[OK] Embedding  simA=" + String.format("%.4f", simA) + "  simB=" + String.format("%.4f", simB));
    }

    static void testScanner() {
        String code = "String password = \"abc12345678\";\nString key = \"AKIAIOSFODNN7EXAMPLE\";\nint x = 1;";
        List<SecretScanner.Hit> hits = SecretScanner.scan(code);
        assertTrue(hits.size() >= 2, "应至少命中 2 条，实际 " + hits.size());
        assertTrue(hits.get(0).line() == 1, "第一处应命中第 1 行");
        String clean = "def add(a, b):\n    return a + b";
        assertTrue(SecretScanner.scan(clean).isEmpty(), "普通代码不应误报");
        System.out.println("[OK] SecretScanner  hits=" + hits.size() + "  首条=" + hits.get(0).type() + " 第" + hits.get(0).line() + "行");
    }

    static void assertTrue(boolean cond, String msg) {
        if (!cond) {
            throw new AssertionError("ASSERT FAILED: " + msg);
        }
    }
}
