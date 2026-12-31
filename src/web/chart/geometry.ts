import type { GroupScope, Groups } from '../../shared/dimensions'
import type { Snapshot } from '../../shared/schema'
import { timeline, verticalScale } from './scale'

export function geometry(snapshots: Snapshot[], cohorts: number[], width: number, height: number, percent = false, groups?: Groups) {
  const { ticks: years, positions } = timeline(snapshots, width)
  const scale = verticalScale(Math.max(0, ...snapshots.map(s => s.totalLines)), height)
  const y = percent ? (n: number) => height * (1 - n / 100) : scale.y
  const levels = percent ? [0,25,50,75,100].map(value => ({ value, y: y(value) })) : scale.ticks
  const totals = snapshots.map(() => 0)
  // 单一时点画成居中的窄柱，不虚构历史跨度。
  const column = positions.length > 0 && positions[0] === positions.at(-1)
  function boundary() {
    if (column) return [width / 2 - 18, width / 2 + 18].map(x => [x, y(totals.at(-1)!)])
    return totals.map((sum, i) => [positions[i], y(sum)])
  }
  let lower = boundary()
  const ids = groups ? groups.keys.map((_, i) => i) : [...cohorts].sort((a, b) => a - b)
  const layers = ids.map(year => {
    snapshots.forEach((s, i) => {
      const lines = groups ? groups.lines[i][year] : s.cohortLines[year] ?? 0
      totals[i] += percent ? (s.totalLines ? lines / s.totalLines * 100 : 0) : lines
    })
    const upper = boundary()
    const points = [...upper, ...lower.slice().reverse()]
    lower = upper
    return { year, points, d: points.length ? 'M' + points.join('L') + 'Z' : '' }
  })
  // 末端色带互不交叠，高度至少 16px 时中点间距也至少为 16px。
  const labels = layers.flatMap(({ year, points }) => {
    if (!points.length) return []
    const mid = points.length / 2
    const top = points[mid - 1][1], bottom = points[mid][1]
    return bottom - top >= 16 - 1e-8 ? [{ year, y: (top + bottom) / 2 }] : []
  })
  return { years, levels, positions, layers, labels, y }
}

export type Selection =
  | { kind: 'summary'; sha: string; recent?: boolean; distribution?: boolean }
  | { kind: 'group'; sha: string; key: string; scope: GroupScope }
  | { kind: 'layer'; year: number; sha: string }
  | { kind: 'fault'; from: string; to: string }
  | { kind: 'hotspot'; path: string; windowCommits?: number[] }
