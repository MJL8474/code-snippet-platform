import { create } from 'zustand'
import { snippetApi } from '@/api/snippetApi'
import type { PagedResult, Snippet, SnippetDraft, SnippetQuery } from '@/types/snippet'

interface SnippetState {
  list: Snippet[]
  catalog: Snippet[]
  total: number
  page: number
  loading: boolean
  error: string
  lastQuery: SnippetQuery | null
  refreshCatalog: () => Promise<void>
  fetchList: (query: SnippetQuery) => Promise<void>
  getById: (id: string) => Snippet | undefined
  createSnippet: (draft: SnippetDraft) => Promise<Snippet>
  updateSnippet: (id: string, draft: SnippetDraft) => Promise<Snippet>
  removeSnippet: (id: string) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  resetDemo: () => Promise<void>
}

function upsert(items: Snippet[], item: Snippet): Snippet[] {
  const exists = items.some((i) => i.id === item.id)
  return exists ? items.map((i) => (i.id === item.id ? item : i)) : [item, ...items]
}

export const useSnippetStore = create<SnippetState>((set, get) => ({
  list: [],
  catalog: [],
  total: 0,
  page: 1,
  loading: false,
  error: '',
  lastQuery: null,

  refreshCatalog: async () => {
    try {
      const catalog = await snippetApi.getCatalog()
      set({ catalog })
    } catch {
      // 列表页错误状态由 fetchList 统一呈现
    }
  },

  fetchList: async (query) => {
    set({ loading: true, error: '', lastQuery: query, page: query.page })
    try {
      const result: PagedResult = await snippetApi.list(query)
      set({ list: result.list, total: result.total, page: result.page, loading: false })
      if (get().catalog.length === 0) {
        void get().refreshCatalog()
      }
    } catch (error) {
      set({ loading: false, error: error instanceof Error ? error.message : '加载失败' })
    }
  },

  getById: (id) => get().catalog.find((item) => item.id === id) || get().list.find((item) => item.id === id),

  createSnippet: async (draft) => {
    const created = await snippetApi.create(draft)
    set({ catalog: upsert(get().catalog, created) })
    return created
  },

  updateSnippet: async (id, draft) => {
    const updated = await snippetApi.update(id, draft)
    set({
      catalog: upsert(get().catalog, updated),
      list: get().list.map((item) => (item.id === id ? updated : item)),
    })
    return updated
  },

  removeSnippet: async (id) => {
    await snippetApi.remove(id)
    set({
      catalog: get().catalog.filter((item) => item.id !== id),
      list: get().list.filter((item) => item.id !== id),
      total: Math.max(0, get().total - 1),
    })
  },

  toggleFavorite: async (id) => {
    const updated = await snippetApi.toggleFavorite(id)
    set({
      catalog: upsert(get().catalog, updated),
      list: get().list.map((item) => (item.id === id ? updated : item)),
    })
  },

  resetDemo: async () => {
    snippetApi.resetDemo()
    await get().refreshCatalog()
  },
}))
