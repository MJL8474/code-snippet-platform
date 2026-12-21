package com.mjl.csp;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;

/**
 * 代码片段智能管理平台 —— 后端入口。
 */
@SpringBootApplication
@EnableAsync
public class CspApplication {

    public static void main(String[] args) {
        SpringApplication.run(CspApplication.class, args);
    }
}
