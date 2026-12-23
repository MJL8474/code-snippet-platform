import { AlertTriangle, CheckCircle2, Loader2, LocateFixed, ShieldCheck, Wand2 } from 'lucide-react'
import type { SecretScanResult } from '@/types/snippet'

interface Props {
  scanning: boolean
  result: SecretScanResult
  confirmed: boolean
  onConfirmChange: (value: boolean) => void
  onLocate: (line: number) => void
  onAutoFix: () => void
}

export function SecretScanAlert({ scanning, result, confirmed, onConfirmChange, onLocate, onAutoFix }: Props) {
  if (scanning) {
    return (
      <div className="flex items-center gap-3 rounded-md border border-[#333] bg-[#191919] px-4 py-3 text-sm text-[#bbb]" role="status">
        <Loader2 size={17} className="animate-spin text-[#5eead4]" />
        正在执行 SecretScanner 密钥扫描（本地预检 → 服务端复扫）…
      </div>
    )
  }

  if (result.safe) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#32b88c]/35 bg-[#32b88c]/10 px-4 py-3" role="status">
        <div className="flex items-center gap-3">
          <CheckCircle2 size={19} className="text-[#32b88c]" />
          <div>
            <p className="text-sm font-semibold text-[#baf1de]">密钥扫描通过 · 未发现硬编码凭证</p>
            <p className="mt-0.5 text-xs text-[#8dcab6]">SecretScanner · {result.source === 'server' ? '服务端校验完成' : '本地规则兜底完成'} · 耗时 {result.durationMs}ms</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#8dcab6]"><ShieldCheck size={14} /> SAFE</span>
      </div>
    )
  }

  const highCount = result.findings.filter((f) => f.severity === 'high').length

  return (
    <section className="overflow-hidden rounded-md border border-[#f0404a]/50 bg-[#211416]" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#f0404a]/25 px-4 py-3.5">
        <div className="flex items-start gap-3">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[#ff6b72]" />
          <div>
            <h3 className="text-sm font-semibold text-[#ffd7d9]">
              检测到 {result.findings.length} 处疑似密钥泄露风险（高危 {highCount} 处）
            </h3>
            <p className="mt-1 text-xs leading-5 text-[#e2b3b6]">
              代码在提交前已被 SecretScanner 拦截。建议改用环境变量；若仅为测试样例，请勾选下方确认项后保存。
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onAutoFix}
          className="inline-flex min-h-10 items-center gap-2 rounded border border-[#ff8a90]/45 bg-[#2c1b1d] px-3 text-xs font-medium text-[#ffd7d9] transition-colors hover:bg-[#3b2326] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
        >
          <Wand2 size={14} />
          一键替换为环境变量
        </button>
      </div>

      <ul className="divide-y divide-[#f0404a]/15">
        {result.findings.map((finding) => (
          <li key={finding.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="rounded border border-[#f0404a]/35 bg-[#2d181b] px-2 py-0.5 font-mono text-[#ff9da2]">L{finding.line}</span>
              <span className="font-medium text-[#ffd7d9]">{finding.type}</span>
              <code className="font-mono text-[#e8c5c7]">{finding.masked}</code>
              <span className="hidden text-[#c99ea1] sm:inline">→ 建议改用 {finding.envVar}</span>
            </div>
            <button
              type="button"
              onClick={() => onLocate(finding.line)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded px-2 text-[#ffb4b8] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4]"
            >
              <LocateFixed size={14} />
              定位代码行
            </button>
          </li>
        ))}
      </ul>

      <label className="flex cursor-pointer items-start gap-3 border-t border-[#f0404a]/25 bg-[#1b1113] px-4 py-3 text-xs text-[#f0c9cb]">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => onConfirmChange(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#5eead4]"
        />
        <span>我已确认以上内容<strong className="text-white">不是真实生产密钥</strong>（仅用于教学演示 / 测试），了解继续保存的风险。</span>
      </label>
    </section>
  )
}
