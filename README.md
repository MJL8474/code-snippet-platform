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
| 前端 | ✅ 已实现（源码在 `frontend/app/`） | SnippetVault：React 19 + TypeScript + Vite + Tailwind + shadcn/ui，含列表防抖、代码高亮、AI 面板、密钥扫描；支持 Mock/真实后端切换；构建后放进 `frontend/` 即由 Nginx 托管 |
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
├── frontend/                       前端（朱健康）
│   ├── app/                        前端工程源码：SnippetVault（React 19 + TS + Vite + Tailwind + shadcn/ui）
│   ├── index.html                  占位首页（正式构建产物复制到这里后替换）
│   └── smoke.html                  接口自测页（现在就能用）
└── docs/
    ├── API.md                      接口文档（前端对接用）
    ├── api-samples.http            REST Client / IDEA 请求样例
    ├── api-test.ps1                接口冒烟测试脚本（25 项，PowerShell）
    ├── screenshots/                报告 16.4 用的三张页面截图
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

## 8. Docker 部署踩坑记录（实测，2026-12-22/23）

> 这一节是实际部署时遇到的问题和解决方法，写报告（16.6 部署实现）、讲视频都可以直接用。

### 8.1 前置：WSL2 + Docker Desktop

1. 管理员 PowerShell 执行 `wsl --install --no-distribution` → 重启。
   `wsl --status` 显示“默认版本: 2”即可（提示不支持 WSL1 不用管，Docker 只用 WSL2）。
2. 安装 Docker Desktop。**不要**用 `winget install`：winget 的 Delivery Optimization 在这台机器上下到 588MB 卡死，
   留下的临时文件开头 64 字节全是 0、SHA256 对不上，是残片。
   改成直接下载 `https://desktop.docker.com/win/main/amd64/<build>/Docker%20Desktop%20Installer.exe`
   （本次为 4.103.0，591MB），校验 SHA256 与 winget-pkgs 清单一致后再安装：
   ```powershell
   # 先校验再装（SHA256 应与官方清单一致）
   Get-FileHash 'Docker Desktop Installer.exe' -Algorithm SHA256
   # 安装（管理员）：静默、接受许可、使用 WSL2 后端
   .\Docker Desktop Installer.exe install --quiet --accept-license --backend=wsl-2 --no-windows-containers
   ```

### 8.2 Docker Hub 直连超时 → 配镜像加速

`docker compose up` 报 `dialing registry-1.docker.io:443 … timeout`。测了几个国内镜像的 `/v2/`（返回 401 即可用），
写入 `%USERPROFILE%\.docker\daemon.json` 后重启 Docker Desktop：

```json
{
  "builder": { "gc": { "defaultKeepStorage": "20GB", "enabled": true } },
  "experimental": false,
  "registry-mirrors": [
    "https://docker.m.daocloud.io",
    "https://docker.1ms.run",
    "https://docker.xuanyuan.me"
  ]
}
```

验证：`docker info --format '{{json .RegistryConfig.Mirrors}}'` 应能看到这三个地址。
镜像 `mysql:8.0`（1.1GB）、`nginx:1.25-alpine` 由此顺利拉下。

### 8.3 本机 3306 已被本地 MySQL 占用

compose 里 mysql 服务**不向宿主机暴露 3306**（只走 compose 内部网络，后端用 `host=mysql` 连接），
所以本地 MySQL80 不用停。需要客户端连容器里的库时，临时加 `"3307:3306"` 即可。

### 8.4 首次启动管理员没建（竞态）——已修复

现象：`docker compose up -d` 后日志有 `[CSP] 跳过管理员初始化：Failed to obtain JDBC Connection`，
`users` 表为空，登录返回“用户名或密码错误”。
原因：mysql 容器的健康检查 `mysqladmin ping` 通过时，`init.sql` 可能还在导入，后端启动太快。
修复：`UserService.bootstrapAdmin()` 加了**最多 90 秒的重试**（每 3 秒一次），提交 `52868c4`。
验证：`docker compose down -v` 清空数据卷再 `up`，日志显示“第 1 次失败 → 已创建默认管理员”，登录成功。

