import { availableParallelism } from 'node:os'
import type { StrataReport } from '../shared/schema.js'
import { exclusions } from '../shared/exclusions.js'
import { policy } from '../shared/fault-policy.js'
import { project } from '../shared/projection.js'
import { Excluded, type Target } from './aggregate.js'
import { cache, schemaVersion } from './cache.js'
import { hotspots, track } from './faults.js'
import { PathRecorder } from './path-history.js'
import { attribute, limits } from './git/attribution.js'
import { BlameEngine, type FileState } from './git/blame.js'
import { category, inclusion } from './git/filters.js'
import { changes, history, type Change } from './git/history.js'
import { ignoreRevs, withIgnoreArgs } from './git/ignore-revs.js'
import { repository } from './git/repository.js'
import { Git } from './git/runner.js'
import { classify, type BlobInfo } from './git/tree.js'
import { sample, timeline } from './sampling.js'

export interface Options {
  path: string
  slices: number
  branch: string
  cache: boolean
  include?: string[]
  exclude?: string[]
  respectIgnoreRevs?: boolean
  jobs?: number
  incremental?: boolean
  signal?: AbortSignal
  onBranch?: (name: string) => void
  progress?: (slice: number, slices: number, done: number, files: number) => void
}

const concurrency = Math.min(12, Math.max(1, availableParallelism()))

