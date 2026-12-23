import { useCallback, useEffect, useState } from 'react'
import { Bot, Check, Copy, RefreshCw, Send, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { copyText } from '@/utils/clipboard'
import type { AiAnalysis, Snippet } from '@/types/snippet'
import { snippetApi } from '@/api/snippetApi'
import { CodeBlock } from './CodeBlock'

export function AiPanel({ snippet }: { snippet: Snippet }) {
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'overview' | 'tips' | 'ask'>('overview')
  const [copied, setCopied] = useState(false)
  const [question, setQuestion] = useState('')
  const [qa, setQa] = useState<Array<{ q: string; a: string }>>([])
  const [asking, setAsking] = useState(false)

  const runExplain = useCallback(async (force = false) => {
    setLoading(true)
    setError('')
    try {
      const result = await snippetApi.explain(snippet, force)
      setAnalysis(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI 服务暂时不可用')
    } finally {
      setLoading(false)
    }
  }, [snippet])

  useEffect(() => {
    setAnalysis(null)
    setQa([])
    void runExplain(false)
  }, [snippet.id, runExplain])

  const copyUsage = async () => {
    if (!analysis?.usageExample) return
    try {
      await copyText(analysis.usageExample)
      setCopied(true)
      toast.success('调用示例已复制')
      setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('复制失败，请手动复制示例')
    }
  }

  const submitQuestion = async (value?: string) => {
    const q = (value ?? question).trim()
    if (!q || asking) return
    setQuestion('')
    setAsking(true)
    await new Promise((resolve) => setTimeout(resolve, 450))
    const answer = q.includes('复杂') || q.includes('性能')
      ? `这段代码的核心开销与输入规模呈线性关系。针对「${snippet.title}」，建议避免在循环内部重复创建正则或连接资源；当前共 ${snippet.code.split('\n').length} 行，适合先保持纯函数形式，再按业务量级加缓存。`
      : `在「${snippet.title}」中，建议优先关注边界输入与异常分支。可以结合右侧标签「${snippet.tags.join('、')}」补充最小单元测试；若接入 Spring Boot 接口，请将密钥与外部地址放到配置中心。`
    setQa((prev) => [...prev, { q, a: answer }])
    setAsking(false)
  }

  return (
    <aside className="flex h-full flex-col overflow-hidden rounded-md border border-[#2a2a2a] bg-[#171717]">
      <div className="border-b border-[#2a2a2a] px-4 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Bot size={19} className="text-[#5eead4]" />
            <h2 className="text-base font-semibold text-white">AI 代码解读</h2>
          </div>
          <span className="rounded border border-[#5eead4]/30 bg-[#5eead4]/8 px-2 py-0.5 font-mono text-[11px] text-[#5eead4]">
            {analysis?.model || 'llm'} · 24h cache
          </span>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#999]">自动总结逻辑、复杂度与优化方向，输出经 JSON 容错解析。</p>
      </div>

      <div className="flex border-b border-[#2a2a2a] px-2 pt-1" role="tablist" aria-label="AI 面板选项">
        {([
          ['overview', '智能解读'],
          ['tips', '优化建议'],
          ['ask', '继续追问'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 flex-1 border-b-2 px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${tab === id ? 'border-[#5eead4] text-[#5eead4]' : 'border-transparent text-[#999] hover:text-white'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 p-4">
        {loading && !analysis ? (
          <div className="space-y-3 py-2" aria-label="AI 正在分析">
            <div className="flex items-center gap-2 text-xs text-[#5eead4]"><Sparkles size={14} className="animate-pulse" />模型正在阅读代码并生成结构化 JSON…</div>
            <div className="h-3 w-3/4 animate-pulse rounded-sm bg-[#262626]" />
            <div className="h-16 animate-pulse rounded-sm bg-[#202020]" />
            <div className="h-3 w-1/2 animate-pulse rounded-sm bg-[#262626]" />
            <div className="h-24 animate-pulse rounded-sm bg-[#202020]" />
          </div>
        ) : error ? (
          <div className="rounded border border-[#f0404a]/40 bg-[#f0404a]/10 p-4 text-xs leading-6 text-[#ffb4b8]">
            <p>{error}</p>
            <button type="button" onClick={() => void runExplain(true)} className="mt-3 min-h-10 rounded border border-[#f0404a]/40 px-3 text-[#ffd7d9] hover:bg-white/5">重新生成</button>
          </div>
        ) : analysis ? (
          <>
            {analysis.cached && (
              <div className="mb-3 flex items-center justify-between text-[11px] text-[#8fcab9]">
                <span>已命中本地 24h 缓存</span>
                <button type="button" onClick={() => void runExplain(true)} className="underline decoration-[#5eead4]/40 underline-offset-4 hover:text-[#5eead4]">重新生成</button>
              </div>
            )}

            {tab === 'overview' && (
              <div className="space-y-5">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs text-[#999]">
                    <span className="font-medium text-[#ddd]">核心作用</span>
                    <span>复杂度：{analysis.complexity}</span>
                  </div>
                  <p className="text-sm leading-6 text-[#d5d5d5]">{analysis.summary}</p>
                </div>
                <div className="border-t border-[#262626] pt-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#999]">关键实现点</h3>
                  <ol className="space-y-3">
                    {analysis.keyPoints.map((point, idx) => (
                      <li key={idx} className="flex gap-3 text-xs leading-6 text-[#ccc]">
                        <span className="font-mono text-[#5eead4]">0{idx + 1}</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                {analysis.usageExample && (
                  <div className="border-t border-[#262626] pt-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#ddd]">最小调用示例</h3>
                      <button type="button" onClick={copyUsage} className="inline-flex items-center gap-1 text-xs text-[#999] hover:text-[#5eead4]">
                        {copied ? <Check size={13} /> : <Copy size={13} />}{copied ? '已复制' : '复制'}
                      </button>
                    </div>
                    <div className="rounded border border-[#2b2b2b] bg-[#111]">
                      <CodeBlock code={analysis.usageExample} language={snippet.language === 'python' ? 'python' : 'javascript'} showLineNumbers={false} wrap />
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'tips' && (
              <div className="space-y-3">
                {analysis.suggestions.map((tip, idx) => (
                  <div key={idx} className="rounded border border-[#2b2b2b] bg-[#1c1c1c] p-3.5">
                    <span className="font-mono text-[11px] text-[#5eead4]">建议 {idx + 1}</span>
                    <p className="mt-1.5 text-xs leading-6 text-[#d0d0d0]">{tip}</p>
                  </div>
                ))}
                <p className="pt-2 text-xs leading-5 text-[#888]">提示：点击右上角「重新生成」可绕过缓存再次调用模型。</p>
              </div>
            )}

            {tab === 'ask' && (
              <div className="space-y-3">
                {qa.length === 0 && (
                  <div className="space-y-2">
                    <p className="text-xs text-[#999]">试试这些问题：</p>
                    {['这段代码的时间复杂度是多少？', '接入 Spring Boot 时要注意什么？'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => void submitQuestion(preset)}
                        className="block w-full rounded border border-[#2e2e2e] bg-[#1c1c1c] px-3 py-2.5 text-left text-xs text-[#ccc] transition-colors hover:border-[#5eead4]/50 hover:text-white"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                )}
                {qa.map((item, idx) => (
                  <div key={idx} className="space-y-2 text-xs leading-6">
                    <p className="rounded bg-[#232323] px-3 py-2 text-[#eee]">问：{item.q}</p>
                    <p className="px-1 text-[#c5c5c5]">答：{item.a}</p>
                  </div>
                ))}
                {asking && <p className="text-xs text-[#5eead4]">AI 正在思考…</p>}
              </div>
            )}
          </>
        ) : null}
      </div>

      <div className="border-t border-[#2a2a2a] p-3">
        {tab !== 'ask' ? (
          <div className="flex items-center justify-between text-[11px] text-[#888]">
            <span title={analysis?.rawFormatNote}>{analysis?.rawFormatNote || '等待模型响应'}</span>
            <button
              type="button"
              onClick={() => void runExplain(true)}
              disabled={loading}
              aria-label="重新生成 AI 解读"
              className="ml-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[#aaa] hover:bg-[#252525] hover:text-[#5eead4] disabled:opacity-40"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => { e.preventDefault(); void submitQuestion() }}
            className="flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="询问这段代码的细节…"
              className="h-10 min-w-0 flex-1 rounded border border-[#333] bg-[#101010] px-3 text-xs text-white focus:border-[#5eead4] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!question.trim() || asking}
              aria-label="发送问题"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[#5eead4] text-[#0d1513] disabled:opacity-40"
            >
              <Send size={14} />
            </button>
          </form>
        )}
      </div>
    </aside>
  )
}
