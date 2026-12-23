import { useState } from 'react'
import axios from 'axios'
import { toast } from 'sonner'
import { Modal } from './Modal'
import { useAuthStore } from '@/store/useAuthStore'

interface Props {
  open: boolean
  onClose: () => void
}

export function ApiSettingsModal({ open, onClose }: Props) {
  const { useMock, baseUrl, setSettings } = useAuthStore()
  const [urlDraft, setUrlDraft] = useState(baseUrl)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const testConnection = async () => {
    setTesting(true)
    setTestResult(null)
    if (useMock) {
      await new Promise((resolve) => setTimeout(resolve, 400))
      setTestResult({ ok: true, message: 'Mock 服务正常：已连接本地示例数据与模拟 AI / SecretScanner 接口' })
      setTesting(false)
      return
    }
    try {
      const res = await axios.get(`${urlDraft.replace(/\/$/, '')}/api/ping`, { timeout: 5000 })
      setTestResult({ ok: true, message: `连接成功（HTTP ${res.status}）` })
    } catch (error) {
      setTestResult({
        ok: false,
        message: `连接失败：${error instanceof Error ? error.message : '网络异常'}。请确认 Spring Boot 已启动且允许跨域。`,
      })
    } finally {
      setTesting(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="接口连接设置" subtitle="默认使用内置 Mock 数据；连接真实后端后立即走 Axios 拦截器请求">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => { setSettings({ useMock: true }); setTestResult(null) }}
            className={`min-h-11 rounded border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${useMock ? 'border-[#5eead4] bg-[#5eead4]/10 text-[#5eead4]' : 'border-[#2e2e2e] text-[#bbb] hover:border-[#444]'}`}
          >
            <span className="block font-semibold">本地 Mock 模式</span>
            <span className="mt-1 block text-xs opacity-80">无需后端，开箱即用</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSettings({ useMock: false, baseUrl: urlDraft })
              // 真实后端必须用 /api/auth/login 拿到的真 JWT：清掉 Mock 模式的假 token，自动弹出登录框
              useAuthStore.getState().logout()
              setTestResult(null)
              toast.info('已切到 Spring Boot 接口模式，请用 admin / admin123 重新登录')
              onClose()
            }}
            className={`min-h-11 rounded border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5eead4] ${!useMock ? 'border-[#5eead4] bg-[#5eead4]/10 text-[#5eead4]' : 'border-[#2e2e2e] text-[#bbb] hover:border-[#444]'}`}
          >
            <span className="block font-semibold">Spring Boot 后端</span>
            <span className="mt-1 block text-xs opacity-80">对接真实 REST 接口</span>
          </button>
        </div>

        <label className="block">
          <span className="mb-2 block text-sm text-[#ccc]">后端服务地址</span>
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            disabled={useMock}
            placeholder="http://localhost:8080"
            className="h-11 w-full rounded border border-[#333] bg-[#0f0f0f] px-3 font-mono text-sm text-white focus:border-[#5eead4] focus:outline-none disabled:opacity-50"
          />
          <span className="mt-1.5 block text-xs text-[#888]">前端会自动拼接 /api，并携带 Authorization: Bearer &lt;token&gt;</span>
        </label>

        {testResult && (
          <div className={`rounded border p-3 text-sm ${testResult.ok ? 'border-[#32b88c]/40 bg-[#32b88c]/10 text-[#8be0c3]' : 'border-[#f0404a]/40 bg-[#f0404a]/10 text-[#ff9da2]'}`}>
            {testResult.message}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 border-t border-[#262626] pt-4">
          <button
            type="button"
            onClick={testConnection}
            disabled={testing}
            className="min-h-11 rounded border border-[#3a3a3a] px-4 text-sm text-[#ddd] transition-colors hover:border-[#5eead4] hover:text-[#5eead4] disabled:opacity-50"
          >
            {testing ? '正在检测…' : '测试 /api/ping'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSettings({ baseUrl: urlDraft.trim() || 'http://localhost:8080' })
              toast.success('接口设置已保存，重新进入页面后生效')
              onClose()
            }}
            className="min-h-11 rounded bg-[#5eead4] px-5 text-sm font-semibold text-[#0d1513] transition-opacity hover:opacity-90"
          >
            保存设置
          </button>
        </div>
      </div>
    </Modal>
  )
}
