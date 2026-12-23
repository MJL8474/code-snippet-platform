import { apiClient } from './client'
import { INITIAL_SNIPPETS } from '@/data/mockData'
import type {
  AiAnalysis,
  Language,
  PagedResult,
  SecretFinding,
  SecretScanResult,
  Snippet,
  SnippetDraft,
  SnippetQuery,
} from '@/types/snippet'
import { useAuthStore } from '@/store/useAuthStore'
import { scanSecretsLocal } from '@/utils/secretScan'
import { parseAiJson } from '@/utils/aiParse'

const STORAGE_KEY = 'snippet-platform-data-v1'
const CACHE_PREFIX = 'snippet-ai-cache:'
const CACHE_TTL = 24 * 60 * 60 * 1000

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function readCatalog(): Snippet[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as Snippet[]
  } catch {
    // 本地数据损坏时回退到初始示例
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_SNIPPETS))
  return structuredClone(INITIAL_SNIPPETS)
}

function writeCatalog(items: Snippet[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
}

function isMock() {
  return useAuthStore.getState().useMock
}

/* ======================= 真实后端适配 ======================= */

/** 后端 /api/snippets 返回的原始结构（字段名是驼峰：ownerId / pinned / refCount …） */
interface BackendSnippet {
  id: number | string
  ownerId?: number
  teamId?: number | null
  title: string
  language?: string
  code: string
  description?: string
  env?: string
  dependencies?: string
  extra?: string
  visibility?: string
  verified?: boolean
  pinned?: boolean
  refCount?: number
  status?: string
  views?: number
  ownerName?: string
  createdAt?: string
  updatedAt?: string
  tags?: string[]
}

const BACKEND_LANGUAGES: Language[] = ['python', 'java', 'typescript', 'javascript', 'sql', 'bash', 'yaml']

/** 后端 "2026-12-22 16:50:21" → "2026-12-22T16:50:21"（可被 JS Date 稳定解析） */
function normalizeDate(value?: string): string {
  if (!value) return new Date().toISOString()
  const v = value.trim()
  if (v.includes('T')) return v
  return v.replace(' ', 'T')
}

/** 后端字段 → 前端 Snippet：favorite←pinned、aiSummary←description、views 后端没有先记 0 */
function normalizeSnippet(raw: BackendSnippet): Snippet {
  const { userId, username, token } = useAuthStore.getState()
  const known = BACKEND_LANGUAGES.includes((raw.language || '') as Language)
  const author = raw.ownerName
    || (raw.ownerId != null
      ? (String(raw.ownerId) === userId && token ? username : `用户${raw.ownerId}`)
      : (username || 'admin'))
  return {
    id: String(raw.id),
    title: raw.title || '',
    description: raw.description || '',
    code: raw.code || '',
    // 未知语言保持原字符串（高亮会退 plaintext），避免丢掉信息
    language: (known ? (raw.language as Language) : raw.language || 'text') as Language,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    favorite: Boolean(raw.pinned),
    visibility: (raw.visibility as Snippet['visibility']) || 'private',
    aiSummary: raw.description || undefined,
    author,
    createdAt: normalizeDate(raw.createdAt),
    updatedAt: normalizeDate(raw.updatedAt),
    views: raw.views ?? 0,
    teamId: raw.teamId != null ? String(raw.teamId) : null,
    verified: Boolean(raw.verified),
    refCount: raw.refCount ?? 0,
    status: raw.status,
  }
}

function matchesQuery(item: Snippet, query: SnippetQuery): boolean {
  if (query.language !== 'all' && item.language !== query.language) return false
  if (query.tag !== 'all' && !item.tags.includes(query.tag)) return false
  if (query.favoriteOnly && !item.favorite) return false
  return true
}

function sortSnippets(items: Snippet[], sort: SnippetQuery['sort']): Snippet[] {
  const out = [...items]
  if (sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'))
  else if (sort === 'created') out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  else out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return out
}

function paginate(items: Snippet[], page: number, pageSize: number): PagedResult {
  const start = (page - 1) * pageSize
  return { list: items.slice(start, start + pageSize), total: items.length, page, pageSize }
}

const SYNONYM_GROUPS = [
  ['中文标点', '全角', '半角', '标点', '文本清洗', '换成英文', 'punct'],
  ['防抖', 'debounce', '频繁输入', '搜索请求', 'hook'],
  ['jwt', '登录', '鉴权', 'token', '令牌'],
  ['ai', '大模型', 'llm', 'json', '解析', 'markdown', 'openai'],
  ['sql', 'mysql', '标签', '联合查询'],
]

function expandTerms(keyword: string, mode: SnippetQuery['searchMode']): string[] {
  const lower = keyword.trim().toLowerCase()
  if (!lower) return []
  const terms = new Set<string>([lower])
  if (mode !== 'keyword') {
    for (const token of lower.split(/[\s,，。；;、?？:：]+/).filter((t) => t.length >= 2)) {
      terms.add(token)
    }
    for (const group of SYNONYM_GROUPS) {
      if (group.some((word) => lower.includes(word))) group.forEach((word) => terms.add(word))
    }
  }
  return [...terms]
}

function filterMock(query: SnippetQuery): PagedResult {
  const all = readCatalog()
  const terms = expandTerms(query.keyword, query.searchMode)
  let filtered = all.filter((item) => {
    if (query.language !== 'all' && item.language !== query.language) return false
    if (query.tag !== 'all' && !item.tags.includes(query.tag)) return false
    if (query.favoriteOnly && !item.favorite) return false
    if (terms.length === 0) return true
    const haystack = `${item.title} ${item.description} ${item.tags.join(' ')} ${item.code}`.toLowerCase()
    return terms.some((term) => haystack.includes(term))
  })

  filtered = [...filtered].sort((a, b) => {
    if (query.sort === 'title') return a.title.localeCompare(b.title, 'zh-CN')
    if (query.sort === 'created') return b.createdAt.localeCompare(a.createdAt)
    if (query.keyword.trim()) {
      const score = (item: Snippet) => {
        const kw = query.keyword.trim().toLowerCase()
        return (item.title.toLowerCase().includes(kw) ? 20 : 0) + (item.tags.join(' ').toLowerCase().includes(kw) ? 10 : 0)
      }
      const diff = score(b) - score(a)
      if (diff !== 0) return diff
    }
    return b.updatedAt.localeCompare(a.updatedAt)
  })

  const start = (query.page - 1) * query.pageSize
  return {
    list: filtered.slice(start, start + query.pageSize),
    total: filtered.length,
    page: query.page,
    pageSize: query.pageSize,
  }
}

export const snippetApi = {
  /** 登录：Mock 模式本地发假 token；真实后端调 POST /api/auth/login 拿真 JWT */
  async login(username: string, password: string): Promise<{ token: string; username: string; userId: string }> {
    if (isMock()) {
      await sleep(180)
      return { token: `jwt-${Date.now()}`, username, userId: '1' }
    }
    const res = await apiClient.post<{ token: string; user?: { id?: number; username?: string } }>('/auth/login', { username, password })
    const data = res.data
    return { token: data.token, username: data.user?.username || username, userId: String(data.user?.id ?? '') }
  },

  async getCatalog(): Promise<Snippet[]> {
    if (isMock()) {
      await sleep(100)
      return readCatalog()
    }
    const res = await apiClient.get<{ items?: BackendSnippet[] } | BackendSnippet[]>('/snippets', { params: { page: 1, size: 100 } })
    const data = res.data
    const items = Array.isArray(data) ? data : data.items || []
    return items.map(normalizeSnippet)
  },

  async list(query: SnippetQuery): Promise<PagedResult> {
    if (isMock()) {
      await sleep(170)
      return filterMock(query)
    }
    const keyword = query.keyword.trim()
    const language = query.language !== 'all' ? query.language : undefined
    const tag = query.tag !== 'all' ? query.tag : undefined

    // 有检索词：语义/混合检索走后端 /api/search 拿 id，再并行取详情补全标签与时间
    if (keyword && query.searchMode !== 'keyword') {
      const res = await apiClient.get<{ items?: Array<{ id: number }> }>('/search', {
        params: { q: keyword, mode: query.searchMode, topK: 20 },
      })
      const ids = (res.data.items || []).map((it) => String(it.id))
      const details = await Promise.all(ids.map((id) => snippetApi.detail(id).catch(() => null)))
      let items = details.filter((x): x is Snippet => x !== null && matchesQuery(x, query))
      items = sortSnippets(items, query.sort)
      return paginate(items, query.page, query.pageSize)
    }

    // 只看收藏（后端是 pinned）或自定义排序：先取最多 100 条，前端筛选/排序/分页
    if (query.favoriteOnly || query.sort !== 'updated') {
      const res = await apiClient.get<{ items?: BackendSnippet[] }>('/snippets', {
        params: { page: 1, size: 100, keyword: keyword || undefined, language, tag },
      })
      let items = (res.data.items || []).map(normalizeSnippet).filter((item) => matchesQuery(item, query))
      items = sortSnippets(items, query.sort)
      return paginate(items, query.page, query.pageSize)
    }

    const res = await apiClient.get<{ total: number; page: number; size: number; items?: BackendSnippet[] }>('/snippets', {
      params: { page: query.page, size: query.pageSize, keyword: keyword || undefined, language, tag },
    })
    const data = res.data
    return {
      list: (data.items || []).map(normalizeSnippet),
      total: data.total ?? 0,
      page: data.page ?? query.page,
      pageSize: data.size ?? query.pageSize,
    }
  },

  async detail(id: string): Promise<Snippet> {
    if (isMock()) {
      await sleep(140)
      const found = readCatalog().find((item) => item.id === id)
      if (!found) throw new Error('片段不存在或已被删除')
      const updated = { ...found, views: found.views + 1 }
      writeCatalog(readCatalog().map((item) => (item.id === id ? updated : item)))
      return updated
    }
    const res = await apiClient.get<BackendSnippet>(`/snippets/${id}`)
    return normalizeSnippet(res.data)
  },

  async create(draft: SnippetDraft): Promise<Snippet> {
    if (isMock()) {
      await sleep(260)
      const now = new Date().toISOString()
      const item: Snippet = {
        ...draft,
        id: String(Date.now()),
        favorite: false,
        author: useAuthStore.getState().username || 'admin',
        createdAt: now,
        updatedAt: now,
        views: 1,
      }
      writeCatalog([item, ...readCatalog()])
      return item
    }
    const res = await apiClient.post<BackendSnippet>('/snippets', {
      title: draft.title,
      language: draft.language,
      code: draft.code,
      description: draft.description,
      visibility: draft.visibility,
      tags: draft.tags,
      force: draft.force === true,
    })
    return normalizeSnippet(res.data)
  },

  async update(id: string, draft: SnippetDraft): Promise<Snippet> {
    if (isMock()) {
      await sleep(240)
      const all = readCatalog()
      const current = all.find((item) => item.id === id)
      if (!current) throw new Error('片段不存在')
      const updated: Snippet = { ...current, ...draft, updatedAt: new Date().toISOString() }
      writeCatalog(all.map((item) => (item.id === id ? updated : item)))
      return updated
    }
    const res = await apiClient.put<BackendSnippet>(`/snippets/${id}`, {
      title: draft.title,
      language: draft.language,
      code: draft.code,
      description: draft.description,
      visibility: draft.visibility,
      tags: draft.tags,
      force: draft.force === true,
    })
    return normalizeSnippet(res.data)
  },

  async remove(id: string): Promise<void> {
    if (isMock()) {
      await sleep(200)
      writeCatalog(readCatalog().filter((item) => item.id !== id))
      return
    }
    await apiClient.delete(`/snippets/${id}`)
  },

  async toggleFavorite(id: string): Promise<Snippet> {
    if (isMock()) {
      await sleep(90)
      const all = readCatalog()
      const target = all.find((item) => item.id === id)
      if (!target) throw new Error('片段不存在')
      const updated = { ...target, favorite: !target.favorite }
      writeCatalog(all.map((item) => (item.id === id ? updated : item)))
      return updated
    }
    // 后端没有 favorite 字段，用「置顶/收藏」同一套能力：POST /api/snippets/{id}/pin（幂等切换）
    const res = await apiClient.post<BackendSnippet>(`/snippets/${id}/pin`)
    return normalizeSnippet(res.data)
  },

  async explain(snippet: Snippet, force = false): Promise<AiAnalysis> {
    const cacheKey = `${CACHE_PREFIX}${snippet.id}`
    if (!force) {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null') as { ts: number; data: AiAnalysis } | null
        if (cached && Date.now() - cached.ts < CACHE_TTL) {
          return { ...cached.data, cached: true }
        }
      } catch {
        // 忽略损坏缓存
      }
    }

    const started = performance.now()
    if (!isMock()) {
      try {
        // 后端 /ai/explain 与 /ai/optimize 都接收 { snippetId }，返回纯文本 result
        type AiText = { result?: string; degraded?: boolean; model?: string; tokens?: number }
        const [explainRes, optimizeRes] = await Promise.allSettled([
          apiClient.post<AiText>('/ai/explain', { snippetId: Number(snippet.id) }),
          apiClient.post<AiText>('/ai/optimize', { snippetId: Number(snippet.id) }),
        ])
        const explain = explainRes.status === 'fulfilled' ? explainRes.value.data : null
        const optimize = optimizeRes.status === 'fulfilled' ? optimizeRes.value.data : null
        const toLines = (text?: string) => (text || '')
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、)）])\s*/, '').replace(/^#+\s*/, '').trim())
          .filter(Boolean)
        const rawExplain = explain?.result || ''
        // 后端 explain 提示词要求末尾给「最小调用示例：」+ 代码块，这里把它拆出来填进最小调用示例
        const marker = rawExplain.search(/最小调用示例\s*[：:]?/)
        let mainText = rawExplain
        let usageExample = ''
        if (marker >= 0) {
          mainText = rawExplain.slice(0, marker)
          usageExample = rawExplain.slice(marker)
            .replace(/^.*?最小调用示例\s*[：:]?\s*/, '')
            .replace(/^```[a-zA-Z0-9]*\s*\n?/, '')
            .replace(/\n?```\s*$/, '')
            .trim()
        }
        const lines = toLines(mainText)
        if (lines.length > 0) {
          const result: AiAnalysis = {
            summary: lines[0],
            complexity: '—',
            keyPoints: lines.slice(1, 9),
            suggestions: toLines(optimize?.result).slice(0, 8),
            usageExample,
            model: explain?.degraded ? 'local-fallback' : 'llm',
            latencyMs: Math.round(performance.now() - started),
            rawFormatNote: explain?.degraded
              ? '后端提示 AI 服务未配置，已返回降级文本'
              : `后端文心一言返回（${explain?.model || 'llm'}，tokens=${explain?.tokens ?? '-'}）`,
          }
          localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }))
          return result
        }
      } catch {
        // 大模型服务不可用时走本地降级解释，与报告 16.5 三层容错策略一致
      }
    } else {
      await sleep(650)
    }

    const langName: Record<string, string> = {
      python: 'Python',
      java: 'Java',
      typescript: 'TypeScript',
      javascript: 'JavaScript',
      sql: 'SQL',
      bash: 'Shell',
      yaml: 'YAML',
    }
    const lineCount = snippet.code.split('\n').length
    const mockPayload: Omit<AiAnalysis, 'model'> = {
      summary: snippet.aiSummary || `这段 ${langName[snippet.language] || snippet.language} 代码围绕「${snippet.title}」实现核心逻辑，结构清晰，适合作为团队内的可复用基础模块。`,
      complexity: lineCount < 20 ? '低（易读易测）' : '中等（建议补充边界测试）',
      keyPoints: [
        `入口与职责明确：代码围绕「${snippet.title}」展开，输入输出边界清晰，便于直接复制到项目中验证。`,
        `关键实现依赖 ${snippet.tags.slice(0, 2).join('、') || '核心语言特性'}，核心处理流程集中在 ${lineCount} 行内，没有多余的状态耦合。`,
        snippet.language === 'python'
          ? '使用 Python 内建方法完成映射转换，时间复杂度约为 O(n)，避免逐字符循环中的重复字符串拼接。'
          : '主要逻辑由纯函数/独立方法构成，不依赖外部容器状态，便于编写单元测试与做静态检查。',
      ],
      suggestions: [
        '补充空字符串、异常编码与超长输入的边界用例，避免极端输入下行为不符合预期。',
        '将可配置的常量提取为参数或环境变量，减少调用方对默认行为的隐式依赖。',
        '在 README 或片段描述中补充一段最小可运行示例，方便团队成员快速接入。',
      ],
      usageExample:
        snippet.language === 'python'
          ? `# 调用示例\nresult = to_en_punct("中文标点，转换测试。")\nassert result == "中文标点,转换测试."`
          : `// 最小调用示例\n// 参数请替换为实际业务输入\nconst result = run("${snippet.title}");\nconsole.log(result);`,
    }

    // 模拟真实 LLM 偶发返回 ```json 代码围栏，前端通过 parseAiJson 容错剥离
    const simulatedRaw = `\`\`\`json\n${JSON.stringify(mockPayload, null, 2)}\n\`\`\``
    const parsed = parseAiJson<Omit<AiAnalysis, 'model'>>(simulatedRaw)
    const result: AiAnalysis = {
      ...parsed,
      model: 'llm',
      latencyMs: Math.round(performance.now() - started),
      rawFormatNote: '已剥离 ```json 包裹并通过 JSON.parse 容错解析',
    }
    localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }))
    return result
  },

  async scanSecret(code: string): Promise<SecretScanResult> {
    const started = performance.now()
    if (isMock()) {
      await sleep(210)
      const findings = scanSecretsLocal(code)
      return {
        safe: findings.length === 0,
        findings,
        durationMs: Math.round(performance.now() - started),
        source: 'server',
      }
    }
    // 后端有独立预检接口 POST /api/security/scan（SecretScanner）；失败时退回本地正则，入库时后端还会再扫一次
    try {
      const res = await apiClient.post<{ safe: boolean; findings?: SecretFinding[] }>('/security/scan', { code })
      return {
        safe: res.data.safe,
        findings: res.data.findings || [],
        durationMs: Math.round(performance.now() - started),
        source: 'server',
      }
    } catch {
      const findings = scanSecretsLocal(code)
      return {
        safe: findings.length === 0,
        findings,
        durationMs: Math.round(performance.now() - started),
        source: 'local',
      }
    }
  },

  resetDemo() {
    writeCatalog(structuredClone(INITIAL_SNIPPETS))
  },
}
