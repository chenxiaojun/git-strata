import { expect, test } from 'vitest'
import { hotspots, fault } from '../../src/core/faults.js'
import { rank } from '../../src/core/aggregate.js'

const snap = (totalLines: number) => ({
  sha: String(totalLines), timestamp: 0, totalLines, fileCount: 0, cohortLines: {}, drilldown: {}
})

test('严格大于 25%，零基数不触发，收缩展示负净变化', () => {
  for (const [a,b] of [[0,0], [0,1], [4,5], [4,3]])
    expect(fault(snap(a), snap(b), new Map(), [])).toBeUndefined()
  expect(fault(snap(10), snap(0), new Map([['a', -10]]), ['id'])).toMatchObject({
    rate: 1, threshold: 0.25, delta: -10, commits: ['id'], files: [{ path: 'a', lines: -10 }]
  })
})

test('前 5% 向上取整、阈值并列全部纳入、至少 5 次', () => {
  const paths = new Map<string, string[]>()
  expect(hotspots(paths)).toEqual([])
  for (let i = 0; i < 21; i++) paths.set(String(i), Array(i === 0 ? 8 : i < 3 ? 7 : 5).fill('sha'))
  expect(hotspots(paths).map(h => [h.count, h.cutoff])).toEqual([[8,7], [7,7], [7,7]])
  expect(hotspots(new Map([['a', Array(4).fill('sha')]]))).toEqual([])
})

test('文件与目录按绝对净变化取 Top 10，目录先抵消增减', () => {
  const files = new Map([['src/a', -50], ['src/b', 49]])
  for (let i = 1; i <= 12; i++) files.set(`dir${i}/x`, i)
  const result = rank(files)
  expect(result.files).toHaveLength(10)
  expect(result.files[0].lines).toBe(-50)
  expect(result.directories).toHaveLength(10)
  expect(result.directories[0].lines).toBe(12)
})
