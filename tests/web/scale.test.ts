import { expect, test } from 'vitest'
import { lineTick, nearest, timeline, verticalScale } from '../../src/web/chart/scale'
import { normal, longSpan, single } from '../fixtures/report'

test('真实时间距离决定横坐标，准星吸附到最近切片，等距时取后者', () => {
  const times = [0, 1, 4].map(timestamp => ({ ...single.snapshots[0], timestamp, effectiveTime: timestamp }))
  const { positions } = timeline(times, 400)
  expect(positions).toEqual([0,100,400])
  expect([10,51,249,250,400].map(x => nearest(positions, x))).toEqual([0,1,1,2,2])
})

test.each([184, 340, 1050])('窄屏与长时间跨度的年份标签不重叠 %i', width => {
  for (const { snapshots } of [normal, longSpan, single]) {
    const { ticks } = timeline(snapshots, width)
    for (const [i, tick] of ticks.entries()) {
      expect(tick.x).toBeGreaterThanOrEqual(0)
      expect(tick.x).toBeLessThanOrEqual(width)
      if (i) expect(tick.x - ticks[i-1].x).toBeGreaterThanOrEqual(50)
    }
  }
})

test.each([0,1,10,33,1600,54000,1190800])('行数比例尺覆盖全部行 %i', max => {
  const { ticks, y } = verticalScale(max, 400)
  expect(ticks[0].value).toBe(0)
  expect(ticks.at(-1)!.value).toBeGreaterThanOrEqual(max)
  expect(y(max)).toBeGreaterThanOrEqual(0)
  expect(y(0)).toBe(400)
})

test('小于千行保留整数，千行以上使用 k 并保留有效小数', () => {
  expect([0,200,500,999,1000,1250,2000,200000,600000].map(lineTick))
    .toEqual(['0','200','500','999','1k','1.25k','2k','200k','600k'])
})

test('同一秒内多个版本按提交顺序展开，不相互覆盖', () => {
  const { positions, ticks } = timeline(Array(3).fill(single.snapshots[0]), 400)
  expect(positions).toEqual([0, 200, 400])
  expect(ticks).toHaveLength(1)
})
