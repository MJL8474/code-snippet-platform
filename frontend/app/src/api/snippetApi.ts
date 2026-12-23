import { apiClient } from './client'
import { INITIAL_SNIPPETS } from '@/data/mockData'
import type {
  AiAnalysis,
  PagedResult,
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
  async getCatalog(): Promise<Snippet[]> {
    if (isMock()) {
      await sleep(100)
      return readCatalog()
    }
    const res = await apiClient.get<Snippet[]>('/snippets', { params: { page: 1, pageSize: 200 } })
    return Array.isArray(res.data) ? res.data : (res.data as unknown as PagedResult).list || []
  },

  async list(query: SnippetQuery): Promise<PagedResult> {
    if (isMock()) {
      await sleep(170)
      return filterMock(query)
    }
    const res = await apiClient.get<PagedResult>('/snippets', { params: query })
    return res.data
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
    const res = await apiClient.get<Snippet>(`/snippets/${id}`)
    return res.data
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
    const res = await apiClient.post<Snippet>('/snippets', draft)
    return res.data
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
    const res = await apiClient.put<Snippet>(`/snippets/${id}`, draft)
    return res.data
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
    const res = await apiClient.post<Snippet>(`/snippets/${id}/favorite`)
    return res.data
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
        const res = await apiClient.post<unknown>('/ai/explain', { id: snippet.id, code: snippet.code, language: snippet.language })
        const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
        const parsed = parseAiJson<Omit<AiAnalysis, 'model'>>(raw)
        const result: AiAnalysis = {
          ...parsed,
          model: 'llm',
          latencyMs: Math.round(performance.now() - started),
          rawFormatNote: '接口返回已通过容错解析器处理',
        }
        localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }))
        return result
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
    try {
      const res = await apiClient.post<SecretScanResult>('/security/scan', { code })
      return { ...res.data, durationMs: Math.round(performance.now() - started) }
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
