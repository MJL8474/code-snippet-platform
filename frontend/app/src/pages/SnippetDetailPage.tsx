import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  Globe2,
  Lock,
  Maximize2,
  Star,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { copyText } from '@/utils/clipboard'
import { snippetApi } from '@/api/snippetApi'
import { CodeBlock } from '@/components/CodeBlock'
import { AiPanel } from '@/components/AiPanel'
import { Modal } from '@/components/Modal'
import { useSnippetStore } from '@/store/useSnippetStore'
import type { Snippet } from '@/types/snippet'

const EXT: Record<string, string> = { python: 'py', java: 'java', typescript: 'ts', javascript: 'js', sql: 'sql', bash: 'sh', yaml: 'yml' }

export function SnippetDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { catalog, refreshCatalog, removeSnippet, toggleFavorite } = useSnippetStore()
  const [snippet, setSnippet] = useState<Snippet | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [wrap, setWrap] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const item = await snippetApi.detail(id)
      setSnippet(item)
      await refreshCatalog()
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载详情失败')
    } finally {
      setLoading(false)
    }
  }, [id, refreshCatalog])

  useEffect(() => {
    window.scrollTo({ top: 0 })
    void load()
  }, [load])

  const related = useMemo(() => {
    if (!snippet) return []
    return catalog
      .filter((item) => item.id !== snippet.id)
      .map((item) => ({
        item,
        score: (item.language === snippet.language ? 2 : 0) + item.tags.filter((t) => snippet.tags.includes(t)).length,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.item)
  }, [catalog, snippet])

  const copy = async () => {
    if (!snippet) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
    try {
      await copyText(snippet.code)
      toast.success('代码已复制到剪贴板')
    } catch {
      toast.error('浏览器限制了自动复制，请手动选中代码复制')
    }
  }

  const download = () => {
    if (!snippet) return
    const blob = new Blob([snippet.code], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `snippet-${snippet.id}.${EXT[snippet.language] || 'txt'}`
    anchor.click()
    URL.revokeObjectURL(url)
    toast.success('代码文件已开始下载')
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-[#202020]" />
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="h-[540px] animate-pulse rounded border border-[#262626] bg-[#171717] xl:col-span-2" />
          <div className="h-[540px] animate-pulse rounded border border-[#262626] bg-[#171717]" />
        </div>
      </div>
    )
  }

  if (error || !snippet) {
    return (
      <div className="mx-auto max-w-xl rounded-md border border-[#f0404a]/40 bg-[#211416] p-8 text-center">
        <p className="text-sm text-[#ffb4b8]">{error || '片段不存在'}</p>
        <button type="button" onClick={() => navigate('/')} className="mt-5 min-h-11 rounded bg-[#5eead4] px-5 text-sm font-semibold text-[#0d1513]">返回片段库</button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1440px]">
      <button type="button" onClick={() => navigate(-1)} className="inline-flex min-h-10 items-center gap-2 text-xs text-[#999] transition-colors hover:text-[#5eead4]">
        <ArrowLeft size={15} />返回片段列表
      </button>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4 border-b border-[#262626] pb-6">
        <div className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#f5f5f5] sm:text-3xl">{snippet.title}</h1>
            <span className="rounded border border-[#353535] bg-[#1a1a1a] px-2 py-1 font-mono text-xs text-[#5eead4]">{snippet.language}</span>
            <span className="inline-flex items-center gap-1 text-xs text-[#888]">{snippet.visibility === 'public' ? <Globe2 size={13} /> : <Lock size={13} />}{snippet.visibility === 'public' ? '公开' : snippet.visibility === 'team' ? '团队' : '私有'}</span>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b5b5b5]">{snippet.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await toggleFavorite(snippet.id)
              setSnippet((prev) => (prev ? { ...prev, favorite: !prev.favorite } : prev))
            }}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded border px-3 text-xs transition-colors ${snippet.favorite ? 'border-[#f5d985]/50 bg-[#f5d985]/10 text-[#f5d985]' : 'border-[#303030] text-[#ccc] hover:border-[#555]'}`}
          >
            <Star size={14} fill={snippet.favorite ? 'currentColor' : 'none'} />{snippet.favorite ? '已收藏' : '收藏'}
          </button>
          <button type="button" onClick={download} className="inline-flex min-h-10 items-center gap-1.5 rounded border border-[#303030] px-3 text-xs text-[#ccc] transition-colors hover:border-[#555] hover:text-white">
            <Download size={14} />下载
          </button>
          <button type="button" onClick={() => navigate(`/snippets/${snippet.id}/edit`)} className="inline-flex min-h-10 items-center gap-1.5 rounded border border-[#5eead4]/40 bg-[#5eead4]/10 px-3.5 text-xs font-medium text-[#5eead4] transition-colors hover:bg-[#5eead4]/20">
            <Edit3 size={14} />编辑片段
          </button>
          <button type="button" onClick={() => setDeleteOpen(true)} aria-label="删除片段" className="inline-flex h-10 w-10 items-center justify-center rounded border border-[#303030] text-[#999] transition-colors hover:border-[#f0404a]/60 hover:text-[#f0404a]">
            <Trash2 size={15} />
          </button>
        </div>
      </header>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-5 xl:col-span-2">
          <section className="overflow-hidden rounded-md border border-[#2b2b2b] bg-[#131313]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#282828] bg-[#191919] px-4 py-2.5">
              <div className="flex items-center gap-3 font-mono text-xs">
                <span className="text-[#e5e5e5]">snippet.{EXT[snippet.language] || 'txt'}</span>
                <span className="text-[#666]">{snippet.code.split('\n').length} lines</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWrap((v) => !v)}
                  aria-pressed={wrap}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded px-2.5 text-xs ${wrap ? 'bg-[#5eead4]/10 text-[#5eead4]' : 'text-[#999] hover:bg-white/5 hover:text-white'}`}
                >
                  <Maximize2 size={13} />自动换行
                </button>
                <button type="button" onClick={copy} className="inline-flex min-h-9 items-center gap-1.5 rounded border border-[#323232] bg-[#131313] px-3 text-xs text-[#ddd] hover:border-[#5eead4] hover:text-[#5eead4]">
                  {copied ? <Check size={13} className="text-[#5eead4]" /> : <Copy size={13} />}{copied ? '已复制' : '复制代码'}
                </button>
              </div>
            </div>
            <CodeBlock code={snippet.code} language={snippet.language} wrap={wrap} className="max-h-[640px]" />
          </section>

          <section className="rounded-md border border-[#282828] bg-[#161616] p-5">
            <h2 className="text-sm font-semibold text-white">元数据与标签</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {snippet.tags.map((tag) => <Link key={tag} to={`/?tag=${encodeURIComponent(tag)}`} className="rounded border border-[#333] bg-[#1c1c1c] px-2.5 py-1 text-xs text-[#bbb] transition-colors hover:border-[#5eead4]/50 hover:text-[#5eead4]">#{tag}</Link>)}
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-[#262626] pt-4 text-xs sm:grid-cols-4">
              <div><dt className="text-[#777]">创建者</dt><dd className="mt-1.5 font-mono text-[#ddd]">{snippet.author}</dd></div>
              <div><dt className="text-[#777]">浏览次数</dt><dd className="mt-1.5 font-mono text-[#ddd]">{snippet.views}</dd></div>
              <div><dt className="text-[#777]">创建时间</dt><dd className="mt-1.5 font-mono text-[#ddd]">{new Date(snippet.createdAt).toLocaleDateString('zh-CN')}</dd></div>
              <div><dt className="text-[#777]">最后更新</dt><dd className="mt-1.5 font-mono text-[#ddd]">{new Date(snippet.updatedAt).toLocaleDateString('zh-CN')}</dd></div>
            </dl>
          </section>

          <section className="rounded-md border border-[#282828] bg-[#161616] p-5">
            <h2 className="text-sm font-semibold text-white">相关片段</h2>
            <div className="mt-3 divide-y divide-[#242424]">
              {related.map((item) => (
                <Link key={item.id} to={`/snippets/${item.id}`} className="flex items-center justify-between gap-3 py-3 text-xs transition-colors hover:text-[#5eead4]">
                  <span className="font-medium text-[#ddd] hover:text-[#5eead4]">{item.title}</span>
                  <span className="shrink-0 font-mono text-[#777]">{item.language} · {item.tags.slice(0, 2).join(' / ')}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <div className="xl:sticky xl:top-24">
          <AiPanel snippet={snippet} />
        </div>
      </div>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="确认删除该代码片段？" subtitle={snippet.title}>
        <p className="text-sm leading-6 text-[#bbb]">删除后将从列表与检索索引中移除。浏览器 Mock 模式下可通过右上角账号菜单「重置演示数据」恢复。</p>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={() => setDeleteOpen(false)} className="min-h-11 rounded border border-[#333] px-4 text-sm text-[#ccc]">取消</button>
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true)
              try {
                await removeSnippet(snippet.id)
                toast.success('片段已删除')
                navigate('/', { replace: true })
              } catch (err) {
                toast.error(err instanceof Error ? err.message : '删除失败')
              } finally {
                setDeleting(false)
              }
            }}
            className="min-h-11 rounded bg-[#f0404a] px-5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {deleting ? '删除中…' : '确认删除'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
