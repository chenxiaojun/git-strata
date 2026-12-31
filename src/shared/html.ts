import type { Dimension } from './dimensions.js'
import type { StrataReport } from './schema.js'

export type Preferences = { dark: boolean; chinese: boolean; exclusions?: string[]; range?: [number, number]; percent?: boolean; dimension?: Dimension }
export type EmbeddedReport = StrataReport & { preferences?: Preferences }

// JSON 脚本节点仍按 HTML 原始文本解析，不能让用户数据产生标签。
export function injectReport(template: string, report: StrataReport, preferences?: Preferences) {
  const slot = /(<script id="strata-data" type="application\/json">)null(<\/script>)/g
  if (template.match(slot)?.length !== 1) throw new Error('单文件模板缺少唯一报告节点')
  const data = JSON.stringify({ ...report, preferences }).replace(/[<>&\u2028\u2029]/g,
    char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
  return template.replace(slot, (_, start, end) => start + data + end)
}
