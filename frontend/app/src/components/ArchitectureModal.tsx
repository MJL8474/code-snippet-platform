import { useState } from 'react'
import { Boxes, Database, Cable, CheckCircle2 } from 'lucide-react'
import { Modal } from './Modal'

interface Props {
  open: boolean
  onClose: () => void
}

const tabs = [
  { id: 'components', label: '组件拆分', icon: Boxes },
  { id: 'state', label: '状态管理', icon: Database },
  { id: 'api', label: '接口封装', icon: Cable },
] as const

export function ArchitectureModal({ open, onClose }: Props) {
  const [tab, setTab] = useState<(typeof tabs)[number]['id']>('components')

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="16.4 前端关键实现 · 架构说明"
      subtitle="组件拆分、状态管理与接口封装方式，可直接作为报告正文与截图对照说明"
    >
      <div className="flex flex-wrap gap-2 border-b border-[#262626] pb-4">
        {tabs.map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-11 items-center gap-2 rounded border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${
                active
                  ? 'border-[#5eead4] bg-[#5eead4]/10 text-[#5eead4]'
                  : 'border-[#2c2c2c] bg-[#1b1b1b] text-[#bbb] hover:border-[#444] hover:text-white'
              }`}
            >
              <Icon size={15} />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'components' && (
        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-white">页面容器与展示组件解耦</h3>
            <p className="mt-2 text-sm leading-7 text-[#bbb]">
              页面组件（pages）只负责路由参数、页面状态编排和接口调用时机；高亮代码块、AI 面板、密钥告警等封装为独立可复用组件，通过 props 接收数据、通过回调向外抛出事件。
            </p>
            <ul className="mt-4 space-y-2 text-sm text-[#ccc]">
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#5eead4]" />SnippetListPage：300ms 防抖搜索、筛选、分页、列表/分栏切换</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#5eead4]" />CodeBlock + highlight.js：按需注册 7 种语言，行级高亮避免跨行标签断裂</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#5eead4]" />AiPanel：负责 24h 缓存、JSON 容错解析、重试与追问状态</li>
              <li className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[#5eead4]" />SecretScanAlert：500ms 防抖预检 + 服务端复扫 + 一键环境变量替换</li>
            </ul>
          </div>
          <pre className="overflow-x-auto rounded border border-[#2a2a2a] bg-[#101010] p-4 font-mono text-xs leading-6 text-[#b8e6dc]">
{`src/
├─ pages/
│  ├─ SnippetListPage.tsx      列表页
│  ├─ SnippetDetailPage.tsx    详情页
│  └─ SnippetEditorPage.tsx    新建 / 编辑页
├─ components/
│  ├─ CodeBlock.tsx            代码高亮与行号
│  ├─ AiPanel.tsx              AI 解读 / 缓存 / 追问
│  └─ SecretScanAlert.tsx      密钥扫描告警
├─ store/
│  ├─ useSnippetStore.ts       片段与列表状态
│  └─ useAuthStore.ts          登录态与接口配置
└─ api/
   ├─ client.ts                Axios 拦截器
   └─ snippetApi.ts            REST 接口与 Mock 实现`}
          </pre>
        </div>
      )}

      {tab === 'state' && (
        <div className="mt-5 space-y-4 text-sm leading-7 text-[#c6c6c6]">
          <h3 className="text-sm font-semibold text-white">Zustand 分层管理：服务端状态与本地持久化状态分离</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded border border-[#2a2a2a] bg-[#191919] p-4">
              <p className="font-mono text-xs text-[#5eead4]">useSnippetStore</p>
              <p className="mt-2">维护列表数据 list、全量目录 catalog、total、loading、error 与 lastQuery。所有页面共享收藏状态，详情页修改后列表立即同步，避免重复请求。</p>
            </div>
            <div className="rounded border border-[#2a2a2a] bg-[#191919] p-4">
              <p className="font-mono text-xs text-[#5eead4]">useAuthStore (persist)</p>
              <p className="mt-2">通过 persist 中间件将 JWT、用户名、后端地址与 Mock 开关持久化到 localStorage；401 响应统一清理登录态并唤起登录框。</p>
            </div>
          </div>
          <p>
            表单草稿、弹窗开关、编辑器换行等仅当前页面使用的状态保留在组件内部 useState；AI 解读结果按片段 ID 写入 localStorage，TTL 24 小时，命中缓存时不重复请求模型。
          </p>
        </div>
      )}

      {tab === 'api' && (
        <div className="mt-5 space-y-5">
          <p className="text-sm leading-7 text-[#c6c6c6]">
            基于 Axios 创建统一实例：请求拦截器自动拼接 baseURL 并携带 Bearer Token；响应拦截器解包后端统一的 <code className="font-mono text-[#5eead4]">{'{ code, msg, data }'}</code> 结构，遇到 401 清理登录态，其余错误转换为统一中文 Error 供页面提示。
          </p>
          <div className="overflow-x-auto rounded border border-[#2a2a2a]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1e1e1e] font-mono text-[#999]">
                <tr><th className="px-3 py-3">方法</th><th className="px-3 py-3">接口路径</th><th className="px-3 py-3">业务用途</th></tr>
              </thead>
              <tbody className="divide-y divide-[#262626] font-mono text-[#ccc]">
                <tr><td className="px-3 py-2.5 text-[#5eead4]">GET</td><td className="px-3 py-2.5">/api/snippets</td><td className="px-3 py-2.5">分页、关键词/语义、语言与标签筛选</td></tr>
                <tr><td className="px-3 py-2.5 text-[#5eead4]">GET</td><td className="px-3 py-2.5">/api/snippets/{'{id}'}</td><td className="px-3 py-2.5">详情查询</td></tr>
                <tr><td className="px-3 py-2.5 text-[#5eead4]">POST / PUT</td><td className="px-3 py-2.5">/api/snippets[/{'{id}'}]</td><td className="px-3 py-2.5">新建与更新片段</td></tr>
                <tr><td className="px-3 py-2.5 text-[#5eead4]">POST</td><td className="px-3 py-2.5">/api/ai/explain</td><td className="px-3 py-2.5">AI 代码解读（24h 缓存 + 容错解析）</td></tr>
                <tr><td className="px-3 py-2.5 text-[#5eead4]">POST</td><td className="px-3 py-2.5">/api/security/scan</td><td className="px-3 py-2.5">服务端 SecretScanner 复扫</td></tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs leading-6 text-[#999]">
            当前默认启用浏览器内 Mock 适配器（数据保存在 localStorage），可在右上角「接口设置」切换为真实 Spring Boot 地址（默认 http://localhost:8080）并测试 /api/ping 连通性。
          </p>
        </div>
      )}
    </Modal>
  )
}
