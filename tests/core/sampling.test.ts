import { expect, test } from 'vitest'
import { sample, timeline } from '../../src/core/sampling.js'

const points = (times: number[], limit: number) => sample(times.map(committedAt =>
  ({ committedAt, sha: '', subject: '', authorYear: 2020 })), limit)

test('空、单提交和仅取最终版本', () => {
  expect(points([], 36)).toEqual([])
  expect(points([1], 36)).toEqual([0])
  expect(points([1, 2, 3], 1)).toEqual([2])
})

test('按时间均匀采样、保留首尾并去重', () => {
  expect(points([0, 1, 4, 5, 9, 10], 3)).toEqual([0, 3, 5])
  expect(points([0, 1, 2, 100], 4)).toEqual([0, 2, 3])
  expect(points([0, 1, 4, 5, 9, 10], 36)).toEqual([0, 1, 2, 3, 4, 5])
})

test('时间倒序或重复时保持主线顺序', () => {
  expect(points([0, 5, 3, 5, 10], 3)).toEqual([0, 3, 4])
  expect(points([1, 1, 1], 3)).toEqual([0, 2])
})

test('有效时间沿所有主线提交累计，未采样的时间峰值也保留', () => {
  const history = [0,9,4,5,11].map(committedAt => ({committedAt}))
  expect(timeline(history)).toEqual([0,9,9,9,11])
})
