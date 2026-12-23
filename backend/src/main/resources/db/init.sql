-- ============================================================
--  代码片段智能管理平台  MySQL 8 初始化脚本
--  与《系统设计报告》第 12 章 5.2 表结构保持一致；有调整请同步文档
-- ============================================================
CREATE DATABASE IF NOT EXISTS csp DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE csp;

SET NAMES utf8mb4;

-- 用户
CREATE TABLE IF NOT EXISTS users (
    id            BIGINT       NOT NULL AUTO_INCREMENT,
    username      VARCHAR(50)  NOT NULL,
    email         VARCHAR(100) NULL,
    password_hash CHAR(60)     NOT NULL,
    display_name  VARCHAR(50)  NULL,
    role          VARCHAR(20)  NOT NULL DEFAULT 'dev' COMMENT 'dev / leader / admin',
    created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_username (username),
    UNIQUE KEY uk_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 团队
CREATE TABLE IF NOT EXISTS teams (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    name        VARCHAR(100) NOT NULL,
    owner_id    BIGINT       NOT NULL,
    invite_code VARCHAR(12)  NOT NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_teams_invite (invite_code),
    CONSTRAINT fk_teams_owner FOREIGN KEY (owner_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 团队成员
CREATE TABLE IF NOT EXISTS team_members (
    team_id   BIGINT      NOT NULL,
    user_id   BIGINT      NOT NULL,
    role      VARCHAR(20) NOT NULL DEFAULT 'member' COMMENT 'owner / member',
    joined_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (team_id, user_id),
    KEY idx_tm_user (user_id),
    CONSTRAINT fk_tm_team FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
    CONSTRAINT fk_tm_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 片段
CREATE TABLE IF NOT EXISTS snippets (
    id           BIGINT       NOT NULL AUTO_INCREMENT,
    owner_id     BIGINT       NOT NULL,
    team_id      BIGINT       NULL,
    title        VARCHAR(200) NOT NULL,
    language     VARCHAR(30)  NOT NULL DEFAULT '',
    code         MEDIUMTEXT   NOT NULL,
    description  VARCHAR(500) NOT NULL DEFAULT '',
    env          VARCHAR(200) NOT NULL DEFAULT '',
    dependencies VARCHAR(1000) NOT NULL DEFAULT '' COMMENT 'JSON 数组文本，如 ["requests>=2.0"]',
    extra        VARCHAR(2000) NOT NULL DEFAULT '' COMMENT '适用条件 / 上下文，JSON 文本',
    visibility   VARCHAR(10)  NOT NULL DEFAULT 'private' COMMENT 'private / team / public',
    is_verified  TINYINT      NOT NULL DEFAULT 0,
    pinned       TINYINT      NOT NULL DEFAULT 0,
    ref_count    INT          NOT NULL DEFAULT 0,
    views        INT          NOT NULL DEFAULT 0 COMMENT '浏览次数',
    status       VARCHAR(20)  NOT NULL DEFAULT 'pending' COMMENT 'pending 待补充AI标注 / active',
    created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_snip_owner (owner_id),
    KEY idx_snip_team (team_id),
    KEY idx_snip_lang (language),
    KEY idx_snip_vis (visibility),
    CONSTRAINT fk_snip_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    CONSTRAINT fk_snip_team FOREIGN KEY (team_id) REFERENCES teams (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 片段版本快照
CREATE TABLE IF NOT EXISTS snippet_versions (
    id          BIGINT       NOT NULL AUTO_INCREMENT,
    snippet_id  BIGINT       NOT NULL,
    version_no  INT          NOT NULL,
    title       VARCHAR(200) NOT NULL,
    code        MEDIUMTEXT   NOT NULL,
    change_note VARCHAR(200) NOT NULL DEFAULT '',
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_sv_snip_ver (snippet_id, version_no),
    KEY idx_sv_snip (snippet_id),
    CONSTRAINT fk_sv_snip FOREIGN KEY (snippet_id) REFERENCES snippets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 标签
CREATE TABLE IF NOT EXISTS tags (
    id   BIGINT      NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'custom' COMMENT 'lang / domain / custom',
    PRIMARY KEY (id),
    UNIQUE KEY uk_tags_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 片段-标签
CREATE TABLE IF NOT EXISTS snippet_tags (
    snippet_id BIGINT NOT NULL,
    tag_id     BIGINT NOT NULL,
    PRIMARY KEY (snippet_id, tag_id),
    KEY idx_st_tag (tag_id),
    CONSTRAINT fk_st_snip FOREIGN KEY (snippet_id) REFERENCES snippets (id) ON DELETE CASCADE,
    CONSTRAINT fk_st_tag FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 评论
CREATE TABLE IF NOT EXISTS comments (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    snippet_id BIGINT       NOT NULL,
    user_id    BIGINT       NOT NULL,
    content    VARCHAR(500) NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_comments_snip (snippet_id),
    CONSTRAINT fk_comments_snip FOREIGN KEY (snippet_id) REFERENCES snippets (id) ON DELETE CASCADE,
    CONSTRAINT fk_comments_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- AI 调用结果
CREATE TABLE IF NOT EXISTS ai_results (
    id          BIGINT      NOT NULL AUTO_INCREMENT,
    snippet_id  BIGINT      NULL,
    user_id     BIGINT      NULL,
    type        VARCHAR(20) NOT NULL COMMENT 'tag / explain / optimize / dedupe',
    model       VARCHAR(50) NOT NULL DEFAULT '',
    prompt_ver  VARCHAR(20) NOT NULL DEFAULT 'v1',
    result_json MEDIUMTEXT  NULL,
    cost_tokens INT         NOT NULL DEFAULT 0,
    created_at  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_ai_snip_type (snippet_id, type),
    KEY idx_ai_user (user_id),
    CONSTRAINT fk_ai_snip FOREIGN KEY (snippet_id) REFERENCES snippets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 片段向量（当前实现：本地哈希 n-gram 向量，便于无依赖演示；接入 ES 后可迁走）
CREATE TABLE IF NOT EXISTS snippet_embeddings (
    snippet_id  BIGINT       NOT NULL,
    model       VARCHAR(50)  NOT NULL,
    dim         SMALLINT     NOT NULL,
    vector_json MEDIUMTEXT   NOT NULL,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (snippet_id),
    CONSTRAINT fk_emb_snip FOREIGN KEY (snippet_id) REFERENCES snippets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 常用查询索引补充
CREATE INDEX idx_snip_updated ON snippets (updated_at);
CREATE INDEX idx_ai_created ON ai_results (created_at);
