import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Check,
  FileCode2,
  FlaskConical,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { NEW_DRAFT_DEMO } from '@/data/mockData'
import { snippetApi } from '@/api/snippetApi'
import { SecretScanAlert } from '@/components/SecretScanAlert'
import { useSnippetStore } from '@/store/useSnippetStore'
import { scanSecretsLocal } from '@/utils/secretScan'
import type { Language, SecretScanResult, SnippetDraft } from '@/types/snippet'

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'yaml', label: 'YAML' },
]

function envExpression(language: Language, envVar: string): string {
  switch (language) {
    case 'python': return `os.environ.get("${envVar}")`
    case 'java': return `System.getenv("${envVar}")`
    case 'javascript':
    case 'typescript': return `process.env.${envVar}`
    case 'bash': return `"$${envVar}"`
    default: return `"${envVar}"`
  }
}

export function SnippetEditorPage() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { createSnippet, updateSnippet, refreshCatalog } = useSnippetStore()

  const [draft, setDraft] = useState<SnippetDraft>(NEW_DRAFT_DEMO)
  const [loadingItem, setLoadingItem] = useState(isEdit)
  const [tagInput, setTagInput] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [scanning, setScanning] = useState(true)
  const [activeLine, setActiveLine] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<{ title?: string; code?: string }>({})
  const [scanResult, setScanResult] = useState<SecretScanResult>({
    safe: true,
    findings: [],
    durationMs: 0,
    source: 'local',
  })

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isEdit || !id) {
      setDraft(structuredClone(NEW_DRAFT_DEMO))
      setLoadingItem(false)
      return
    }
    setLoadingItem(true)
    snippetApi.detail(id)
      .then((item) => {
        setDraft({
          title: item.title,
          description: item.description,
          code: item.code,
          language: item.language,
          tags: item.tags,
          visibility: item.visibility,
        })
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : '加载片段失败'))
      .finally(() => setLoadingItem(false))
  }, [id, isEdit])

  // 密钥扫描：代码变动后 500ms 防抖，先做本地正则预检，再请求服务端 SecretScanner 权威复扫
  useEffect(() => {
    let cancelled = false
    setScanning(true)
    setConfirmed(false)
    const timer = setTimeout(async () => {
      const localFindings = scanSecretsLocal(draft.code)
      const result = await snippetApi.scanSecret(draft.code)
      if (cancelled) return
      // 若扫描过程中又输入了新代码，丢弃过期响应
      setScanResult({ ...result, findings: result.source === 'local' ? localFindings : result.findings })
      setScanning(false)
    }, 500)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [draft.code])

  const updateField = <K extends keyof SnippetDraft>(key: K, value: SnippetDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    if (key === 'title') setErrors((prev) => ({ ...prev, title: undefined }))
    if (key === 'code') setErrors((prev) => ({ ...prev, code: undefined }))
  }

  const addTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '')
    if (!cleaned) return
    if (draft.tags.includes(cleaned)) {
      setTagInput('')
      return
    }
    if (draft.tags.length >= 8) {
      toast.error('最多添加 8 个标签')
      return
    }
    updateField('tags', [...draft.tags, cleaned])
    setTagInput('')
  }

  const locateLine = (lineNumber: number) => {
    const textarea = textareaRef.current
    if (!textarea) return
    const lines = draft.code.split('\n')
    const start = lines.slice(0, lineNumber - 1).reduce((sum, line) => sum + line.length + 1, 0)
    const end = start + (lines[lineNumber - 1]?.length || 0)
    textarea.focus()
    textarea.setSelectionRange(start, end)
    textarea.scrollTop = Math.max(0, (lineNumber - 4) * 24)
    if (gutterRef.current) gutterRef.current.scrollTop = textarea.scrollTop
    setActiveLine(lineNumber)
  }

  const autoFixSecrets = () => {
    let nextCode = draft.code
    const uniqueMatches = [...new Set(scanResult.findings.map((f) => f.match))].sort((a, b) => b.length - a.length)
    for (const match of uniqueMatches) {
      const finding = scanResult.findings.find((f) => f.match === match)!
      const expr = envExpression(draft.language, finding.envVar)
      const escaped = match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const quoted = new RegExp(`(["'])${escaped}\\1`, 'g')
      if (quoted.test(nextCode)) {
        nextCode = nextCode.replace(quoted, expr)
      } else if (nextCode.includes(match)) {
        nextCode = nextCode.replaceAll(match, expr)
      }
    }
    if (draft.language === 'python' && nextCode.includes('os.environ') && !nextCode.includes('import os')) {
      nextCode = `import os\n${nextCode}`
    }
    updateField('code', nextCode)
    toast.success('已将硬编码密钥替换为环境变量读取表达式')
  }

  const save = async () => {
    const nextErrors: { title?: string; code?: string } = {}
    if (draft.title.trim().length < 2) nextErrors.title = '标题至少需要 2 个字符'
    if (!draft.code.trim()) nextErrors.code = '代码内容不能为空'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      toast.error('请先完善表单中的必填项')
      return
    }

    // 保存前以服务端复扫结果为准，避免绕过前端提示
    const authoritative = await snippetApi.scanSecret(draft.code)
    if (!authoritative.safe && !confirmed) {
      toast.error('代码仍包含疑似密钥，请确认非真实密钥或先执行环境变量替换')
      alertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    setSaving(true)
    try {
      const cleanedDraft: SnippetDraft = {
        ...draft,
        title: draft.title.trim(),
        description: draft.description.trim(),
        tags: draft.tags.map((t) => t.trim()).filter(Boolean),
        // 真实后端：代码含疑似密钥但用户已确认不是真密钥时，带 force 让后端放行（后端还会再扫一次）
        force: !authoritative.safe && confirmed,
      }
      const saved = isEdit && id
        ? await updateSnippet(id, cleanedDraft)
        : await createSnippet(cleanedDraft)
      await refreshCatalog()
      toast.success(isEdit ? '片段已更新' : '片段已保存并通过 SecretScanner 校验')
      navigate(`/snippets/${saved.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const applyCleanTemplate = () => {
    updateField('title', '中文标点替换工具')
    updateField('description', '将中文全角标点批量转换为英文半角标点，适用于文本清洗。')
    updateField('language', 'python')
    updateField('tags', ['字符串处理', '文本清洗'])
    updateField('code', [
      'def to_en_punct(text: str) -> str:',
      '    table = str.maketrans({',
      '        "，": ",", "。": ".", "！": "!", "？": "?",',
      '        "；": ";", "：": ":", "（": "(", "）": ")",',
      '    })',
      '    return text.translate(table)',
    ].join('\n'))
  }

  if (loadingItem) {
    return <div className="mx-auto max-w-5xl py-20 text-center text-sm text-[#999]">正在加载片段草稿…</div>
  }

  const findingLines = scanResult.findings.map((f) => f.line)
  const lines = draft.code.split('\n')

  return (
    <div className="mx-auto max-w-[1280px]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button type="button" onClick={() => navigate(-1)} className="inline-flex min-h-9 items-center gap-2 text-xs text-[#999] hover:text-[#5eead4]">
            <ArrowLeft size={14} />返回上一页
          </button>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#f5f5f5]">{isEdit ? '编辑代码片段' : '新建代码片段'}</h1>
          <p className="mt-1.5 text-xs text-[#999]">保存前自动执行密钥扫描；代码高亮与标签信息将同步到列表和详情页。</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate(-1)} className="min-h-11 rounded border border-[#333] px-4 text-sm text-[#ccc] hover:border-[#555]">取消</button>
          <button
            type="button"
            onClick={save}
            disabled={saving || (!scanResult.safe && !confirmed)}
            title={!scanResult.safe && !confirmed ? '请先确认非真实密钥或修复风险项' : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded bg-[#5eead4] px-5 text-sm font-semibold text-[#0d1513] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0d1513] border-t-transparent" /> : <Save size={15} />}
            {saving ? '保存中…' : isEdit ? '保存修改' : '保存片段'}
          </button>
        </div>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {/* 代码编辑器与密钥告警 */}
          <div ref={alertRef} className="space-y-3">
            <SecretScanAlert
              scanning={scanning}
              result={scanResult}
              confirmed={confirmed}
              onConfirmChange={setConfirmed}
              onLocate={locateLine}
              onAutoFix={autoFixSecrets}
            />

            <section className="overflow-hidden rounded-md border border-[#2d2d2d] bg-[#121212]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#282828] bg-[#191919] px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs text-[#ccc]">
                  <FileCode2 size={15} className="text-[#5eead4]" />
                  <span className="font-mono">code-editor · {draft.language}</span>
                  <span className="font-mono text-[11px] text-[#777]">{lines.length} lines</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDraft(structuredClone(NEW_DRAFT_DEMO))}
                    className="inline-flex min-h-9 items-center gap-1 rounded border border-[#f0404a]/35 px-2 text-[#ffb4b8] hover:bg-[#f0404a]/10"
                  >
                    <FlaskConical size={12} />填入密钥风险示例
                  </button>
                  <button
                    type="button"
                    onClick={applyCleanTemplate}
                    className="inline-flex min-h-9 items-center gap-1 rounded border border-[#303030] px-2 text-[#bbb] hover:border-[#5eead4]/40 hover:text-[#5eead4]"
                  >
                    <Sparkles size={12} />填入安全模板
                  </button>
                  <button
                    type="button"
                    onClick={() => { updateField('code', ''); textareaRef.current?.focus() }}
                    className="inline-flex min-h-9 items-center gap-1 rounded px-2 text-[#888] hover:text-white"
                  >
                    <Trash2 size={12} />清空
                  </button>
                </div>
              </div>

              <div className="flex h-[460px] overflow-hidden bg-[#111] sm:h-[520px]">
                <div
                  ref={gutterRef}
                  aria-hidden="true"
                  className="w-12 shrink-0 select-none overflow-hidden border-r border-[#242424] bg-[#151515] py-4 text-right font-mono text-[13px] leading-6 text-[#666]"
                >
                  {lines.map((_, index) => {
                    const num = index + 1
                    const isRisk = findingLines.includes(num)
                    return (
                      <div key={num} className={`pr-3 ${isRisk ? 'bg-[#f0404a]/20 font-bold text-[#ff6b72]' : activeLine === num ? 'bg-white/10 text-[#5eead4]' : ''}`}>
                        {num}
                      </div>
                    )
                  })}
                </div>
                <textarea
                  ref={textareaRef}
                  value={draft.code}
                  onChange={(e) => updateField('code', e.target.value)}
                  onScroll={(e) => { if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop }}
                  spellCheck={false}
                  wrap="off"
                  aria-label="代码内容编辑器"
                  placeholder="在此粘贴或编写代码片段…"
                  className="h-full min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent px-4 py-4 font-mono text-[13px] leading-6 text-[#dce8e4] caret-[#5eead4] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262626] bg-[#171717] px-4 py-2 font-mono text-[11px] text-[#777]">
                <span>SecretScanner · 输入停顿 500ms 自动复扫</span>
                <span>{scanResult.source === 'server' ? '服务端校验' : '本地规则'} · {draft.code.length} chars</span>
              </div>
            </section>
            {errors.code && <p className="text-xs text-[#f0404a]">{errors.code}</p>}
          </div>
        </div>

        {/* 元数据表单 */}
        <aside className="space-y-4 rounded-md border border-[#2b2b2b] bg-[#171717] p-5">
          <h2 className="border-b border-[#262626] pb-3 text-sm font-semibold text-white">片段信息</h2>

          <label className="block text-xs text-[#bbb]">
            标题 <span className="text-[#f0404a]">*</span>
            <input
              value={draft.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="例如：中文标点替换工具"
              className={`mt-2 h-11 w-full rounded border bg-[#101010] px-3 text-sm text-white focus:outline-none ${errors.title ? 'border-[#f0404a]' : 'border-[#333] focus:border-[#5eead4]'}`}
            />
            {errors.title && <span className="mt-1 block text-xs text-[#f0404a]">{errors.title}</span>}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-[#bbb]">
              编程语言
              <select
                value={draft.language}
                onChange={(e) => updateField('language', e.target.value as Language)}
                className="mt-2 h-11 w-full rounded border border-[#333] bg-[#101010] px-2.5 text-xs text-white focus:border-[#5eead4] focus:outline-none"
              >
                {LANGUAGES.map((lang) => <option key={lang.value} value={lang.value}>{lang.label}</option>)}
              </select>
            </label>
            <label className="block text-xs text-[#bbb]">
              可见范围
              <select
                value={draft.visibility}
                onChange={(e) => updateField('visibility', e.target.value as 'private' | 'public')}
                className="mt-2 h-11 w-full rounded border border-[#333] bg-[#101010] px-2.5 text-xs text-white focus:border-[#5eead4] focus:outline-none"
              >
                <option value="private">私有（仅自己）</option>
                <option value="public">公开（团队可见）</option>
              </select>
            </label>
          </div>

          <label className="block text-xs text-[#bbb]">
            功能描述
            <textarea
              value={draft.description}
              onChange={(e) => updateField('description', e.target.value)}
              rows={4}
              placeholder="说明这段代码解决什么问题、适用什么场景…"
              className="mt-2 w-full resize-y rounded border border-[#333] bg-[#101010] p-3 text-sm leading-6 text-white placeholder:text-[#666] focus:border-[#5eead4] focus:outline-none"
            />
          </label>

          <div>
            <label htmlFor="tag-input" className="flex items-center gap-1.5 text-xs text-[#bbb]"><Tag size={12} />标签（回车添加，最多 8 个）</label>
            <div className="mt-2 flex gap-2">
              <input
                id="tag-input"
                value={tagInput}
                onChange={(e) => {
                  if (e.target.value.includes(',')) {
                    e.target.value.split(',').forEach(addTag)
                  } else {
                    setTagInput(e.target.value)
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); addTag(tagInput) }
                }}
                onBlur={() => { if (tagInput.trim()) addTag(tagInput) }}
                placeholder="如：Python"
                className="h-11 min-w-0 flex-1 rounded border border-[#333] bg-[#101010] px-3 text-xs text-white focus:border-[#5eead4] focus:outline-none"
              />
              <button type="button" onClick={() => addTag(tagInput)} aria-label="添加标签" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[#333] text-[#bbb] hover:border-[#5eead4] hover:text-[#5eead4]"><Plus size={16} /></button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {draft.tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1.5 rounded border border-[#333] bg-[#1d1d1d] px-2.5 py-1.5 text-xs text-[#d5d5d5]">
                  #{tag}
                  <button type="button" onClick={() => updateField('tags', draft.tags.filter((t) => t !== tag))} aria-label={`移除标签 ${tag}`} className="text-[#888] hover:text-[#f0404a]"><X size={12} /></button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded border border-[#2b2b2b] bg-[#131313] p-3.5 text-xs leading-6 text-[#999]">
            <p className="flex items-center gap-2 font-medium text-[#ccc]"><ShieldCheck size={14} className="text-[#5eead4]" />保存前安全校验</p>
            <p className="mt-1">前端预检只用于即时提示，真正入库前仍会调用后端 SecretScanner 复扫，防止绕过浏览器校验。</p>
            {scanResult.safe && <p className="mt-1 flex items-center gap-1 text-[#32b88c]"><Check size={12} />当前代码可直接保存</p>}
          </div>

          <button
            type="button"
            onClick={save}
            disabled={saving || (!scanResult.safe && !confirmed)}
            className="min-h-11 w-full rounded bg-[#5eead4] text-sm font-semibold text-[#0d1513] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isEdit ? '保存全部修改' : '创建并查看详情'}
          </button>
        </aside>
      </div>
    </div>
  )
}
