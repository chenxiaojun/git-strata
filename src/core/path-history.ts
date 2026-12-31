import type { Commit, PathHistory, PathState } from '../shared/schema.js'
import type { FileState } from './git/blame.js'

export class PathRecorder {
  private readonly ids = new Map<string, number>()
  private readonly content = new Map<string, number>()
  private readonly commits: Map<string, number>

  constructor(private data: PathHistory, commits: Commit[]) {
    this.commits = new Map(commits.map((c, i) => [c.sha, i]))
  }

  record(slice: number, path: string, file?: FileState, blob?: string, bytes?: number) {
    const { paths, events, states } = this.data
    let id = this.ids.get(path)
    if (id === undefined) {
      if (!file) return
      id = paths.push(path) - 1
      this.ids.set(path, id)
      events.push([])
    }
    const previous = events[id].at(-1)?.[1]
    if (!file) {
      if (previous != null) events[id].push([slice, null])
      return
    }
    const sources = [...file.origins].map(([sha, count]) => {
      const index = this.commits.get(sha)
      if (index === undefined) throw new Error('blame 来源不在可达历史中')
      return { index, count }
    }).sort((a, b) => a.index - b.index)
    const state: PathState = { lines: file.lines, origins: sources.map(s => s.index) }
    if (sources.length > 1) state.originLines = sources.map(s => s.count)
    if (file.total >= 10000 && blob && bytes !== undefined) {
      if (!this.content.has(blob)) this.content.set(blob, this.content.size)
      state.large = { content: this.content.get(blob)!, bytes }
    }
    // 仅在重新 blame 后比较，不用 Blob 身份判断来源。
    if (previous != null && JSON.stringify(states[previous]) === JSON.stringify(state)) return
    events[id].push([slice, states.push(state) - 1])
  }
}
