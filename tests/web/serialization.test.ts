import { expect, test } from 'vitest'
import { injectReport } from '../../src/shared/html'
import { normal } from '../fixtures/report'

const slot = '<script id="strata-data" type="application/json">null</script>'

test('JSON 闭合符、特殊替换字符和 Unicode 分隔符均安全往返', () => {
  const name = '</ScRiPt><script>alert(1)</script>&\u2028\u2029$&$`$1'
  const report = { ...normal, repository: { ...normal.repository, name } }
  const preferences = { dark: true, chinese: true }
  const result = injectReport(slot, report, preferences)
  const json = result.slice(result.indexOf('>') + 1, result.lastIndexOf('<'))
  expect(json).not.toMatch(/[<>&\u2028\u2029]/)
  expect(JSON.parse(json)).toEqual({ ...report, preferences })
})

test('拒绝缺失或重复报告节点的模板', () => {
  for (const html of ['', slot + slot]) expect(() => injectReport(html, normal)).toThrow('唯一')
})
