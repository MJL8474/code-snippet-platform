# 代码片段智能管理平台（CSP）

“人工智能+”软件应用开发综合实训作品 —— 给个人和小型团队一个“存得下、找得到、看得懂”的代码片段管理平台。

- 实训方向：AI 创新应用开发
- 组员：贾昊（组长/项目管理、需求分析）、穆建灵（后端开发、部署）、武轩宇（文档、测试、PPT）、朱健康（前端开发、界面设计）、邓钧友（数据库设计、演示视频）
- 文档：需求分析（第 14 周）→ 系统设计（第 15 周）→ 本工程（第 16—17 周）

---

## 1. 当前进度（这个仓库里有什么）

| 模块 | 状态 | 说明 |
|---|---|---|
| 后端 API | ✅ 已实现 | 认证、片段 CRUD、版本、标签、评论、团队、检索、AI 标注/解释/优化、密钥扫描、导出 |
| 数据库 | ✅ 已实现 | `backend/src/main/resources/db/init.sql`，与《系统设计报告》第 12 章一致 |
| 部署 | ✅ 已实现 | `deploy/docker-compose.yml` + `deploy/nginx.conf` + `backend/Dockerfile` |
| 大模型 | ✅ 已实现 | 文心一言（千帆）v2 / classic 双模式；未配置时自动降级为规则式 |
| 语义检索 | ⚠️ 简化实现 | 用本地 n-gram 向量 + 余弦相似度（MySQL 存取），**未接 Elasticsearch**，见第 7 节 |
| 前端 | ⏳ 待朱健康实现 | 接口见 `docs/API.md`；`frontend/smoke.html` 是一个可用的接口自测页 |
| 测试 | ⏳ 待武轩宇执行 | 用例见 `docs/test-cases.md` |

---

## 2. 快速开始

### 方式 A：Docker Compose（推荐，一键起全栈）

```bash
cd deploy
cp .env.example .env          # 填入 ERNIE_API_KEY 等
docker compose up -d --build  # 首次会下载镜像并编译后端，需几分钟
```

- 后端：http://localhost:8080
- 前端：http://localhost （把前端静态文件放到 `frontend/`）
- MySQL：localhost:3306（库 `csp`，root / `root123`，以 .env 为准）
- 数据库脚本会自动执行 `init.sql`
- 查看日志：`docker compose logs -f backend`

> 演示验收时建议带 `.env` 一起用；`.env` 不要提交到 Git，`.env.example` 里只保留空值。

### 方式 B：本地开发（IDE 或命令行）

前置：JDK 17、Maven 3.9+、一个 MySQL 8（本机或 Docker 起的都行）。

```bash
# 1) 建库建表
mysql -uroot -p < backend/src/main/resources/db/init.sql

# 2) 启动后端
cd backend
mvn spring-boot:run
# 或先打包：mvn -DskipTests package && java -jar target/csp-backend-1.0.0.jar
```

常用环境变量（不填就用 `application.yml` 的默认值）：

```bash
export SPRING_DATASOURCE_URL="jdbc:mysql://localhost:3306/csp?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false"
export SPRING_DATASOURCE_USERNAME=root
export SPRING_DATASOURCE_PASSWORD=root123
export CSP_JWT_SECRET="换成至少32字节的随机串"
export CSP_LLM_MODE=v2                 # v2 | classic | none
export ERNIE_API_KEY="千帆控制台的 API Key"
export CSP_LLM_MODEL=ernie-3.5-8k
```

首次启动会自动创建管理员 **admin / admin123**（`csp.bootstrap.enabled=true` 时）。验证：

```bash
curl http://localhost:8080/api/ping
# {"code":0,"msg":"ok","data":"pong"}
```

### 方式 C：只验证后端逻辑（不需要数据库）

```bash
cd backend
javac -encoding UTF-8 -d out-pure \
  src/main/java/com/mjl/csp/ai/EmbeddingUtil.java \
  src/main/java/com/mjl/csp/ai/SecretScanner.java \
  src/main/java/com/mjl/csp/security/JwtUtil.java \
  src/test/java/com/mjl/csp/PureLogicTest.java
java -cp out-pure PureLogicTest
```

纯 JDK 的三块核心逻辑（JWT 签名、向量相似度、密钥扫描）不需要 Spring 即可自测。

---

## 3. 文心一言怎么配

`application.yml` 里 `csp.llm.mode` 三选一：

| mode | 需要填 | 接口 | 说明 |
|---|---|---|---|
| `v2`（默认，推荐） | `ERNIE_API_KEY` | `https://qianfan.baidubce.com/v2/chat/completions` | 千帆 ModelBuilder V2，OpenAI 兼容，Bearer 鉴权 |
| `classic` | `ERNIE_API_KEY` + `ERNIE_SECRET_KEY` | `aip.baidubce.com` oauth + wenxinworkshop | 旧版 AK/SK 换 access_token |
| `none` | 不需要 | —— | 关闭大模型，AI 功能走规则兜底 |

模型名示例：`ernie-4.0-8k`、`ernie-3.5-8k`、`ernie-speed-8k`（以你账号下可用的为准）。
验证是否配好：

```bash
curl -H "Authorization: Bearer <你的token>" http://localhost:8080/api/ai/status
# {"enabled":true,"mode":"v2","model":"ernie-3.5-8k",...}
```

> 没配 Key 时：保存片段仍正常，AI 标注自动降级、解释/优化返回 `degraded:true` 的提示，不会报 500。演示前建议先配好 Key。