export async function analyze(options: Options) {
  const jobsLimit = options.jobs ?? concurrency
  if (!Number.isSafeInteger(jobsLimit) || jobsLimit < 1) throw new Error('--jobs 需要正整数')
  const start = performance.now()
  const cancel = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, cancel.signal]) : cancel.signal
  const include = [...new Set(options.include)].sort()
  const inScope = inclusion(include)
  const patterns = [...new Set(options.exclude)].sort()
  const exclude = exclusions(patterns)
  const git = new Git(options.path, signal)
  const { info, boundary } = await repository(git, options.branch)
  options.onBranch?.(info.branch)
  const { headSha } = info
  const metrics = {
    rangeCalls: 0, boundaryLines: 0, inheritedLines: 0, fallbackLines: 0, fallbackCalls: 0, fullFallbacks: 0,
    cacheHit: false, blameCalls: 0, reusedFiles: 0, gitCalls: 0, peakGit: 0,
    historyMs: 0, scanMs: 0, analysisMs: 0, excludedMs: 0, attributionMs: 0, elapsedMs: 0
  }
  function finish(report: StrataReport) {
    metrics.gitCalls = git.calls
    metrics.peakGit = git.peak
    metrics.elapsedMs = Math.round(performance.now() - start)
    return { report, metrics }
  }
  const requested = !!options.respectIgnoreRevs
  const ignore = requested && headSha ? await ignoreRevs(git, headSha) : []
  const store = options.cache && headSha
    ? cache(git.cwd, headSha, options.slices, boundary, patterns, requested ? ignore : null, include) : undefined
  const cached = await store?.read()
  signal.throwIfAborted()
  if (cached) {
    metrics.cacheHit = true
    cached.repository = info
    return finish(cached)
  }
  const base: StrataReport = {
    schemaVersion, repository: info,
    analysis: { slices: options.slices, include, exclude: patterns, ignoreRevs: { requested, count: ignore.length }, policy },
    summary: { commitCount: 0, fileCount: 0, totalLines: 0, dateRange: [] },
    snapshots: [], commits: [], faults: [], hotspots: [], cohorts: [], faultGroups: [],
    paths: [], states: [], events: [], intervals: [], excluded: [], noise: [], attribution: [],
    warnings: info.shallow ? ['浅克隆，历史可能不完整'] : []
  }
  if (requested && !ignore.length) base.warnings.push('忽略修订已请求，未应用（未配置或列表为空）')
  if (!headSha) return finish(base)

  const { main, commits, parents } = await history(git, headSha)
  const engine = new BlameEngine(git, commits)
  Object.assign(metrics, engine.stats)
  const times = timeline(main)
  const samples = new Set(sample(main, options.slices, times))
  metrics.historyMs = Math.round(performance.now() - start)
  const analysisStart = performance.now()
  base.commits = commits
  base.summary.commitCount = main.length
  base.summary.dateRange = [main[0].committedAt, main.at(-1)!.committedAt]
  const refs = new Map(commits.map((c,i) => [c.sha, i]))
  const scoped = include.length ? new Set<number>() : undefined
  const known = new Map<string, BlobInfo>()
  const touches = new Map<string, number[]>()
  function touch(path: string, ref: number) {
    if (!touches.has(path)) touches.set(path, [])
    touches.get(path)!.push(ref)
  }
  const edits = new Map<string, number[]>()
  const recorder = new PathRecorder(base, commits)
  const excluded = new Excluded()
  const targets: Target[] = []
  const active = new Map<string, number>()
  const touched = new Map<string, string>()
  const pending: { id: string; change: Change }[] = []
  const renames = new Map<string, string>()
  let index = 0, interval: number[] = []
  let previousSha: string | undefined
  let lineTables = new Map<string, Uint32Array>()

  async function flushEdits() {
    await classify(git, pending.map(({ change }) => change.blob), known)
    for (const { change, id } of pending)
      if (!known.get(change.blob)!.binary) track(edits, change, refs.get(id)!)
    pending.length = 0
  }

  async function snapshot(ignoreArgs: string[]) {
    await flushEdits()
    const commit = main[index]
    const slice = base.snapshots.length
    const jobs = [...touched].filter(([, blob]) => blob && !known.get(blob)!.binary)
    metrics.reusedFiles += active.size
    const results = new Map<string, FileState>()
    const nextTables = new Map(lineTables)
    let done = 0
    const progress = () => options.progress?.(slice + 1, samples.size, done, jobs.length)
    progress()
    const tasks = jobs.values()
    async function worker() {
      for (const [path, blob] of tasks) {
        signal.throwIfAborted()
        metrics.blameCalls++
        const source = renames.get(path) ?? path
        const prev = options.incremental !== false && lineTables.has(source) ? previousSha : undefined
        const { file, rows } = await engine.scan(commit.sha, path, ignoreArgs, prev, lineTables)
        nextTables.set(path, rows)
        results.set(path, file)
        known.get(blob)!.lines = file.total
        done++
        progress()
      }
    }
    const workers = Array.from({ length: Math.min(jobsLimit, jobs.length) }, worker)
    try { await Promise.all(workers) }
    catch (error) {
      cancel.abort()
      await Promise.allSettled(workers)
      throw error
    }

    // 按主线变更顺序编号，避免异步 blame 完成顺序影响报告。
    const candidates: { path: string; delta: number }[] = []
    for (const [path, blob] of touched) {
      const file = results.get(path)
      const old = active.get(path)
      if (old !== undefined) metrics.reusedFiles--
      recorder.record(slice, path, file, blob, known.get(blob)?.bytes)
      if (file) active.set(path, file.total)
      else { active.delete(path); nextTables.delete(path) }
      const delta = (file?.total ?? 0) - (old ?? 0)
      if (delta || (file && file.total >= policy.bulkLines)) candidates.push({ path, delta })
    }
    if (slice) {
      base.intervals.push(interval)
      candidates.sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta))
      const paths = new Set<string>()
      for (const { path } of candidates) {
        paths.add(path)
        const old = renames.get(path)
        if (old) paths.add(old)
        if (paths.size > limits.paths) break
      }
      if (paths.size) targets.push({ interval: slice-1, paths: [...paths], delta: candidates[0].delta, cache: false })
    }
    base.snapshots.push({ sha: commit.sha, timestamp: commit.committedAt, effectiveTime: times[index],
      fileCount: 0, totalLines: 0, cohortLines: {}, drilldown: {} })
    excluded.sample(base)
    interval = []
    lineTables = nextTables
    previousSha = commit.sha
    Object.assign(metrics, engine.stats)
    touched.clear()
    renames.clear()
  }

  await withIgnoreArgs(ignore, async ignoreArgs => {
    // --root 的首条 raw diff 从空树开始，--slices 1 也完整累积到末片。
    for await (const { id, files } of changes(git, headSha)) {
      if (id !== main[index]?.sha) throw new Error('主线历史与变更记录不一致')
      const ref = refs.get(id)!
      let relevant = !scoped
      for (const change of files) {
        const { path, oldPath, mode, blob } = change
        const previous = oldPath ?? path
        const wasIncluded = inScope(previous) && category(previous, change.oldMode, exclude) === 'included'
        if (wasIncluded) {
          relevant = true
          touch(previous, ref)
        }
        if (oldPath && inScope(oldPath)) {
          touched.set(oldPath, '')
          excluded.set(oldPath, 'other')
          if (inScope(path)) renames.set(path, renames.get(oldPath) ?? oldPath)
        }
        if (!inScope(path)) continue
        const kind = category(path, mode, exclude)
        if (kind === 'included') {
          relevant = true
          if (!wasIncluded || oldPath) touch(path, ref)
        }
        excluded.set(path, kind, blob)
        if (kind === 'included') pending.push({ id, change: oldPath && !inScope(oldPath)
          ? { ...change, oldPath: undefined, status: 'A' } : change })
        // 删除、改名及改回原内容均保留触及标记。
        touched.set(path, kind === 'included' ? blob : '')
        if (pending.length >= 1024) await flushEdits()
      }
      if (relevant) {
        interval.push(ref)
        scoped?.add(ref)
      }
      if (samples.has(index)) await snapshot(ignoreArgs)
      index++
    }
  })
  metrics.scanMs = Math.round(performance.now() - analysisStart)
  if (index !== main.length) throw new Error('主线历史未完整解析')
  base.hotspots = hotspots(edits)
  const sampled = new Set(base.paths)
  base.touches = [...touches].filter(([path]) => sampled.has(path) || edits.has(path)).map(([path, commits]) => ({ path, commits }))
  base.modifications = [...edits].filter(([, ids]) => ids.length).map(([path, commits]) => ({ path, commits }))
  // 保留主线采样锚点。旁支和跨目录改名的真实写入来源仍需保留。
  if (scoped) {
    base.summary.commitCount = scoped.size
    for (const state of base.states) for (const origin of state.origins) scoped.add(origin)
    const ordered = [...scoped].sort((a,b) => a-b)
    base.commits = ordered.map(id => commits[id])
    const indices = new Map(ordered.map((id, index) => [id, index]))
    const remap = (id: number) => indices.get(id)!
    for (const state of base.states) state.origins = state.origins.map(remap)
    for (const entry of base.touches) entry.commits = entry.commits.map(remap)
    for (const entry of base.modifications) entry.commits = entry.commits.map(remap)
    for (const hotspot of base.hotspots) hotspot.commits = hotspot.commits.map(remap)
    base.intervals = base.intervals.map(ids => ids.map(remap))
  }
  const report = project(base)
  const faults = new Set(report.faults.map(f => f.interval))
  // 常驻的大文件不能让后续每个无关窗口都触发归因。
  const noisy = new Set<number>()
  const seen = new Map<string, number>()
  for (const evidence of report.noise) {
    const key = [evidence.reason, evidence.lines, evidence.bytes, ...evidence.paths].join(':')
    if (seen.get(key) !== evidence.slice - 1) noisy.add(evidence.slice - 1)
    seen.set(key, evidence.slice)
  }
  const windows = targets.filter(({ interval: i, delta }) => {
    const ids = report.intervals[i]
    const gain = report.snapshots[i+1].totalLines - report.snapshots[i].totalLines
    return Math.abs(delta) >= policy.bulkLines || Math.abs(gain) >= policy.bulkLines || noisy.has(i) ||
      (faults.has(i) && ids.filter(id => report.commits[id].merge).length * 2 >= ids.length)
  })
  const statsStart = performance.now()
  const incomplete = await excluded.finish(git, known, report, windows)
  const attributionStart = performance.now()
  metrics.excludedMs = Math.round(attributionStart - statsStart)
  const timeout = await attribute(git, report, parents, windows)
  metrics.attributionMs = Math.round(performance.now() - attributionStart)
  metrics.analysisMs = Math.round(performance.now() - analysisStart)
  signal.throwIfAborted()
  if (incomplete || timeout) report.warnings.push('附加分析超时，本次结果不写缓存')
  else await store?.write(report, signal)
  return finish(report)
}
