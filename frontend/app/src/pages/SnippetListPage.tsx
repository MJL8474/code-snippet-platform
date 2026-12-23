import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns2,
  Copy,
  Filter,
  LayoutGrid,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { copyText } from '@/utils/clipboard'
import { useSnippetStore } from '@/store/useSnippetStore'
import { useAuthStore } from '@/store/useAuthStore'
import type { Language, SearchMode, Snippet, SortMode } from '@/types/snippet'
import { CodeBlock } from '@/components/CodeBlock'

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'yaml', label: 'YAML' },
]

const LANG_COLORS: Record<string, string> = {
  python: '#78abdb',
  java: '#f5d985',
  typescript: '#5eead4',
  javascript: '#f7df1e',
  sql: '#fabfd1',
  bash: '#32b88c',
  yaml: '#f0404a',
}

const EXTENSION: Record<string, string> = {
  python: 'py', java: 'java', typescript: 'ts', javascript: 'js', sql: 'sql', bash: 'sh', yaml: 'yml',
}

export function SnippetListPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const initialParams = new URLSearchParams(location.search)
  const { list, catalog, total, page, loading, error, fetchList, toggleFavorite } = useSnippetStore()
  const useMock = useAuthStore((state) => state.useMock)

  const [keyword, setKeyword] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [language, setLanguage] = useState('all')
  const [tag, setTag] = useState(initialParams.get('tag') || 'all')
  const [favoriteOnly, setFavoriteOnly] = useState(initialParams.get('favorite') === '1')
  const [searchMode, setSearchMode] = useState<SearchMode>(initialParams.get('mode') === 'semantic' ? 'semantic' : 'hybrid')
  const [sort, setSort] = useState<SortMode>('updated')
  const [view, setView] = useState<'split' | 'grid'>('split')
  const [selectedId, setSelectedId] = useState<string>('')
  const [copiedId, setCopiedId] = useState('')
  const [inputCount, setInputCount] = useState(0)
  const [requestCount, setRequestCount] = useState(1)
  const [debouncing, setDebouncing] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pageSize = 6

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    setTag(params.get('tag') || 'all')
    setFavoriteOnly(params.get('favorite') === '1')
    if (params.get('mode') === 'semantic') setSearchMode('semantic')
  }, [location.search])

  useEffect(() => {
    void fetchList({
      keyword: appliedKeyword,
      language,
      tag,
      favoriteOnly,
      searchMode,
      sort,
      page,
      pageSize,
    })
  }, [appliedKeyword, language, tag, favoriteOnly, searchMode, sort, page, useMock, fetchList])

  useEffect(() => {
    if (list.length > 0 && !list.some((item) => item.id === selectedId)) {
      setSelectedId(list[0].id)
    }
  }, [list, selectedId])

  useEffect(() => {
    const focusHandler = () => inputRef.current?.focus()
    window.addEventListener('focus-snippet-search', focusHandler)
    return () => {
      window.removeEventListener('focus-snippet-search', focusHandler)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const handleKeywordChange = (value: string) => {
    setKeyword(value)
    setInputCount((count) => count + 1)
    setDebouncing(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setAppliedKeyword(value)
      setPageReset()
      setRequestCount((count) => count + 1)
      setDebouncing(false)
    }, 300)
  }

  const setPageReset = () => {
    if (page !== 1) useSnippetStore.setState({ page: 1 })
  }

  const allTags = useMemo(() => {
    const set = new Set<string>()
    catalog.forEach((item) => item.tags.forEach((t) => set.add(t)))
    return [...set]
  }, [catalog])

  const selected = list.find((item) => item.id === selectedId) || list[0]
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const resetFilters = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setKeyword('')
    setAppliedKeyword('')
    setLanguage('all')
    setTag('all')
    setFavoriteOnly(false)
    setSearchMode('hybrid')
    setSort('updated')
    setDebouncing(false)
    setRequestCount((count) => count + 1)
    if (page !== 1) useSnippetStore.setState({ page: 1 })
    navigate('/', { replace: true })
  }

  const copyCode = async (item: Snippet) => {
    setCopiedId(item.id)
    setTimeout(() => setCopiedId(''), 1600)
    try {
      await copyText(item.code)
      toast.success(`已复制「${item.title}」代码`)
    } catch {
      toast.error('浏览器限制了自动复制，请进入详情页手动复制')
    }
  }

  const formatDate = useCallback((iso: string) => {
    const date = new Date(iso)
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }, [])

  return (
    <div className="mx-auto max-w-[1440px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#f5f5f5] sm:text-[28px]">
              {favoriteOnly ? '我的收藏' : tag !== 'all' ? `标签：${tag}` : '代码片段库'}
            </h1>
            <span className="rounded border border-[#303030] bg-[#191919] px-2 py-0.5 font-mono text-xs text-[#a5a5a5]">{total}</span>
          </div>
          <p className="mt-2 text-sm text-[#999]">统一沉淀、检索与复用团队代码资产，支持自然语言混合检索与 AI 代码解读。</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-[#999]">
          <span><strong className="font-semibold text-[#eee]">{catalog.length}</strong> 片段</span>
          <span><strong className="font-semibold text-[#eee]">{LANGUAGES.length}</strong> 语言</span>
          <span><strong className="font-semibold text-[#5eead4]">{catalog.filter((s) => s.favorite).length}</strong> 收藏</span>
        </div>
      </div>

      {/* 搜索与筛选工具栏 */}
      <section className="mt-6 rounded-md border border-[#2a2a2a] bg-[#171717] p-3 sm:p-4" aria-label="片段搜索筛选">
        <div className="flex flex-col gap-3 xl:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#777]" />
            <input
              ref={inputRef}
              value={keyword}
              onChange={(e) => handleKeywordChange(e.target.value)}
              placeholder="搜索标题、标签或代码… 试试：把文本里的中文标点换成英文"
              aria-label="搜索代码片段"
              className="h-12 w-full rounded border border-[#353535] bg-[#101010] pl-10 pr-24 text-sm text-[#f0f0f0] placeholder:text-[#6f6f6f] focus:border-[#5eead4] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#5eead4]"
            />
            <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-2">
              {keyword && (
                <button
                  type="button"
                  onClick={() => handleKeywordChange('')}
                  aria-label="清空搜索词"
                  className="inline-flex h-8 w-8 items-center justify-center rounded text-[#999] hover:bg-[#222] hover:text-white"
                >
                  <X size={15} />
                </button>
              )}
              <kbd className="hidden rounded border border-[#2e2e2e] px-1.5 py-0.5 font-mono text-[10px] text-[#777] sm:inline">⌘K</kbd>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
            <label className="flex items-center gap-1.5 rounded border border-[#303030] bg-[#101010] px-2.5">
              <Sparkles size={14} className="shrink-0 text-[#5eead4]" />
              <select
                value={searchMode}
                onChange={(e) => { setSearchMode(e.target.value as SearchMode); setPageReset() }}
                aria-label="检索模式"
                className="h-11 w-full bg-transparent text-xs text-[#ddd] focus:outline-none sm:w-auto"
              >
                <option value="hybrid" className="bg-[#171717]">hybrid 混合</option>
                <option value="semantic" className="bg-[#171717]">semantic 语义</option>
                <option value="keyword" className="bg-[#171717]">keyword 关键词</option>
              </select>
            </label>
            <select
              value={language}
              onChange={(e) => { setLanguage(e.target.value); setPageReset() }}
              aria-label="编程语言筛选"
              className="h-11 min-w-0 rounded border border-[#303030] bg-[#101010] px-3 text-xs text-[#ddd] focus:border-[#5eead4] focus:outline-none"
            >
              <option value="all">全部语言</option>
              {LANGUAGES.map((lang) => <option key={lang.value} value={lang.value}>{lang.label}</option>)}
            </select>
            <select
              value={tag}
              onChange={(e) => { setTag(e.target.value); setPageReset(); navigate(e.target.value === 'all' ? '/' : `/?tag=${encodeURIComponent(e.target.value)}`, { replace: true }) }}
              aria-label="标签筛选"
              className="h-11 min-w-0 rounded border border-[#303030] bg-[#101010] px-3 text-xs text-[#ddd] focus:border-[#5eead4] focus:outline-none"
            >
              <option value="all">全部标签</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select
              value={sort}
              onChange={(e) => { setSort(e.target.value as SortMode); setPageReset() }}
              aria-label="排序方式"
              className="h-11 min-w-0 rounded border border-[#303030] bg-[#101010] px-3 text-xs text-[#ddd] focus:border-[#5eead4] focus:outline-none"
            >
              <option value="updated">最近更新</option>
              <option value="created">最近创建</option>
              <option value="title">标题排序</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#242424] pt-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-[#888]">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${debouncing ? 'bg-[#f5d985]' : 'bg-[#32b88c]'}`} />
              防抖 300ms · {debouncing ? '等待输入停止…' : '已同步查询'}
            </span>
            <span className="rounded bg-[#202020] px-2 py-1 text-[#c8c8c8]" title="连续输入时只有停顿 300ms 后才触发接口请求">
              输入 {inputCount} 次 → 关键词请求 {requestCount} 次
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(language !== 'all' || tag !== 'all' || favoriteOnly || keyword || sort !== 'updated') && (
              <button type="button" onClick={resetFilters} className="inline-flex min-h-9 items-center gap-1.5 px-2 text-xs text-[#aaa] hover:text-[#5eead4]">
                <RotateCcw size={12} />重置筛选
              </button>
            )}
            <button
              type="button"
              onClick={() => setFavoriteOnly((v) => !v)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded border px-2.5 text-xs transition-colors ${favoriteOnly ? 'border-[#f5d985]/50 bg-[#f5d985]/10 text-[#f5d985]' : 'border-[#2d2d2d] text-[#aaa] hover:text-white'}`}
            >
              <Star size={13} fill={favoriteOnly ? 'currentColor' : 'none'} />只看收藏
            </button>
            <div className="flex rounded border border-[#2d2d2d] bg-[#101010] p-0.5">
              <button
                type="button"
                onClick={() => setView('split')}
                aria-label="分栏视图"
                aria-pressed={view === 'split'}
                className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-xs ${view === 'split' ? 'bg-[#272727] text-[#5eead4]' : 'text-[#888] hover:text-white'}`}
              >
                <Columns2 size={14} /><span className="hidden sm:inline">分栏</span>
              </button>
              <button
                type="button"
                onClick={() => setView('grid')}
                aria-label="网格视图"
                aria-pressed={view === 'grid'}
                className={`inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-xs ${view === 'grid' ? 'bg-[#272727] text-[#5eead4]' : 'text-[#888] hover:text-white'}`}
              >
                <LayoutGrid size={14} /><span className="hidden sm:inline">卡片</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 结果列表 */}
      {loading ? (
        <div className="mt-5 grid gap-4 lg:grid-cols-2" aria-label="加载中">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-md border border-[#262626] bg-[#161616] p-5">
              <div className="h-4 w-1/2 animate-pulse rounded bg-[#252525]" />
              <div className="mt-3 h-3 w-4/5 animate-pulse rounded bg-[#212121]" />
              <div className="mt-5 h-28 animate-pulse rounded bg-[#1d1d1d]" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="mt-6 rounded-md border border-[#f0404a]/40 bg-[#211416] p-8 text-center">
          <p className="text-sm text-[#ffb4b8]">接口请求失败：{error}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button type="button" onClick={() => void fetchList({ keyword: appliedKeyword, language, tag, favoriteOnly, searchMode, sort, page, pageSize })} className="min-h-11 rounded border border-[#f0404a]/50 px-4 text-xs text-[#ffd7d9]">重新请求</button>
            <button type="button" onClick={() => { useAuthStore.getState().setSettings({ useMock: true }); resetFilters() }} className="min-h-11 rounded bg-[#5eead4] px-4 text-xs font-semibold text-[#0d1513]">切换回本地 Mock 模式</button>
          </div>
        </div>
      ) : list.length === 0 ? (
        <div className="mt-6 rounded-md border border-dashed border-[#343434] bg-[#151515] px-6 py-16 text-center">
          <Filter size={28} className="mx-auto text-[#5eead4]" />
          <h2 className="mt-3 text-base font-medium text-white">没有找到匹配的代码片段</h2>
          <p className="mt-2 text-sm text-[#888]">尝试缩短关键词、切换为混合检索，或清空语言与标签筛选。</p>
          <div className="mt-5 flex justify-center gap-3">
            <button type="button" onClick={resetFilters} className="min-h-11 rounded border border-[#3a3a3a] px-4 text-sm text-[#ddd] hover:border-[#5eead4]">清空筛选</button>
            <Link to="/snippets/new" className="inline-flex min-h-11 items-center gap-1.5 rounded bg-[#5eead4] px-4 text-sm font-semibold text-[#0d1513]"><Plus size={15} />新建片段</Link>
          </div>
        </div>
      ) : view === 'split' ? (
        <div className="mt-5 overflow-hidden rounded-md border border-[#2a2a2a] bg-[#161616]">
          <div className="grid lg:grid-cols-2">
            {/* 左侧索引列表 */}
            <div className="border-b border-[#2a2a2a] lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between border-b border-[#242424] px-4 py-2.5 font-mono text-[11px] text-[#888]">
                <span>INDEX · 片段索引</span>
                <span>本页 {list.length} / 共 {total}</span>
              </div>
              <div className="divide-y divide-[#242424]">
                {list.map((item) => {
                  const isSelected = selected?.id === item.id
                  return (
                    <article
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`cursor-pointer px-4 py-4 transition-colors sm:px-5 ${isSelected ? 'bg-[#1b2321]' : 'hover:bg-[#1b1b1b]'}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); navigate(`/snippets/${item.id}`) }}
                          className="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
                        >
                          <h2 className={`truncate text-[15px] font-semibold ${isSelected ? 'text-[#5eead4]' : 'text-[#ededed] hover:text-[#5eead4]'}`}>{item.title}</h2>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); void toggleFavorite(item.id) }}
                            aria-label={item.favorite ? '取消收藏' : '收藏片段'}
                            className={`inline-flex h-11 w-11 items-center justify-center rounded transition-colors hover:bg-white/5 sm:h-9 sm:w-9 ${item.favorite ? 'text-[#f5d985]' : 'text-[#666] hover:text-[#aaa]'}`}
                          >
                            <Star size={14} fill={item.favorite ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); navigate(`/snippets/${item.id}`) }}
                            aria-label={`查看${item.title}详情`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded text-[#888] transition-colors hover:bg-white/5 hover:text-[#5eead4] sm:h-9 sm:w-9"
                          >
                            <ArrowUpRight size={16} />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[#a3a3a3]">{item.description}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                        <span className="rounded border border-[#303030] bg-[#131313] px-2 py-0.5" style={{ color: LANG_COLORS[item.language] }}>{item.language}</span>
                        {item.tags.slice(0, 3).map((t) => <span key={t} className="text-[#888]">#{t}</span>)}
                        <span className="ml-auto inline-flex items-center gap-1 text-[#777]"><Clock size={10} />{formatDate(item.updatedAt)}</span>
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>

            {/* 右侧固定代码预览 */}
            {selected && (
              <div className="min-w-0 bg-[#141414]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] px-4 py-2.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-[#ccc]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: LANG_COLORS[selected.language] }} />
                    <span className="truncate">{selected.title}.{EXTENSION[selected.language] || 'txt'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyCode(selected)}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded border border-[#303030] px-2.5 text-xs text-[#bbb] transition-colors hover:border-[#5eead4]/50 hover:text-[#5eead4]"
                    >
                      {copiedId === selected.id ? <Check size={13} className="text-[#5eead4]" /> : <Copy size={13} />}
                      {copiedId === selected.id ? '已复制' : '复制'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/snippets/${selected.id}`)}
                      className="inline-flex min-h-9 items-center gap-1 rounded border border-[#5eead4]/40 bg-[#5eead4]/10 px-3 text-xs font-medium text-[#5eead4] transition-colors hover:bg-[#5eead4]/20"
                    >
                      完整详情与 AI 面板<ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
                <div className="max-h-[380px] border-b border-[#262626] bg-[#121212]">
                  <CodeBlock code={selected.code} language={selected.language} />
                </div>
                <div className="px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap gap-1.5">
                    {selected.tags.map((t) => <span key={t} className="rounded border border-[#2e2e2e] px-2 py-1 text-[11px] text-[#aaa]">#{t}</span>)}
                  </div>
                  {selected.aiSummary && (
                    <div className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#b7c9c3]">
                      <Sparkles size={14} className="mt-0.5 shrink-0 text-[#5eead4]" />
                      <p><span className="text-[#5eead4]">AI 摘要：</span>{selected.aiSummary}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((item) => (
            <article key={item.id} className="group flex flex-col overflow-hidden rounded-md border border-[#2a2a2a] bg-[#171717] transition-colors hover:border-[#444]">
              <div className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/snippets/${item.id}`} className="min-w-0 text-base font-semibold text-[#f0f0f0] hover:text-[#5eead4] hover:underline hover:underline-offset-4">{item.title}</Link>
                  <button type="button" onClick={() => void toggleFavorite(item.id)} aria-label="切换收藏" className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded hover:bg-white/5 ${item.favorite ? 'text-[#f5d985]' : 'text-[#666]'}`}>
                    <Star size={15} fill={item.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#a3a3a3]">{item.description}</p>
              </div>
              <Link to={`/snippets/${item.id}`} className="block max-h-48 overflow-hidden border-y border-[#262626] bg-[#121212]">
                <CodeBlock code={item.code.split('\n').slice(0, 7).join('\n')} language={item.language} />
              </Link>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 p-3.5">
                <div className="flex flex-wrap gap-1.5">
                  <span className="font-mono text-[11px]" style={{ color: LANG_COLORS[item.language] }}>{item.language}</span>
                  {item.tags.slice(0, 2).map((t) => <span key={t} className="text-[11px] text-[#888]">#{t}</span>)}
                </div>
                <button type="button" onClick={() => navigate(`/snippets/${item.id}`)} className="text-xs text-[#5eead4] hover:underline">详情 →</button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#888]">
        <span className="font-mono">Page {page} / {totalPages} · 每页 {pageSize} 条</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => useSnippetStore.setState({ page: Math.max(1, page - 1) })}
            className="inline-flex h-10 items-center gap-1 rounded border border-[#2d2d2d] px-3 text-[#ccc] transition-colors hover:border-[#5eead4] disabled:opacity-35"
          >
            <ChevronLeft size={14} />上一页
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => useSnippetStore.setState({ page: num })}
              className={`h-10 w-10 rounded border font-mono text-xs ${num === page ? 'border-[#5eead4] bg-[#5eead4]/10 text-[#5eead4]' : 'border-[#2d2d2d] text-[#bbb] hover:border-[#555]'}`}
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => useSnippetStore.setState({ page: Math.min(totalPages, page + 1) })}
            className="inline-flex h-10 items-center gap-1 rounded border border-[#2d2d2d] px-3 text-[#ccc] transition-colors hover:border-[#5eead4] disabled:opacity-35"
          >
            下一页<ChevronRight size={14} />
          </button>
        </div>
        {loading && <Loader2 size={14} className="animate-spin text-[#5eead4]" />}
      </div>
    </div>
  )
}
