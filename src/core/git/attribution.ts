import type { Attribution, ChangeStat, StrataReport } from '../../shared/schema.js'
import { availableParallelism } from 'node:os'
import type { Target } from '../aggregate.js'
import { exclusions } from '../../shared/exclusions.js'
import { category, inclusion } from './filters.js'
import { diffFlags } from './history.js'
import { Git, OutputLimit, type Budget } from './runner.js'

export const limits = {
  windowMs: 5000, totalMs: 20000, windowBytes: 20 * 1024 ** 2, totalBytes: 64 * 1024 ** 2,
  paths: 20, triggers: 50, candidates: 2000
}
const flags = ['-r', '--numstat', '-z', '-M', '-l200', ...diffFlags]
const changes = (item: ChangeStat) => item.added + item.deleted
const blank = (sha: string): ChangeStat => ({ sha, added: 0, deleted: 0, net: 0 })

// 共享原有窗口预算；失败后停止派发并等待在途进程退出，再交回预算结算。
async function parallel<T, R>(items: T[], task: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length)
  let next = 0, failed = false
  let failure: unknown
  await Promise.all(Array.from({ length: Math.min(12, availableParallelism(), items.length) }, async () => {
    while (!failed && next < items.length) {
      const index = next++
      try { results[index] = await task(items[index]) }
      catch (error) { if (!failed) failure = error; failed = true }
    }
  }))
  if (failed) throw failure
  return results
}

// -z 的改名记录在空路径后跟两个独立字段，路径本身可能含制表符或换行。
async function readStats(records: AsyncGenerator<string>, include: (path: string) => boolean,
  result: Attribution, emit: (item: ChangeStat) => void, sha?: string) {
  let current = sha ? blank(sha) : undefined
  for await (const field of records) {
    if (!field) continue
    if (field.startsWith('@')) {
      if (current) emit(current)
      current = blank(field.slice(1))
      continue
    }
    const match = /^\n?(\d+|-)\t(\d+|-)\t(.*)$/s.exec(field)
    if (!current || !match) throw new Error('Git 归因记录无效')
    let path = match[3]
    if (!path) {
      const old = (await records.next()).value
      path = (await records.next()).value
      if (!old || !path) throw new Error('Git 重命名记录不完整')
      if (include(old) !== include(path)) {
        if (!result.limits.includes('rename_boundary')) result.limits.push('rename_boundary')
        continue
      }
    }
    if (!include(path) || match[1] === '-' || match[2] === '-') continue
    current.added += +match[1]
    current.deleted += +match[2]
    current.net = current.added - current.deleted
  }
  if (current) emit(current)
}

