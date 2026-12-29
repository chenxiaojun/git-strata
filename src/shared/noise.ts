import type { Noise } from './schema.js'

export type LargeFile = { id: number; path: string; lines: number; content: number; bytes: number }

export function noiseAt(slice: number, files: LargeFile[], excluded = false) {
  const noise: Noise[] = []
  const generated = (file: LargeFile) => excluded ||
    /(^|\/)(generated|cache|\.cache|__generated__)\//i.test(file.path) || /\.generated\./i.test(file.path)
  function add(reason: Noise['reason'], group: LargeFile[]) {
    noise.push({ slice, reason, lines: group.reduce((sum, file) => sum + file.lines, 0),
      bytes: group[0].bytes, copies: group.length, paths: excluded ? [] : group.map(f => f.id), excluded })
  }
  for (const f of files)
    if (f.lines >= 20000 && generated(f)) add(excluded ? 'large_cache' : 'generated', [f])
  for (const key of ['content', 'bytes'] as const) {
    const groups = new Map<number, LargeFile[]>()
    for (const file of files) {
      if (!groups.has(file[key])) groups.set(file[key], [])
      groups.get(file[key])!.push(file)
    }
    for (const group of groups.values()) {
      if (group.length < 2 || !group.some(generated)) continue
      if (new Set(group.map(f => f.path.slice(0, f.path.lastIndexOf('/') + 1))).size < 2) continue
      if (key === 'bytes' && new Set(group.map(f => f.content)).size === 1) continue
      add(key === 'bytes' ? 'same_size' : 'same_content', group)
    }
  }
  return noise
}
