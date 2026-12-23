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
  visibility: 'private' | 'public'
  aiSummary?: string
  author: string
  createdAt: string
  updatedAt: string
  views: number
}

export interface SnippetDraft {
  title: string
  description: string
  code: string
  language: Language
  tags: string[]
  visibility: 'private' | 'public'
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
