# 测试用例（供武轩宇执行）

- 测试对象：后端接口（`backend` 工程）与前端页面（朱健康完成后补 UI 步骤）
- 测试方式：Postman / `docs/api-samples.http` / 前端页面
- 前置：`docker compose up -d` 或本地 `mvn spring-boot:run` 已启动；已用 admin 登录拿到 token
- 执行后请在「实测」「结论」两列回填，未通过项记录现象与日志

> 用例编号与《系统设计报告》第 17 章 17.2 的表格大体对应，回填结果时两边保持一致。

## 一、功能测试

| 编号 | 用例 | 前置条件 | 步骤要点 | 预期结果 | 对应需求 | 实测 | 结论 |
|---|---|---|---|---|---|---|---|
| TC-01 | 注册 / 登录 | 无 | `POST /api/auth/register` 新建用户 → `POST /api/auth/login` | 注册成功返回 user；登录返回 token；`GET /api/auth/me` 带 token 返回本人 | R-12 |  |  |
| TC-02 | 未登录访问 | 无 | 不带 token 调 `GET /api/snippets` | 返回 HTTP 401，`msg` 为“未登录或登录已过期” | R-12 |  |  |
| TC-03 | 新建片段（正常） | 已登录 | `POST /api/snippets`，含 title/language/code/tags | 返回 200，`data.id` 有值，`data.tags` 与传入一致；列表能查到 | R-01、R-02 |  |  |
| TC-04 | 新建时缺必填 | 已登录 | 传空 title 或空 code | 返回 400，`msg` 提示“标题不能为空/代码不能为空” | R-01 |  |  |
| TC-05 | 密钥拦截 | 已登录 | code 里写 `password = "abc12345678"`，`force` 不传 | 返回 **409**，`msg` 含“疑似密钥/口令赋值（第 N 行）”；`force:true` 再提交可成功 | R-11 |  |  |
| TC-06 | 编辑与版本 | 已登录 | `PUT /api/snippets/{id}` 改 code 两次 → `GET /api/snippets/{id}/versions` | 版本号递增（1,2,3），每版 code 是当时内容 | R-02 |  |  |
| TC-07 | 版本回滚 | 有 ≥2 个版本 | `POST /api/snippets/{id}/versions/1/rollback` | 片段 code 回到 v1；版本列表新增一条“回滚到 v1” | R-02 |  |  |
| TC-08 | 关键词检索 | 库内有 3 条以上片段 | `GET /api/search?q=标点&mode=keyword` | 返回命中片段，标题命中的排在代码命中的前面（看 score） | R-03 |  |  |
| TC-09 | 语义检索 | 库内有相关片段 | `GET /api/search?q=把中文标点换成英文&mode=semantic&topK=5` | 返回语义相关片段（不要求字面包含“中文标点”）；`items` 非空 | R-04 |  |  |
| TC-10 | 混合检索 | 同上 | `mode=hybrid` | 返回 `score/semanticScore/keywordScore` 三个分；结果非空 | R-04 |  |  |
| TC-11 | AI 自动标注（保存后异步） | 已配置 ERNIE_API_KEY | 新建片段后等待 2—5 秒，`GET /api/snippets/{id}` | `status` 变为 `active`；空 description/language 被补全；标签被补 2—4 个 | R-05 |  |  |
| TC-12 | AI 标注（粘贴预览） | 已配置 Key | `POST /api/ai/annotate` 传一段陌生代码 | 返回 `summary/language/tags`，`source` 为 `llm` 或 `cache` | R-05 |  |  |
| TC-13 | AI 未配置时降级 | `CSP_LLM_MODE=none` 或 Key 留空 | 新建片段 + `POST /api/ai/annotate`、`/api/ai/explain` | 新建仍成功；标注 `source=rule`；解释返回 `degraded:true` 而非 500 | R-13、NFR-04 |  |  |
| TC-14 | AI 解释 / 优化 | 已配置 Key | `POST /api/ai/explain`、`/api/ai/optimize` 传 snippetId | 返回中文分点说明；第二次同请求 `cached=true` | R-06、R-07 |  |  |
| TC-15 | AI 限流 | 已配置 Key | 同一用户 1 分钟内连发 25 次 `/api/ai/optimize`（不同片段） | 超过 20 次后返回 429“AI 调用过于频繁” | R-13 |  |  |
| TC-16 | 评论 | 已登录，有片段 | `POST /api/snippets/{id}/comments` → `GET` 同路径 | 评论落库，返回 `username/display_name` | R-10 |  |  |
| TC-17 | 已验证标记 | 用 leader 或 admin 登录 | `POST /api/snippets/{id}/verify` | `verified=true`；用普通 dev 调则 403 | R-10 |  |  |
| TC-18 | 一键复用 | 已登录 | `POST /api/snippets/{id}/copy` | 返回 code/language；`refCount` 每次 +1 | R-09 |  |  |
| TC-19 | 置顶 | 创建者登录 | `POST /api/snippets/{id}/pin` 两次 | `pinned` true/false 切换；置顶的排在列表前面 | R-09 |  |  |
| TC-20 | 权限隔离 | 用户 A 建 private 片段 | 用户 B `GET /api/snippets/{id}` | B 得到 404（片段不存在或无权访问）；列表也不出现 | R-12、NFR-03 |  |  |
| TC-21 | 团队共享 | A 建团队，B 用邀请码加入 | A 建片段 `visibility=team, teamId=团队` → B 查询 | B 能看到该片段，且能在列表里筛选 `teamId` | R-10 |  |  |
| TC-22 | 导出 | 有片段 | `GET /api/snippets/{id}/export?format=md` 与 `json` | md 含标题/语言/标签/代码块；json 字段完整 | R-12（导入导出） |  |  |
| TC-23 | 标签列表 | 库内有标签 | `GET /api/snippets/tags/all` | 返回 name/type/count，count 正确 | R-01 |  |  |

