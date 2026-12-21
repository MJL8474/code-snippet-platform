package com.mjl.csp.ai;

/**
 * 本地确定性向量：字符 2-gram / 3-gram 哈希 + 归一化。
 * 纯 JDK 实现，不依赖模型服务，保证没有外网/没有大模型时语义检索仍能工作。
 * 后续接入 bge-small-zh 或 ES 向量时，只要替换 IndexService 里的实现即可。
 */
public final class EmbeddingUtil {

    private EmbeddingUtil() {
    }

    public static double[] embed(String text, int dim) {
        double[] v = new double[dim];
        String t = normalize(text);
        if (t.isEmpty()) {
            return v;
        }
        for (int n = 2; n <= 3; n++) {
            double weight = (n == 2) ? 1.0 : 0.7;
            for (int i = 0; i + n <= t.length(); i++) {
                String gram = t.substring(i, i + n);
                int h = gram.hashCode() & 0x7fffffff;
                v[h % dim] += weight;
            }
        }
        double norm = 0;
        for (double x : v) {
            norm += x * x;
        }
        norm = Math.sqrt(norm);
        if (norm > 0) {
            for (int i = 0; i < dim; i++) {
                v[i] /= norm;
            }
        }
        return v;
    }

    public static double cosine(double[] a, double[] b) {
        if (a == null || b == null || a.length != b.length) {
            return 0;
        }
        double s = 0;
        for (int i = 0; i < a.length; i++) {
            s += a[i] * b[i];
        }
        return s;
    }

    private static String normalize(String s) {
        StringBuilder sb = new StringBuilder();
        if (s == null) {
            return "";
        }
        for (char c : s.toLowerCase().toCharArray()) {
            if (Character.isLetterOrDigit(c)) {
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
