import type { Commit } from '../shared/schema.js'

// 只遍历不同的提交时间，直接计算落入每个区间的采样点，避免巨大 slices 导致空转。
export function timeline(history: Pick<Commit, 'committedAt'>[]) {
  const times: number[] = []
  for (const c of history) times.push(Math.max(c.committedAt, times.at(-1) ?? -Infinity))
  return times
}

export function sample(history: Omit<Commit, 'merge'>[], limit: number, times = timeline(history)) {
  const last = history.length - 1
  if (last < 0) return []
  if (!last || limit === 1) return [last]
  const span = times[last] - times[0]
  const result = [0]
  for (let i = 1; i < last && span; i++) {
    const point = Math.max(1, Math.ceil((times[i] - times[0]) * (limit - 1) / span))
    if (point < limit - 1 && point * span < (times[i + 1] - times[0]) * (limit - 1))
      result.push(i)
  }
  result.push(last)
  return result
}
