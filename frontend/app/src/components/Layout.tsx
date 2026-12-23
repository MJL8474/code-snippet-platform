import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import {
  Braces,
  ChevronRight,
  Code2,
  Command,
  Layers,
  Menu,
  Plus,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Terminal,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useSnippetStore } from '@/store/useSnippetStore'
import { useAuthStore } from '@/store/useAuthStore'
import { snippetApi } from '@/api/snippetApi'
import { ArchitectureModal } from './ArchitectureModal'
import { ApiSettingsModal } from './ApiSettingsModal'
import { Modal } from './Modal'

export function Layout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { catalog, refreshCatalog, resetDemo } = useSnippetStore()
  const { useMock, username, token, login } = useAuthStore()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [archOpen, setArchOpen] = useState(false)
  const [apiOpen, setApiOpen] = useState(false)
  const [loginOpen, setLoginOpen] = useState(!token)
  const [loginDismissed, setLoginDismissed] = useState(false)
  const [loginName, setLoginName] = useState('admin')
  const [loginPwd, setLoginPwd] = useState('admin123')

  useEffect(() => {
    // 真实后端模式下还没登录（没有 token）时不发请求，避免先弹 401 再提示登录
    if (!useMock && !token) return
    void refreshCatalog()
  }, [refreshCatalog, useMock, token])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (location.pathname !== '/') {
          navigate('/')
          setTimeout(() => window.dispatchEvent(new Event('focus-snippet-search')), 120)
        } else {
          window.dispatchEvent(new Event('focus-snippet-search'))
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [location.pathname, navigate])

  const tags = useMemo(() => {
    const map = new Map<string, number>()
    catalog.forEach((item) => item.tags.forEach((tag) => map.set(tag, (map.get(tag) || 0) + 1)))
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7)
  }, [catalog])

  const pageLabel = location.pathname === '/'
    ? '代码片段库'
    : location.pathname.includes('/edit')
      ? '编辑片段'
      : location.pathname.endsWith('/new')
        ? '新建片段'
        : '片段详情'

  const tagColors = ['#32b88c', '#78abdb', '#f5d985', '#fabfd1', '#3d4fc7', '#f0404a', '#5eead4']
  const params = new URLSearchParams(location.search)
  const activeTag = params.get('tag') || ''
  const favoriteActive = params.get('favorite') === '1'
  const semanticActive = params.get('mode') === 'semantic'

  const sidebar = (
    <div className="flex h-full flex-col bg-[#131313]">
      <div className="flex h-16 items-center justify-between border-b border-[#242424] px-5">
        <Link to="/" className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]">
          <Code2 size={22} className="text-[#5eead4]" />
          <span className="font-mono text-[17px] font-semibold tracking-tight text-[#f0f0f0]">Snippet<span className="text-[#5eead4]">Vault</span></span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="关闭导航菜单"
          className="inline-flex h-10 w-10 items-center justify-center rounded text-[#aaa] hover:bg-[#222] lg:hidden"
        >
          <X size={19} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="主导航">
        <p className="mb-2 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[#777]">Workspace</p>
        <div className="space-y-1">
          <Link
            to="/"
            className={`flex min-h-11 items-center justify-between rounded px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${location.pathname === '/' && !activeTag && !favoriteActive ? 'bg-[#202624] text-[#5eead4]' : 'text-[#bbb] hover:bg-[#1d1d1d] hover:text-white'}`}
          >
            <span className="flex items-center gap-2.5"><Braces size={16} />全部片段</span>
            <span className="font-mono text-xs text-[#888]">{catalog.length}</span>
          </Link>
          <Link
            to="/?favorite=1"
            className={`flex min-h-11 items-center justify-between rounded px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${favoriteActive ? 'bg-[#202624] text-[#5eead4]' : 'text-[#bbb] hover:bg-[#1d1d1d] hover:text-white'}`}
          >
            <span className="flex items-center gap-2.5"><Star size={16} />我的收藏</span>
            <span className="font-mono text-xs text-[#888]">{catalog.filter((s) => s.favorite).length}</span>
          </Link>
          <Link
            to="/?mode=semantic"
            className={`flex min-h-11 items-center justify-between rounded px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${semanticActive ? 'bg-[#202624] text-[#5eead4]' : 'text-[#bbb] hover:bg-[#1d1d1d] hover:text-white'}`}
          >
            <span className="flex items-center gap-2.5"><Sparkles size={16} />AI 语义检索</span>
            <span className="font-mono text-[10px] text-[#5eead4]">LLM</span>
          </Link>
        </div>

        <div className="mb-2 mt-8 flex items-center justify-between px-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#777]">Tags · 标签索引</p>
          <Layers size={12} className="text-[#666]" />
        </div>
        <div className="space-y-0.5">
          {tags.map(([tag, count], index) => (
            <Link
              key={tag}
              to={`/?tag=${encodeURIComponent(tag)}`}
              className={`flex min-h-10 items-center justify-between rounded px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${activeTag === tag ? 'bg-[#202624] text-[#5eead4]' : 'text-[#a8a8a8] hover:bg-[#1d1d1d] hover:text-white'}`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tagColors[index % tagColors.length] }} />
                <span className="truncate">{tag}</span>
              </span>
              <span className="font-mono text-[11px] text-[#777]">{count}</span>
            </Link>
          ))}
        </div>
      </nav>

      <div className="border-t border-[#242424] p-3">
        <button
          type="button"
          onClick={() => setApiOpen(true)}
          className="flex w-full items-center justify-between rounded border border-[#292929] bg-[#181818] px-3 py-2.5 text-left text-xs transition-colors hover:border-[#444] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
        >
          <span className="flex items-center gap-2 text-[#ccc]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#32b88c]" />
            {useMock ? 'Mock API 已连接' : 'Spring Boot 接口模式'}
          </span>
          <Settings2 size={13} className="text-[#888]" />
        </button>
        <div className="mt-3 flex items-center justify-between px-2 pb-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#ddd]">{username || '未登录'}</p>
            <p className="font-mono text-[10px] text-[#777]">ROLE_ADMIN · JWT</p>
          </div>
          <Terminal size={16} className="text-[#5eead4]" />
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-100dvh bg-[#111] text-[#e6e6e6]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-[#252525] lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative h-full w-72 max-w-[85vw] border-r border-[#2c2c2c]">{sidebar}</aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-[#242424] bg-[#111]/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-xs sm:text-sm">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="打开导航菜单"
              className="mr-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[#2b2b2b] text-[#ccc] lg:hidden"
            >
              <Menu size={19} />
            </button>
            <span className="hidden text-[#777] sm:inline">代码片段智能管理平台</span>
            <ChevronRight size={14} className="hidden text-[#555] sm:inline" />
            <span className="truncate font-medium text-[#eee]">{pageLabel}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (location.pathname !== '/') navigate('/')
                setTimeout(() => window.dispatchEvent(new Event('focus-snippet-search')), 60)
              }}
              title="聚焦搜索框 (Ctrl/⌘ + K)"
              className="hidden h-9 items-center gap-2 rounded border border-[#2a2a2a] bg-[#171717] px-2.5 font-mono text-xs text-[#888] transition-colors hover:border-[#444] hover:text-[#ccc] xl:flex"
            >
              <Command size={12} />K 快速检索
            </button>
            <button
              type="button"
              onClick={() => setArchOpen(true)}
              className="hidden min-h-10 items-center gap-1.5 rounded border border-[#2e2e2e] px-3 text-xs text-[#ccc] transition-colors hover:border-[#5eead4]/50 hover:text-[#5eead4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] sm:inline-flex"
            >
              <SlidersHorizontal size={14} />
              实现说明
            </button>
            <button
              type="button"
              onClick={() => navigate('/snippets/new')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded bg-[#5eead4] px-3 text-xs font-semibold text-[#0d1513] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111] sm:min-h-10 sm:px-4 sm:text-sm"
            >
              <Plus size={16} />
              <span className="hidden xs:inline sm:inline">新建片段</span>
            </button>
            <div className="relative">
              <button
                type="button"
                aria-label="打开账号菜单"
                onClick={() => { setLoginDismissed(false); setLoginOpen(true) }}
                className="ml-1 flex h-10 w-10 items-center justify-center rounded border border-[#303030] font-mono text-xs font-semibold text-[#5eead4] transition-colors hover:border-[#5eead4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
              >
                {(username || 'A').slice(0, 2).toUpperCase()}
              </button>
            </div>
          </div>
        </header>

        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-7">{children}</main>
      </div>

      <ArchitectureModal open={archOpen} onClose={() => setArchOpen(false)} />
      <ApiSettingsModal open={apiOpen} onClose={() => setApiOpen(false)} />

      <Modal
        open={loginOpen && !!token}
        onClose={() => setLoginOpen(false)}
        title="账号与演示数据"
        subtitle={`当前登录：${username}（JWT 已保存在本地）`}
      >
        <div className="space-y-4 text-sm text-[#ccc]">
          <p className="leading-6 text-[#aaa]">需要查看 16.4 对应的代码结构说明，或清空浏览器内修改、恢复初始示例数据？</p>
          <div className="grid gap-2">
            <button type="button" onClick={() => { setLoginOpen(false); setArchOpen(true) }} className="flex min-h-11 items-center gap-2 rounded border border-[#2e2e2e] px-4 text-left hover:border-[#5eead4]/50 hover:text-[#5eead4]">
              <SlidersHorizontal size={15} />查看 16.4 组件 / 状态 / 接口说明
            </button>
            <button type="button" onClick={() => { setLoginOpen(false); setApiOpen(true) }} className="flex min-h-11 items-center gap-2 rounded border border-[#2e2e2e] px-4 text-left hover:border-[#5eead4]/50 hover:text-[#5eead4]">
              <Settings2 size={15} />切换 Mock 与 Spring Boot 接口
            </button>
            <button
              type="button"
              onClick={async () => {
                await resetDemo()
                setLoginOpen(false)
                navigate('/')
                toast.success('已恢复初始演示数据')
              }}
              className="flex min-h-11 items-center gap-2 rounded border border-[#2e2e2e] px-4 text-left hover:border-[#5eead4]/50 hover:text-[#5eead4]"
            >
              <RotateCcw size={15} />重置演示数据
            </button>
          </div>
          <div className="border-t border-[#262626] pt-3">
            <button type="button" onClick={() => { useAuthStore.getState().logout(); setLoginDismissed(false); setLoginOpen(true) }} className="text-xs text-[#f0404a] hover:underline">退出当前账号</button>
          </div>
        </div>
      </Modal>

      <Modal open={!token && !loginDismissed} onClose={() => setLoginDismissed(true)} title="登录代码片段管理平台" subtitle={useMock ? 'Mock 演示环境：默认账号 admin，输入任意密码即可进入（也可点关闭按钮先浏览页面）' : '真实后端：默认账号 admin / admin123，登录会调用 /api/auth/login 获取 JWT'}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!loginName.trim() || !loginPwd.trim()) {
              toast.error('请输入用户名和密码')
              return
            }
            try {
              const res = await snippetApi.login(loginName.trim(), loginPwd)
              login(res.username, res.token, res.userId)
              setLoginDismissed(false)
              setLoginOpen(false)
              toast.success(useMock ? '登录成功（Mock 模式）' : '登录成功，JWT 已写入请求拦截器')
              // 真实后端：登录后整页刷新，让列表/详情等页面重新带着新 token 拉数据
              if (!useMock) setTimeout(() => window.location.reload(), 350)
            } catch (err) {
              toast.error(err instanceof Error ? err.message : '登录失败，请检查用户名和密码')
            }
          }}
        >
          <label className="block text-xs text-[#bbb]">用户名<input value={loginName} onChange={(e) => setLoginName(e.target.value)} className="mt-2 h-11 w-full rounded border border-[#333] bg-[#101010] px-3 text-sm text-white focus:border-[#5eead4] focus:outline-none" /></label>
          <label className="block text-xs text-[#bbb]">密码<input type="password" value={loginPwd} onChange={(e) => setLoginPwd(e.target.value)} className="mt-2 h-11 w-full rounded border border-[#333] bg-[#101010] px-3 text-sm text-white focus:border-[#5eead4] focus:outline-none" /></label>
          <button type="submit" className="min-h-11 w-full rounded bg-[#5eead4] text-sm font-semibold text-[#0d1513]">登录并进入</button>
        </form>
      </Modal>
    </div>
  )
}