## 二、性能测试（对应 NFR-01 / NFR-02）

用 JMeter 或 Apache Bench，对着已启动的后端压 50 并发、持续 3 分钟：

```bash
# 示例（Apache Bench，需先拿到 token）
ab -n 2000 -c 50 -H "Authorization: Bearer <token>" "http://localhost:8080/api/snippets?page=1&size=10"
```

记录：平均响应时间、P95、错误率。目标：列表/检索 ≤1 秒，语义检索端到端 ≤2 秒，无 5xx。

| 接口 | 并发 | 平均耗时 | P95 | 错误率 | 是否达标 |
|---|---|---|---|---|---|
| GET /api/snippets | 50 |  |  |  |  |
| GET /api/search?mode=keyword | 50 |  |  |  |  |
| GET /api/search?mode=hybrid | 50 |  |  |  |  |
| POST /api/snippets | 50 |  |  |  |  |

## 三、检索效果评测（对应 NFR-08，Top-5 命中率 ≥85%）

1. 准备 10 条以上有代表性的片段（不同语言、不同用途）。
2. 写 50 条查询（覆盖：字面能匹配的、换说法的、按用途描述的、中文/英文混合的），每条人工标注“应该命中的片段 id”。
3. 依次调 `/api/search?mode=hybrid&topK=5`，把返回 id 与标注比对：命中记 1，否则 0。
4. 命中率 = 命中查询数 / 50；≥ 85% 达标。
5. 记录调参前后对比（`topK`、`mode`、权重 0.6/0.4 可调的位置在 `SearchService.hybrid`）。

| 轮次 | 查询数 | 命中数 | 命中率 | 说明 |
|---|---|---|---|---|
| 1（初始） | 50 |  |  |  |
| 2（调参后） | 50 |  |  |  |

## 四、缺陷记录

| 编号 | 描述 | 严重程度 | 状态 | 备注 |
|---|---|---|---|---|
| BUG-01 |  |  |  |  |

## 五、填表说明

- 「实测」列写实际返回（或写“同预期”）；「结论」列写“通过 / 不通过 / 阻塞”。
- 不通过时把 `docker compose logs backend` 的相关报错贴到缺陷表。
- AI 相关用例（TC-11 ~ TC-15）依赖 `ERNIE_API_KEY` 是否配置，若为 `none` 模式请按 TC-13 的预期判断。
- 用例 20 的“用户 B”需要另注册一个账号；角色用 admin 的 `/api/admin/users/{id}/role` 调整。

## 六、执行记录（自动脚本）

| 日期 | 环境 | 脚本 | 结果 |
|---|---|---|---|
| 2026-12-23 | Windows 11 + Docker Desktop + WSL2，`docker compose up -d`（mysql:8.0、nginx:1.25-alpine、deploy-backend），访问 `http://127.0.0.1` | `docs/api-test.ps1` | **25 / 25 PASS** |

脚本覆盖：登录（admin）、未登录 401、新建片段、缺标题 400、密钥拦截 409 与 force 保存、编辑生成新版本、回滚 v1、
关键词/语义/混合检索、AI 预览标注、保存后**异步** AI 标注（等待 status=active 且 description 被补全，最多轮询 30 秒）、
AI 解释、AI 优化建议、评论、标记已验证、一键复用（refCount+1）、置顶、私有片段对他人 404、
团队邀请码加入 + team 片段可见、导出 Markdown/JSON、标签列表。

另外单独验证了“AI 不可用降级”（另起后端容器 `CSP_LLM_MODE=none`）：
`/api/ai/annotate` 返回 `source=rule`、`summary=代码片段（约 2 行，AI 标注暂不可用）`；
`/api/ai/explain` 返回 `degraded=true`、`model=none`，HTTP 仍为 200。

> 执行过程中发现并修复了两个问题（已记入报告 16.6 / README 第 8 节）：
> 1. Docker 首次启动时 MySQL 还在导入 `init.sql`，后端建管理员失败 → 初始化加 90 秒重试（`52868c4`）。
> 2. AI 标注命中缓存（`source=cache`）时未回填 description/language/tags → 改为 `!rule` 即视为有效标注（`608ac25`）。
