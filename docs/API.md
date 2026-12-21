# 后端接口文档（前端对接用）

- 基地址（本地）：`http://localhost:8080`
- 基地址（Docker/Nginx 同源）：`http://localhost`（`/api` 会被 nginx 转发到后端）
- 统一返回结构：

```json
{ "code": 0, "msg": "ok", "data": { } }
```

- `code = 0` 成功；非 0 为错误码（与 HTTP 状态码一致，如 401 未登录、403 无权限、404 不存在、409 冲突/密钥拦截、429 AI 频繁、502/503 AI 不可用）。
- 除登录、注册、`/api/ping` 外，**所有请求都要带** `Authorization: Bearer <token>`。
- `Content-Type: application/json; charset=UTF-8`（GET 不需要）。

---

## 1. 认证

### POST `/api/auth/register` 注册

请求：

```json
{ "username": "mjl", "password": "123456", "email": "mjl@example.com", "displayName": "穆建灵" }
```

响应 `data`：

```json
{ "id": 2, "username": "mjl", "role": "dev", "displayName": "穆建灵", "email": "mjl@example.com" }
```

### POST `/api/auth/login` 登录

请求：`{ "username": "admin", "password": "admin123" }`

响应 `data`：

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....",
  "user": { "id": 1, "username": "admin", "role": "admin", "displayName": "管理员", "email": "admin@local" }
}
```

> 前端把 token 存 localStorage，后续请求加 `Authorization: Bearer <token>`；`role=leader/admin` 才能看到“标记已验证”按钮。

### GET `/api/auth/me` 当前用户

响应 `data`：`{ "id":1, "username":"admin", "role":"admin", "display_name":"管理员", ... }`

### GET `/api/admin/users`（admin）用户列表
### PUT `/api/admin/users/{id}/role`（admin）

请求：`{ "role": "leader" }`（可选值 `dev` / `leader` / `admin`）

### GET `/api/ping` 健康检查（免登录）

响应：`{ "code":0, "msg":"ok", "data":"pong" }`

---

## 2. 片段

### GET `/api/snippets` 列表 / 搜索 / 筛选

查询参数（都可选）：

| 参数 | 说明 |
|---|---|
| `page` | 页码，从 1 开始，默认 1 |
| `size` | 每页条数，默认 10，最大 100 |
| `keyword` | 关键词（匹配标题 / 描述 / 代码） |
| `language` | 语言，如 `python` |
| `tag` | 标签名 |
| `teamId` | 只看某团队 |
| `scope` | `mine`（我的）/ `public`（公开）/ 不传（全部可见） |

响应 `data`：

```json
{
  "total": 12, "page": 1, "size": 10,
  "items": [
    {
      "id": 3, "ownerId": 2, "teamId": null,
      "title": "中文标点替换工具", "language": "python",
      "code": "def to_en_punct(text: str) -> str: ...",
      "description": "把中文标点替换成英文",
      "env": "Python 3.10+", "dependencies": "[]", "extra": "",
      "visibility": "public", "verified": true, "pinned": false,
      "refCount": 3, "status": "active",
      "createdAt": "2026-12-01 10:00:00", "updatedAt": "2026-12-01 10:00:00",
      "tags": ["Python", "字符串处理"]
    }
  ]
}
```

### GET `/api/snippets/{id}` 详情

响应 `data`：同列表里的单个 item（含 `tags`）。

### POST `/api/snippets` 新建

请求：

```json
{
  "title": "中文标点替换工具",
  "language": "python",
  "code": "def to_en_punct(text): ...",
  "description": "把中文标点替换成英文",
  "env": "Python 3.10+",
  "dependencies": "[]",
  "extra": "{\"适用条件\":\"纯文本\"}",
  "visibility": "public",
  "teamId": null,
  "tags": ["字符串处理", "文本清洗"],
  "force": false
}
```

- 命中密钥规则且 `force` 不为 true 时返回 **409**，`msg` 里写明命中的类型与行号；确认保存再带 `"force": true`。
- 新建后默认 `status=pending`，后端异步调用 AI 补说明/标签，完成后变 `active`（前端可隔几秒刷新详情）。

### PUT `/api/snippets/{id}` 修改（仅创建者 / admin）

请求体同新建。会自动生成新版本记录（版本号递增）。

### DELETE `/api/snippets/{id}` 删除（仅创建者 / admin）

### GET `/api/snippets/{id}/versions` 版本列表

响应 `data`：`[{ "version_no":3, "title":"...", "code":"...", "change_note":"编辑保存", "created_at":"..." }, ...]`

### POST `/api/snippets/{id}/versions/{versionNo}/rollback` 回滚

响应 `data`：回滚后的片段详情。

### POST `/api/snippets/{id}/copy` 一键复用

响应 `data`：`{ "id":3, "code":"...", "language":"python" }`（同时 `ref_count + 1`）

### POST `/api/snippets/{id}/verify` 标记“已验证”（leader / admin）

响应 `data`：片段详情（`verified: true`）

### POST `/api/snippets/{id}/pin` 置顶 / 取消置顶（创建者 / admin）

响应 `data`：片段详情（`pinned` 取反）

### GET `/api/snippets/{id}/export?format=md|json` 导出

- `format=md` 返回 `Content-Type: text/markdown` 的纯文本（Markdown，含说明与代码块）
- `format=json` 返回 `application/json`

### GET `/api/snippets/{id}/comments` 评论列表

响应 `data`：`[{ "id":1, "content":"已用于文本清洗", "created_at":"...", "username":"mjl", "display_name":"穆建灵" }]`

### POST `/api/snippets/{id}/comments` 发表评论

请求：`{ "content": "已用于文本清洗，稳。" }`

### GET `/api/snippets/tags/all` 所有标签

响应 `data`：`[{ "id":1, "name":"python", "type":"custom", "count":4 }]`

---

## 3. 检索

### GET `/api/search?q=自然语言或关键词&mode=hybrid&topK=5`

| 参数 | 说明 |
|---|---|
| `q` | 查询串（必填） |
| `mode` | `keyword` / `semantic` / `hybrid`（默认 hybrid，推荐） |
| `topK` | 返回条数，默认 5，最大 20 |

响应 `data`：

```json
{
  "q": "把文本里的中文标点换成英文",
  "mode": "hybrid",
  "degraded": false,
  "items": [
    {
      "id": 3, "title": "中文标点替换工具", "language": "python",
      "description": "把中文标点替换成英文", "visibility": "public",
      "verified": true, "code": "def to_en_punct(text): ...",
      "score": 0.42, "semanticScore": 0.52, "keywordScore": 0.33
    }
  ]
}
```

- `degraded=true` 表示检索出错（如向量库异常）已自动退回关键词检索，前端可提示“已切换为关键词检索”。
- 当前语义检索用本地向量（不调外部服务），所以不依赖大模型 Key。

---

## 4. AI

### GET `/api/ai/status`

```json
{ "enabled": true, "mode": "v2", "model": "ernie-3.5-8k", "ratePerMinute": 20, "cacheHours": 24, "promptVersion": "v1" }
```

### POST `/api/ai/annotate` 粘贴代码预览标注（不入库）

请求：`{ "code": "def to_en_punct(text): ...", "language": "python" }`（language 可不传）

响应 `data`：

```json
{ "summary": "把中文标点替换为英文标点", "language": "python", "tags": ["字符串处理","文本清洗"], "source": "llm" }
```

- `source` 可能为 `llm`（文心一言）/ `rule`（规则兜底）/ `cache`（命中缓存）。

### POST `/api/ai/explain` 解释片段

请求：`{ "snippetId": 3 }`

响应 `data`：

```json
{ "result": "1) 整体作用：……\n2) 关键步骤：……", "model": "ernie-3.5-8k", "tokens": 321, "promptVersion": "v1", "degraded": false, "cached": false }
```

### POST `/api/ai/optimize` 优化建议

请求、响应同 explain，只是 `result` 是可读性/性能/安全三方面的改进点。

- AI 未配置时返回 `degraded: true` 与提示文本（HTTP 仍是 200），前端可正常展示。
- 每个用户每分钟最多 `ratePerMinute` 次模型调用（默认 20），超限返回 **429**。

---

## 5. 团队

### POST `/api/teams` 创建团队（创建者自动成为 owner）

请求：`{ "name": "算法组" }`
响应 `data`：`{ "id":1, "name":"算法组", "owner_id":2, "invite_code":"a1b2c3d4", "created_at":"..." }`

### GET `/api/teams/mine` 我的团队

响应 `data`：`[{ "id":1, "name":"算法组", "invite_code":"a1b2c3d4", "owner_id":2, "my_role":"owner", ... }]`

### POST `/api/teams/join` 凭邀请码加入

请求：`{ "inviteCode": "a1b2c3d4" }`

### GET `/api/teams/{teamId}/members` 成员列表

响应 `data`：`[{ "id":2, "username":"mjl", "display_name":"穆建灵", "role":"owner", "joined_at":"..." }]`

---

## 6. 前端对接要点

1. **登录后**：`localStorage.token = data.token`；封装一个 `request()`，自动加 `Authorization`，遇到 401 跳登录页。
2. **新建页**：粘贴代码后先调 `/api/ai/annotate` 预览说明与标签（300ms 防抖），用户可修改；保存走 `/api/snippets`。
3. **密钥拦截**：POST 返回 409 时把 `msg` 弹成确认框，用户确认后带 `force:true` 再提交。
4. **检索页**：默认 `mode=hybrid`；结果卡片显示标题、语言、标签、摘要、相似度（`score`）；`degraded=true` 时加一条提示。
5. **详情页**：`GET /api/snippets/{id}` 拿代码与元数据；右侧 AI 面板调 `/api/ai/explain`、`/api/ai/optimize`，结果按需缓存（后端已缓存 24h）。
6. **团队**：`GET /api/teams/mine` 给下拉框；保存片段时带 `teamId` 并设 `visibility: "team"`。
7. **错误提示**：非 0 `code` 时直接用 `msg` 文案展示即可（后端提示都是中文、可读）。
