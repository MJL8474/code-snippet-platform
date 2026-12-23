import { memo } from 'react'
import { highlightLine } from '@/utils/highlight'

interface CodeBlockProps {
  code: string
  language: string
  showLineNumbers?: boolean
  wrap?: boolean
  highlightLines?: number[]
  className?: string
}

export const CodeBlock = memo(function CodeBlock({
  code,
  language,
  showLineNumbers = true,
  wrap = false,
  highlightLines = [],
  className = '',
}: CodeBlockProps) {
  const lines = code.split('\n')
  const highlightSet = new Set(highlightLines)

  return (
    <div className={`code-scroll overflow-auto font-mono text-[13px] leading-[1.75] ${className}`}>
      <table className="w-full border-collapse border-spacing-0">
        <tbody>
          {lines.map((line, index) => {
            const lineNo = index + 1
            return (
              <tr
                key={lineNo}
                className={highlightSet.has(lineNo) ? 'bg-[#f0404a]/12' : 'hover:bg-white/[0.025]'}
              >
                {showLineNumbers && (
                  <td className={`w-12 select-none border-r border-[#242424] px-3 text-right align-top text-[#666] ${highlightSet.has(lineNo) ? '!text-[#f0404a]' : ''}`}>
                    {lineNo}
                  </td>
                )}
                <td className={`px-4 align-top ${wrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'}`}>
                  <span dangerouslySetInnerHTML={{ __html: highlightLine(line, language) }} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
})
