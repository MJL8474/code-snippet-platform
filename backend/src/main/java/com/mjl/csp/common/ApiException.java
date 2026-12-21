package com.mjl.csp.common;

/** 业务异常：code 会同时作为 HTTP 状态码返回。 */
public class ApiException extends RuntimeException {

    private final int code;

    public ApiException(String message) {
        this(400, message);
    }

    public ApiException(int code, String message) {
        super(message);
        this.code = code;
    }

    public int getCode() {
        return code;
    }
}
