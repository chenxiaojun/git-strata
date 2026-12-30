import type { Snapshot } from '../../shared/schema'

export function lineTick(lines: number) {
  return lines < 1000 ? String(lines) : lines / 1000 + 'k'
}

export function verticalScale(max: number, height: number) {
  const target = Math.max(1, max / 5)
  const unit = 10 ** Math.floor(Math.log10(target))
  const step = [1, 2, 2.5, 5, 10].map(n => n * unit).find(n => n >= target && Number.isInteger(n))!
  const count = Math.max(1, Math.ceil(max / step))
  const ceiling = count * step
  const y = (value: number) => height * (1 - value / ceiling)
  const ticks = Array.from({ length: count + 1 }, (_, i) => ({ value: i * step, y: y(i * step) }))
  return { y, ticks }
}

export function timeline(snapshots: Snapshot[], width: number) {
  const times: number[] = []
  for (const s of snapshots) times.push(Math.max(s.effectiveTime, times.at(-1) ?? -Infinity))
  const start = times[0]
  const span = times.at(-1)! - start
  const x = (time: number) => span ? width * ((time - start) / span) : width / 2
  // 同一秒内有多个版本时按主线顺序展开，仍只标一次年份。
  const positions = !span && times.length > 1
    ? times.map((_, i) => width * i / (times.length - 1))
    : times.map(x)
  const ticks: { year: number; x: number }[] = []
  if (times.length) {
    const year = new Date(start * 1000).getUTCFullYear()
    ticks.push({ year, x: x(start) })
    const lastYear = new Date(times.at(-1)! * 1000).getUTCFullYear()
    const step = Math.max(1, Math.ceil((lastYear - year) / Math.max(1, Math.floor(width / 60))))
    for (let n = lastYear; n > year; n -= step) {
      const pos = x(Date.UTC(n, 0) / 1000)
      if (pos >= 50 && (ticks.length === 1 || ticks.at(-1)!.x - pos >= 50)) ticks.push({ year: n, x: pos })
    }
    ticks.sort((a, b) => a.x - b.x)
  }
  return { positions, ticks }
}

export function nearest(positions: number[], x: number) {
  return positions.reduce((best, pos, i) =>
    Math.abs(pos - x) <= Math.abs(positions[best] - x) ? i : best, 0)
}
