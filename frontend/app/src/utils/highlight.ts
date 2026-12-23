import hljs from 'highlight.js/lib/core'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import sql from 'highlight.js/lib/languages/sql'
import bash from 'highlight.js/lib/languages/bash'
import yaml from 'highlight.js/lib/languages/yaml'

const registered = new Set<string>()
const languages: Record<string, Parameters<typeof hljs.registerLanguage>[1]> = {
  python,
  java,
  javascript,
  typescript,
  sql,
  bash,
  yaml,
}

for (const [name, fn] of Object.entries(languages)) {
  hljs.registerLanguage(name, fn)
  registered.add(name)
}

const alias: Record<string, string> = {
  ts: 'typescript',
  js: 'javascript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
}

export function normalizeLanguage(language: string): string {
  const mapped = alias[language] ?? language
  return registered.has(mapped) ? mapped : 'plaintext'
}

export function highlightLine(line: string, language: string): string {
  const lang = normalizeLanguage(language)
  if (lang === 'plaintext' || line.trim() === '') {
    return escapeHtml(line || ' ')
  }
  return hljs.highlight(line, { language: lang, ignoreIllegals: true }).value || ' '
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
