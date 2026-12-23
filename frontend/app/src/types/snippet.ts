export type Language = 'python' | 'java' | 'typescript' | 'javascript' | 'sql' | 'bash' | 'yaml'

export type SearchMode = 'hybrid' | 'keyword' | 'semantic'
export type SortMode = 'updated' | 'created' | 'title'

export interface Snippet {
  id: string
  title: string
  description: string
  code: string
  language: Language
  tags: string[]
  favorite: boolean
  visibility: 'private' | 'public' | 'team'
  aiSummary?: string
  author: string
  createdAt: string
  updatedAt: string
  views: number
  /** 以下字段只在真实后端模式下由接口带回（Mock 模式没有） */
  teamId?: string | null
  verified?: boolean
  refCount?: number
  status?: string
}

export interface SnippetDraft {
  title: string
  description: string
  code: string
  language: Language
  tags: string[]
  visibility: 'private' | 'public' | 'team'
  /** 代码含疑似密钥但用户已确认非真实密钥时，保存要带 force=true 让后端放行 */
  force?: boolean
}

export interface SnippetQuery {
  keyword: string
  language: string
  tag: string
  favoriteOnly?: boolean
  searchMode: SearchMode
  sort: SortMode
  page: number
  pageSize: number
}

export interface PagedResult {
  list: Snippet[]
  total: number
  page: number
  pageSize: number
}

export interface AiAnalysis {
  summary: string
  complexity: string
  keyPoints: string[]
  suggestions: string[]
  usageExample: string
  model: 'llm' | 'local-fallback'
  cached?: boolean
  latencyMs?: number
  rawFormatNote?: string
}

export interface SecretFinding {
  id: string
  type: string
  line: number
  column: number
  match: string
  masked: string
  severity: 'high' | 'medium'
  envVar: string
  suggestion: string
}

export interface SecretScanResult {
  safe: boolean
  findings: SecretFinding[]
  durationMs: number
  source: 'server' | 'local'
}
