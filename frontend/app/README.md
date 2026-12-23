# 代码片段智能管理平台（16.4 前端实现）

对应实训报告 16.4「前端关键实现」的可运行前端工程，内置浏览器 Mock 接口与示例数据，也支持切换到真实 Spring Boot 后端。

## 运行

```bash
npm install
npm run dev      # 开发预览，默认 3000 端口
npm run build    # 生产构建，输出 dist/
```

## 与 16.4 的对应关系

- **列表页搜索防抖**：`src/pages/SnippetListPage.tsx`，输入停顿 300ms 才触发查询，并实时显示「输入 N 次 → 关键词请求 M 次」；支持 hybrid / semantic / keyword 三种检索模式、语言与标签筛选、分栏与卡片视图切换。
- **详情页代码高亮与 AI 面板**：`src/pages/SnippetDetailPage.tsx`、`src/components/CodeBlock.tsx`、`src/components/AiPanel.tsx`。highlight.js 按需注册语言；AI 面板包含 24h 缓存、Markdown JSON 围栏容错解析（`utils/aiParse.ts`）、重试、优化建议与追问。
- **新建/编辑页密钥扫描**：`src/pages/SnippetEditorPage.tsx`、`src/components/SecretScanAlert.tsx`、`src/utils/secretScan.ts`。代码输入停顿 500ms 后执行本地正则预检 + 服务端 SecretScanner 复扫，命中后必须确认非真实密钥或先「一键替换为环境变量」才能保存；入库前再次服务端复扫。
- **组件拆分 / 状态管理 / 接口封装**：
  - 页面容器与业务组件解耦（CodeBlock、AiPanel、SecretScanAlert 可独立复用）；
  - Zustand 管理片段目录与列表状态（`useSnippetStore`），persist 中间件持久化 JWT 与接口配置（`useAuthStore`）；
  - Axios 实例（`api/client.ts`）统一 baseURL、Bearer Token、解包 `{code,msg,data}` 响应结构并处理 401。

## 数据与后端说明

- 默认开启本地 Mock 模式，增删改与收藏保存在当前浏览器 `localStorage`，不会跨设备同步；清除浏览器数据后恢复初始示例。
- 点击右上角「账号菜单 → 切换 Mock 与 Spring Boot 接口」或左下角接口状态，可切换为 `http://localhost:8080` 真实后端并测试 `/api/ping`。真实后端需允许跨域访问。
- 页面顶部「实现说明」弹窗内置组件树、状态分层与 REST 接口对照表，方便撰写报告正文。