### 8.5 AI 标注命中缓存时不回填——已修复

现象：冒烟测试的 TC-11 失败，`status` 变 `active` 但 `description` 为空。
原因：`AiService.annotateAsync` 只在 `source=llm` 时回填，而缓存命中时 `source=cache`。
修复：改成 `!"rule".equals(source)` 即视为有效 AI 结果（提交 `608ac25`）。

### 8.6 切到真实后端报 Network Error（已修复）

现象：前端在 Mock 模式下切到「Spring Boot 后端」，列表显示“接口请求失败：Network Error”，也不弹登录框。
原因有两层：① 切模式时还拿着 Mock 的假 token（`demo-local-jwt-token`），后端返回 401；② 401 是 AuthFilter 直接写的，
不经过 Spring MVC 的 CORS 处理，响应没有 `Access-Control-Allow-Origin`，浏览器把它当作网络错误，前端拿不到 401 就不会自动登出。
修复：切到 Spring Boot 模式时清掉假 token 并自动弹登录框（登录后整页刷新带新 token 拉数据）；后端 401 响应补上 CORS 头。
验证：CDP 模拟“假 token + 真实后端”，会自动弹出登录框，admin/admin123 登录后列出 27 条库内片段。

### 8.7 当前部署验证（实测）

```text
csp-mysql    Up (healthy)
csp-backend  Up  0.0.0.0:8080->8080
csp-web      Up  0.0.0.0:80->80

GET http://localhost/api/ping       → {"code":0,"msg":"ok","data":"pong"}
GET http://localhost/               → 200（占位首页）
GET http://localhost/smoke.html     → 200
POST http://localhost/api/auth/login admin/admin123 → code=0
GET /api/ai/status                  → enabled=true, mode=v2, model=ernie-5.5-flash-preview
```

接口冒烟测试脚本 `docs/api-test.ps1`（25 项断言，覆盖登录/401、增删改、密钥拦截、版本、回滚、三种检索、
AI 标注/解释/优化、缓存、评论、验证、复用、置顶、权限隔离、团队共享、导出、标签、异步标注）**全部 PASS**。

### 8.8 常用命令

```powershell
cd D:\csp\deploy
docker compose up -d            # 启动（日常）
docker compose up -d --build    # 改代码后重建
docker compose down             # 停止
docker compose down -v          # 连数据卷一起清掉（重来一遍）
docker compose ps
docker compose logs -f backend
```

- 改了 Key / 密码：改 `deploy\.env` 再 `docker compose up -d`
- 本机 8080 不能同时给 IDEA 后端和容器后端用：跑 IDEA 前先 `docker compose down`

---

## 9. 前端工程（SnippetVault，`frontend/app/`）

技术栈：React 19 + TypeScript 5.9 + Vite 7.2 + Tailwind CSS 3.4 + shadcn/ui（Radix UI）；
React Router 7（HashRouter，`base: './'`，可放任意子路径）；Zustand 5 状态管理；Axios；highlight.js 11；PWA 清单 + service worker。

页面：`/` 片段库（搜索防抖 300ms、hybrid/semantic/keyword、语言/标签/排序筛选、分栏/卡片视图、分页 6 条/页）、
`/snippets/new` 新建、`/snippets/:id` 详情（代码高亮 + 元数据 + 相关片段 + AI 面板）、`/snippets/:id/edit` 编辑。
默认 **Mock 模式**（示例数据 + localStorage），可在账号菜单/左下角接口状态切到真实后端 `http://localhost:8080`。

### 9.1 本地运行（需要 Node.js 18+ / npm）

```bash
cd frontend/app
npm install
npm run dev        # 开发预览 http://localhost:3000
npm run build      # 生产构建，产物在 frontend/app/dist/
```

### 9.2 与 Docker 部署配合

Nginx 容器挂载的是 `frontend/` 根目录，所以构建后把 `dist/` 里的文件复制到 `frontend/`（会覆盖占位 index.html，`smoke.html` 保留）：

