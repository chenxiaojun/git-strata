import type { Snapshot } from '../../shared/schema'
import { timeline, verticalScale } from './scale'

export function geometry(snapshots: Snapshot[], cohorts: number[], width: number, height: number) {
  const { ticks: years, positions } = timeline(snapshots, width)
  const { ticks: levels, y } = verticalScale(Math.max(0, ...snapshots.map(s => s.totalLines)), height)
  const totals = snapshots.map(() => 0)
  // 单一时点画成居中的窄柱，不虚构历史跨度。
  const column = positions.length > 0 && positions[0] === positions.at(-1)
  function boundary() {
    if (column) return [width / 2 - 18, width / 2 + 18].map(x => [x, y(totals.at(-1)!)])
    return totals.map((sum, i) => [positions[i], y(sum)])
  }
  let lower = boundary()
  const layers = [...cohorts].sort((a, b) => a - b).map(year => {
    snapshots.forEach((s, i) => { totals[i] += s.cohortLines[year] ?? 0 })
    const upper = boundary()
    const points = [...upper, ...lower.slice().reverse()]
    lower = upper
    return { year, points, d: points.length ? 'M' + points.join('L') + 'Z' : '' }
  })
  return { years, levels, positions, layers, y }
}

export type Selection =
  | { kind: 'layer'; year: number; sha: string }
  | { kind: 'fault'; from: string; to: string }
  | { kind: 'hotspot'; path: string }
