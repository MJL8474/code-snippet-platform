/**
 * 容错解析大模型输出：剥离 ```json 代码围栏，并截取首个 { 到最后一个 }。
 * 对应报告 16.5 难点二：模型输出 Markdown 包裹 JSON 导致直接 JSON.parse 失败。
 */
export function parseAiJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end <= start) {
    throw new Error('模型响应中未找到有效 JSON 对象')
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as T
}
