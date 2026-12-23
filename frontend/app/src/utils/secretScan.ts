import type { SecretFinding } from '@/types/snippet'

interface Rule {
  type: string
  pattern: RegExp
  envVar: string
  severity: 'high' | 'medium'
}

const RULES: Rule[] = [
  { type: 'OpenAI API Key', pattern: /\bsk-[A-Za-z0-9_-]{20,}\b/g, envVar: 'OPENAI_API_KEY', severity: 'high' },
  { type: 'AWS Access Key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, envVar: 'AWS_ACCESS_KEY_ID', severity: 'high' },
  { type: 'GitHub Personal Token', pattern: /\bghp_[A-Za-z0-9]{30,}\b/g, envVar: 'GITHUB_TOKEN', severity: 'high' },
  { type: '私钥文件头', pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g, envVar: 'PRIVATE_KEY_PEM', severity: 'high' },
  {
    type: '硬编码密钥赋值',
    pattern: /(?:api[_-]?key|secret|password|token)\s*[=:]\s*["'](?!(?:os\.getenv|process\.env|\$\{))[A-Za-z0-9_\-./+=]{12,}["']/gi,
    envVar: 'APP_SECRET',
    severity: 'medium',
  },
]

function maskSecret(match: string): string {
  if (match.length <= 10) return `${match.slice(0, 3)}***`
  return `${match.slice(0, 7)}••••••${match.slice(-4)}`
}

export function scanSecretsLocal(code: string): SecretFinding[] {
  const findings: SecretFinding[] = []
  const seen = new Set<string>()

  code.split('\n').forEach((lineText, lineIndex) => {
    for (const rule of RULES) {
      const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
      let match = regex.exec(lineText)
      while (match) {
        const key = `${lineIndex + 1}:${match.index}:${match[0]}`
        if (!seen.has(key)) {
          seen.add(key)
          const envVar = rule.envVar === 'APP_SECRET' && /openai/i.test(code)
            ? 'OPENAI_API_KEY'
            : rule.envVar
          findings.push({
            id: key,
            type: rule.type,
            line: lineIndex + 1,
            column: match.index + 1,
            match: match[0],
            masked: maskSecret(match[0]),
            severity: rule.severity,
            envVar,
            suggestion: `改为从环境变量 ${envVar} 读取，不要写入代码仓库`,
          })
        }
        match = regex.exec(lineText)
      }
    }
  })

  // 同一行已被具体规则（如 OpenAI/AWS Key）命中时，不再重复上报宽泛的赋值规则
  return findings.filter((item) =>
    item.type !== '硬编码密钥赋值' ||
    !findings.some((other) => other.id !== item.id && other.line === item.line && other.type !== '硬编码密钥赋值'),
  )
}