async function investigate(git: Git, report: StrataReport, parents: Map<string, string[]>,
  target: Target, result: Attribution, budget: Budget, cap: typeof limits) {
  const { interval, cache } = target
  const from = report.snapshots[interval].sha, to = report.snapshots[interval+1].sha
  const range = from + '..' + to
  const paths = target.paths.slice(0, cap.paths)
  const exclude = exclusions(report.analysis.exclude)
  const inScope = inclusion(report.analysis.include)
  const include = (path: string) => inScope(path) && category(path, '100644', exclude) === (cache ? 'cache' : 'included')
  const log = async (args: string[], count: number, filter: string[]) => {
    const ids: string[] = []
    for await (const id of git.records(['log', '--full-history', '--no-notes', '--format=%H',
      '--max-count=' + (count+1), ...diffFlags, ...args, range, '--', ...filter], '\n', '', budget))
      ids.push(id)
    return ids
  }

  // 主线触发点只比较目标路径与第一父，不把旁支改动再加到净变化里。
  const primary = await log(['--first-parent', '--diff-merges=first-parent', '--no-patch'], cap.triggers, paths)
  if (primary.length > cap.triggers) result.limits.push('triggers')
  if (target.paths.length > cap.paths) result.limits.push('trigger_paths')
  const pair = async (parent: string, sha: string) => {
    let value = blank(sha)
    await readStats(git.records(['diff-tree', ...flags, '--no-commit-id', parent, sha, '--', ...paths],
      '\0', '', budget), include, result, item => { value = item }, sha)
    return value
  }
  const direction = Math.sign(target.delta)
  for (const diff of await parallel(primary.slice(0, cap.triggers), sha => pair(sha + '^1', sha))) {
    if (changes(diff) && (!result.trigger || direction * diff.net > direction * result.trigger.net))
      result.trigger = diff
  }
  if (result.trigger) {
    const sha = result.trigger.sha
    const ancestors = parents.get(sha)
    if (ancestors) {
      result.otherParents = []
      result.otherParents = await parallel(ancestors.slice(1), async parent => ({ ...await pair(parent, sha), sha: parent }))
    }
  }

  // 保留新进入可达集合的旧旁支提交，不按提交日期或首次新增筛选。
  let selected = cache ? paths : []
  let ids = await log(['--no-merges', '--topo-order'], cap.candidates, selected)
  if (ids.length > cap.candidates && !cache) {
    result.scope = 'paths'
    result.limits.push('window_candidates')
    selected = paths
    ids = await log(['--no-merges', '--topo-order'], cap.candidates, selected)
  }
  result.enumerated = ids.length
  if (ids.length > cap.candidates) result.limits.push('candidates')
  if (report.repository.shallow) result.limits.push('shallow')
  // 浅边界不能用空树假造首次导入。
  const root = report.repository.shallow ? [] : ['--root']
  const batches: string[][] = []
  for (let start = 0; start < Math.min(ids.length, cap.candidates); start += 128)
    batches.push(ids.slice(start, Math.min(start + 128, cap.candidates)))
  const results = await parallel(batches, async batch => {
    const records = git.records(['diff-tree', '--stdin', ...root, ...flags, '--format=@%H', '--', ...selected],
      '\0', batch.join('\n') + '\n', budget)
    const items: ChangeStat[] = []
    const local = { ...result, limits: [] }
    await readStats(records, include, local, item => items.push(item))
    return { items, batch, limits: local.limits }
  })
  // 按原始批次与提交顺序归并，进程完成顺序不影响排序和并列触发点。
  for (const { items, batch, limits: flags } of results) {
    for (const flag of flags) if (!result.limits.includes(flag)) result.limits.push(flag)
    for (const item of items) {
      if (!changes(item)) continue
      result.eligible++
      result.top.push(item)
      result.top.sort((a,b) => changes(b) - changes(a) || a.sha.localeCompare(b.sha))
      if (result.top.length > 5) result.top.pop()
    }
    // diff-tree 对无差异的提交不输出记录，完整读完一批后仍应计入已处理数。
    result.processed += batch.length
  }
}

export async function attribute(git: Git, report: StrataReport, parents: Map<string, string[]>,
  targets: Target[], cap = limits) {
  const deadline = performance.now() + cap.totalMs
  let bytes = cap.totalBytes, timeout = false
  if (!targets.length) return false
  // 同一切片里的已过滤异常和普通断层共用单窗额度。
  const windows = new Map<number, { ms: number; bytes: number }>()
  const ids = new Map(report.paths.map((path, id) => [path, id]))
  targets.sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta) || a.interval - b.interval)
  for (const target of targets) {
    git.signal?.throwIfAborted()
    const start = performance.now()
    const remaining = deadline - start
    const window = windows.get(target.interval) ?? { ms: cap.windowMs, bytes: cap.windowBytes }
    windows.set(target.interval, window)
    const result: Attribution = {
      interval: target.interval, scope: target.cache ? 'cache' : 'window', status: 'complete',
      limits: [], enumerated: 0, processed: 0, eligible: 0, top: [],
      pathIds: target.cache ? [] : target.paths.slice(0, cap.paths).map(p => ids.get(p)!).filter(id => id !== undefined)
    }
    report.attribution.push(result)
    if (remaining <= 0 || bytes <= 0) {
      result.status = 'skipped'
      result.limits.push(remaining <= 0 ? 'total_time' : 'total_output')
      if (remaining <= 0) timeout = true
      continue
    }
    if (window.ms <= 0 || window.bytes <= 0) {
      result.status = window.ms <= 0 ? 'timeout' : 'skipped'
      result.limits.push(window.ms <= 0 ? 'time' : 'output')
      if (window.ms <= 0) timeout = true
      continue
    }
    const max = Math.min(window.bytes, bytes)
    const signal = AbortSignal.timeout(Math.ceil(Math.min(window.ms, remaining)))
    const budget = { signal, bytes: max }
    try {
      await investigate(git, report, parents, target, result, budget, cap)
      if (result.limits.length) result.status = 'partial'
    } catch (error) {
      git.signal?.throwIfAborted()
      if (signal.aborted) {
        result.status = 'timeout'
        result.limits.push('time')
        timeout = true
      } else if (error instanceof OutputLimit) {
        result.status = 'partial'
        result.limits.push('output')
      } else throw error
    }
    bytes -= max - budget.bytes
    window.bytes -= max - budget.bytes
    window.ms -= performance.now() - start
  }
  return timeout
}
