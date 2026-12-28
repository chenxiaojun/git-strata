import { expect, test } from 'vitest'
import { geometry } from '../../src/web/chart/geometry'
import { empty, longSpan, normal, single, zero } from '../fixtures/report'

test.each([normal, longSpan])('#%# 堆叠从旧到新，共用边界且总高度逐点守恒', report => {
  const { layers, y } = geometry(report.snapshots, [...report.cohorts].reverse(), 840, 400)
  expect(layers.map(l => l.year)).toEqual(report.cohorts)
  for (const [i, snapshot] of report.snapshots.entries()) {
    let lines = 0
    for (const { points, year } of layers) {
      const [x, upper] = points[i]
      const [bottomX, lower] = points.at(-1-i)!
      expect(bottomX).toBe(x)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(840)
      expect(lower).toBe(y(lines))
      expect(lower).toBeLessThanOrEqual(400)
      expect(upper).toBeGreaterThanOrEqual(0)
      expect(upper).toBeLessThanOrEqual(lower)
      lines += snapshot.cohortLines[year] ?? 0
      expect(upper).toBe(y(lines))
    }
    expect(lines).toBe(snapshot.totalLines)
  }
})

test('单次提交显示为有限宽、准确高度的独立柱', () => {
  const { layers, y } = geometry(single.snapshots, single.cohorts, 300, 200)
  expect(layers[0].points).toEqual([[132,y(33)], [168,y(33)], [168,200], [132,200]])
})

test.each([empty, zero])('没有存活行时不生成路径', report => {
  const chart = geometry(report.snapshots, report.cohorts, 600, 240)
  expect(chart.layers).toEqual([])
  expect(chart.y(0)).toBe(240)
})
