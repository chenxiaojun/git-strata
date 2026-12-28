import { availableParallelism } from 'node:os'
import type { StrataReport } from '../shared/schema.js'
import { Aggregate } from './aggregate.js'
import { cache, schemaVersion } from './cache.js'
import { fault, hotspots, track } from './faults.js'
import { blame } from './git/blame.js'
import { included } from './git/filters.js'
import { changes, history, type Change } from './git/history.js'
import { repository } from './git/repository.js'
import { Git } from './git/runner.js'
import { classify, tree } from './git/tree.js'
import { sample } from './sampling.js'

export interface Options {
  path: string
  slices: number
  branch: string
  cache: boolean
  signal?: AbortSignal
  progress?: (slice: number, slices: number, done: number, files: number) => void
}

const concurrency = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)))

export async function analyze(options: Options) {
  const start = performance.now()
  const cancel = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, cancel.signal]) : cancel.signal
  const git = new Git(options.path, signal)
  const { info, boundary } = await repository(git, options.branch)
  const { headSha } = info
  const metrics = {
    cacheHit: false, blameCalls: 0, reusedFiles: 0, gitCalls: 0, peakGit: 0,
    historyMs: 0, analysisMs: 0, elapsedMs: 0
  }
  function finish(report: StrataReport) {
    metrics.gitCalls = git.calls
    metrics.peakGit = git.peak
    metrics.elapsedMs = Math.round(performance.now() - start)
    return { report, metrics }
  }
  const store = options.cache && headSha ? cache(git.cwd, headSha, options.slices, boundary) : undefined
  const cached = await store?.read()
  signal.throwIfAborted()
  if (cached) {
    metrics.cacheHit = true
    cached.repository = info
    return finish(cached)
  }
  const report: StrataReport = {
    schemaVersion, repository: info,
    summary: { commitCount: 0, fileCount: 0, totalLines: 0, dateRange: [] },
    snapshots: [], commits: [], faults: [], hotspots: [], cohorts: [],
    warnings: info.shallow ? ['浅克隆，历史可能不完整'] : []
  }
  if (!headSha) return finish(report)

  const { main, commits } = await history(git, headSha)
  const samples = new Set(sample(main, options.slices))
  metrics.historyMs = Math.round(performance.now() - start)
  const analysisStart = performance.now()
  report.commits = commits
  const binary = new Map<string, boolean>()
  const edits = new Map<string, string[]>()
  const aggregate = new Aggregate()
  let index = 0
  const interval: string[] = []
  const touched = new Map<string, string>()
  const pending: { id: string; change: Change }[] = []

  // 按批判断历史对象类型，只保留区间中每条路径的最终状态。
  async function flushEdits() {
    await classify(git, pending.map(({ change }) => change.blob), binary)
    for (const { change, id } of pending)
      if (!binary.get(change.blob)) track(edits, change, id)
    pending.length = 0
  }

  for await (const { id, files } of changes(git, headSha)) {
    const commit = main[index]
    if (id !== commit?.sha) throw new Error('主线历史与变更记录不一致')
    interval.push(id)
    for (const change of files) {
      const { path, oldPath, mode, blob } = change
      if (oldPath) touched.set(oldPath, '')
      const valid = included(path, mode)
      if (valid) pending.push({ id, change })
      touched.set(path, valid ? blob : '')
      if (pending.length >= 1024) await flushEdits()
    }
    if (!samples.has(index++)) continue
    await flushEdits()
    const previous = report.snapshots.at(-1)

    // 即使最终 blob 未变，也重算区间内所有触及过的文件。
    const candidates = previous ? touched : await tree(git, commit.sha)
    const jobs = [...candidates].filter(([, blob]) => blob && !binary.get(blob))
    const deltas = new Map<string, number>()
    metrics.reusedFiles += aggregate.files.size
    for (const [path, blob] of candidates) {
      if (aggregate.files.has(path)) metrics.reusedFiles--
      if (!blob || binary.get(blob)) deltas.set(path, aggregate.replace(path))
    }

    let done = 0
    const progress = () => options.progress?.(report.snapshots.length + 1, samples.size, done, jobs.length)
    progress()
    const tasks = jobs.values()
    async function worker() {
      for (const [path] of tasks) {
        signal.throwIfAborted()
        metrics.blameCalls++
        const state = await blame(git, commit.sha, path)
        deltas.set(path, aggregate.replace(path, state))
        done++
        progress()
      }
    }
    try { await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker)) }
    catch (error) { cancel.abort(); throw error }

    const current = aggregate.snapshot(commit)
    report.snapshots.push(current)
    if (previous) {
      const line = fault(previous, current, deltas, interval.slice())
      if (line) report.faults.push(line)
    }
    interval.length = 0
    touched.clear()
  }
  if (index !== main.length) throw new Error('主线历史未完整解析')
  const last = report.snapshots.at(-1)!
  report.summary = {
    commitCount: main.length, fileCount: last.fileCount, totalLines: last.totalLines,
    dateRange: [main[0].committedAt, last.timestamp]
  }
  report.cohorts = [...new Set(report.snapshots.flatMap(s => Object.keys(s.cohortLines).map(Number)))].sort((a,b) => a-b)
  report.hotspots = hotspots(edits)
  metrics.analysisMs = Math.round(performance.now() - analysisStart)
  signal.throwIfAborted()
  await store?.write(report, signal)
  return finish(report)
}