```powershell
cd D:\csp\frontend\app
npm install
npm run build
Copy-Item dist\* ..\ -Recurse -Force
cd ..\..\deploy
docker compose up -d --build   # 或直接 docker compose restart web
```

浏览器打开 `http://localhost/`。前端连真实后端时在后端 `WebConfig` 已放开 CORS；跨网访问需把前端设置里的 baseUrl 改成后端实际地址。

> 说明：2026-12-23 已在本机构建并上线（commit `f70e93c`）：`frontend/` 根目录现在是 SnippetVault 的 dist 产物（index.html、assets/、icon、manifest、sw.js），Nginx 直接托管；`smoke.html` 仍在。
> **真实后端适配已完成**（commit `9f2b1a6`）：登录走 `/api/auth/login` 拿真 JWT；列表用后端 `size`/`items` 参数与字段；语义/混合检索走 `/api/search`（再并行取详情补全标签）；收藏用 `/pin`（后端即置顶）；密钥预检走新增的 `POST /api/security/scan`（后端 SecretScanner，失败退回本地）；AI 解读调 `/api/ai/explain` + `/api/ai/optimize`。默认仍是 **Mock 模式**，在账号菜单或左下角「Mock API 已连接」可切到「Spring Boot 接口模式」，登录用 admin / admin123。
> 另补齐三处：`snippets.views`（老库启动自动 ALTER 补列，详情打开 +1）、列表/详情 JOIN users 返回作者名 `ownerName`、AI explain 提示词 v2 末尾附“最小调用示例”代码块（缓存键带 PROMPT_VER）。

### 9.3 源码说明（写报告/答辩可参考）

- `src/pages/SnippetListPage.tsx`：搜索防抖（输入停顿 300ms 才发请求，页面显示“输入 N 次 → 关键词请求 M 次”）、分页、筛选
- `src/pages/SnippetDetailPage.tsx` + `components/CodeBlock.tsx` + `components/AiPanel.tsx`：代码高亮、AI 解读/优化/追问三页签、`utils/aiParse.ts` 容错解析模型 JSON
- `src/pages/SnippetEditorPage.tsx` + `components/SecretScanAlert.tsx` + `utils/secretScan.ts`：输入停顿 500ms 本地正则预检 + 服务端 SecretScanner 复扫、遮码、一键替换环境变量、未确认禁止保存
- `src/store/useAuthStore.ts`（persist 中间件，存 token/useMock/baseUrl）、`useSnippetStore.ts`（列表与目录状态，增删改 upsert）
- `src/api/client.ts`（Axios 实例：请求拦截加 Bearer、响应拦截解包 `{code,msg,data}`、401 自动登出）、`api/snippetApi.ts`（Mock/真实切换）
- 页面截图见 `docs/screenshots/`（报告 16.4 的图 16-2/16-3/16-4）

---

## 10. 待办（第 16—17 周）

- [x] 朱健康：前端 SnippetVault 已实现并入库（`frontend/app/`），三张页面截图已用于报告 16.4
- [x] 全员：本机装 Node 26、`npm install && npm run build`，`dist/` 已复制到 `frontend/` 并由 Nginx 上线（`f70e93c`）
- [x] 前端真实后端适配：登录 token、列表 `size`/`items`、收藏→`/pin`、AI 解读、密钥扫描 `POST /api/security/scan`（commit `9f2b1a6`，CDP 实测登录后列出 17 条库内片段、AI 面板显示文心一言返回）
- [x] 武轩宇：`docs/api-test.ps1` 25 项接口测试全 PASS（2026-12-23，容器环境）；性能测试与 Top-5 命中率评测待补
- [ ] 邓钧友：核对 `init.sql` 与 ER 图；录演示视频
- [x] 穆建灵：本机 Docker 全栈部署跑通（含 WSL2、镜像加速、两处竞态修复）
- [ ] 全员：第 16—17 周合并完整实训报告第三至五部分、录 5—8 分钟讲解视频、上传网盘（按第 13 周命名规范）