---

## 4. 目录结构

```text
csp/
├── backend/                        Spring Boot 3 后端
│   ├── pom.xml
│   ├── Dockerfile
│   └── src/main/
│       ├── java/com/mjl/csp/
│       │   ├── CspApplication.java
│       │   ├── common/             Result / ApiException / 全局异常
│       │   ├── config/             CORS、异步线程池
│       │   ├── security/           JWT、过滤器、UserContext
│       │   ├── ai/                 文心一言客户端、向量、密钥扫描
│       │   ├── service/            用户、片段、检索、AI、团队
│       │   └── controller/         REST 接口
│       └── resources/
│           ├── application.yml
│           └── db/init.sql
├── deploy/
│   ├── docker-compose.yml
│   ├── nginx.conf
│   └── .env.example
├── frontend/                       前端（朱健康）放静态文件即可
│   └── smoke.html                  接口自测页（现在就能用）
└── docs/
    ├── API.md                      接口文档（前端对接用）
    ├── api-samples.http            REST Client / IDEA 请求样例
    └── test-cases.md               功能测试用例（对应 R-01 ~ R-13）
```

---

## 5. 默认账号与权限

- 管理员：`admin / admin123`（首次启动自动创建；上线前请改密码或关闭 bootstrap）
- 角色：`dev`（普通开发者）、`leader`（技术负责人，可标记“已验证”）、`admin`
- 修改角色：
  ```bash
  # 需要一个 admin token
  curl -X PUT http://localhost:8080/api/admin/users/2/role \
       -H "Authorization: Bearer <admin token>" \
       -H "Content-Type: application/json" -d '{"role":"leader"}'
  ```

---

## 6. 接口速览

完整请求/响应见 [docs/API.md](docs/API.md)。所有接口统一返回：

```json
{ "code": 0, "msg": "ok", "data": {} }
```

除 `/api/auth/login`、`/api/auth/register`、`/api/ping` 外都需要请求头
`Authorization: Bearer <token>`。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | /api/auth/register | 注册 |
| POST | /api/auth/login | 登录，返回 token |
| GET | /api/auth/me | 当前用户 |
| GET | /api/snippets | 列表（page、size、keyword、language、tag、teamId、scope） |
| GET | /api/snippets/{id} | 详情（含 tags） |
| POST | /api/snippets | 新建（body 里 `force=true` 可跳过密钥拦截） |
| PUT | /api/snippets/{id} | 修改（自动生成新版本） |
| DELETE | /api/snippets/{id} | 删除 |
| GET | /api/snippets/{id}/versions | 版本列表 |
| POST | /api/snippets/{id}/versions/{n}/rollback | 回滚到某版本 |
| POST | /api/snippets/{id}/copy | 一键复用（引用计数 +1） |
| POST | /api/snippets/{id}/verify | 标记“已验证”（leader/admin） |
| POST | /api/snippets/{id}/pin | 置顶 / 取消置顶 |
| GET | /api/snippets/{id}/export?format=md\|json | 导出 |
| GET/POST | /api/snippets/{id}/comments | 评论列表 / 发表评论 |
| GET | /api/snippets/tags/all | 所有标签 |
| GET | /api/search?q=&mode=keyword\|semantic\|hybrid&topK=5 | 检索 |
| POST | /api/ai/annotate | 粘贴代码预览 AI 标注 |
| POST | /api/ai/explain | AI 解释片段 |
| POST | /api/ai/optimize | AI 优化建议 |
| GET | /api/ai/status | AI 配置状态 |
| POST/GET | /api/teams、/api/teams/mine、/api/teams/join、/api/teams/{id}/members | 团队 |

---

## 7. 与设计报告的差异（要写进第 16 章实现说明）

为了让项目在第 16—17 周能**稳定跑起来、少运维**，本实现做了三处简化，功能与验收指标不受影响：

1. **检索没有接 Elasticsearch**，改为 MySQL 存向量 + 内存余弦计算；关键词检索用 LIKE + 加权。
   接口 `/api/search?mode=` 已经预留，后续把 `SearchService` 三段 SQL 换成 ES 查询即可，前端不用改。
2. **鉴权没有引入完整 Spring Security**，用 `AuthFilter` + 手写 HS256 JWT + BCrypt（`spring-security-crypto`），
   少一层配置、部署更稳。
3. **没有用 Redis**，AI 结果缓存与限流在 JVM 内存里（`ConcurrentHashMap`），重启即失效；演示够用，生产可换 Redis。

如果答辩时被追问，可以回答：“架构上已经把 AI、检索、存储分层，替换点都收在 SearchService / AiService / ErnieClient 三个类里，
换 ES 或 Redis 只动实现不动接口。” —— 这也是第 14 章 NFR-05（可维护性）的落地。

---

## 8. 待办（第 16—17 周）

- [ ] 朱健康：按 `docs/API.md` 做页面（登录、片段库、详情、新建/编辑、语义检索、团队、管理后台），静态文件放 `frontend/`
- [ ] 武轩宇：按 `docs/test-cases.md` 执行，回填“实测/结论”，补充性能测试与 Top-5 命中率评测
- [ ] 邓钧友：核对 `init.sql` 与 ER 图；录演示视频
- [ ] 穆建灵：在真机跑通、接 ES（可选）、把 `.env` 里 Key 配好、写部署说明
- [ ] 全员：第 16—17 周合并完整实训报告第三至五部分、录 5—8 分钟讲解视频、上传网盘（按第 13 周命名规范）
