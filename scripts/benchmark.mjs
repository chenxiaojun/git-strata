import { readFileSync } from 'node:fs'
import { injectReport } from '../src/shared/html.js'
import { run, fail } from '../src/cli/run.js'

const argv = process.argv.slice(2)
if (argv[0] === '--') argv.shift()

// Linux 上采样当前 Node 与直接子进程 RSS，短命子进程可能落在两次采样之间。
function sampleRss() {
  let rss = process.memoryUsage.rss()
  const ids = readFileSync(`/proc/self/task/${process.pid}/children`, 'utf8').match(/\d+/g) ?? []
  for (const id of ids) {
    try {
      const status = readFileSync(`/proc/${id}/status`, 'utf8')
      rss += Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0) * 1024
    } catch { /* 子进程已结束 */ }
  }
  return Math.round(rss / 1024 ** 2)
}

/** @param {string[]} params */
async function measure(params) {
  let sampledPeakMiB = 0
  const poll = () => { sampledPeakMiB = Math.max(sampledPeakMiB, sampleRss()) }
  const timer = process.platform === 'linux' ? setInterval(poll, 10) : undefined
  const result = await run(params, true).finally(() => clearInterval(timer))
  if (!result) return
  const { report, metrics } = result
  if (timer) poll()
  const serializationStart = performance.now()
  const json = JSON.stringify(report)
  const reportSerializationMs = performance.now() - serializationStart
  const reportBytes = Buffer.byteLength(json)
  const template = readFileSync('dist/web/template.html', 'utf8')
  const htmlStart = performance.now()
  const htmlBytes = Buffer.byteLength(injectReport(template, report))
  const htmlInjectionMs = performance.now() - htmlStart
  /** @param {unknown} value */
  const bytes = value => Buffer.byteLength(JSON.stringify(value))
  const drilldownBytes = bytes(report.snapshots.map(s => s.drilldown))
  const commitsBytes = bytes(report.commits)
  const coverage = Object.fromEntries(['complete','partial','timeout','skipped','invalidated'].map(s => [s, report.attribution.filter(a => a.status === s).length]))
  const total = metrics.reusedFiles + metrics.blameCalls
  console.log(JSON.stringify({
    repository: report.repository.name, ...report.summary, slices: report.snapshots.length,
    ...metrics, reuseRate: total ? metrics.reusedFiles / total : null,
    sampledNodeAndGitPeakMiB: sampledPeakMiB || null,
    nodePeakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
    reportBytes, htmlBytes, reportSerializationMs, htmlInjectionMs,
    drilldownBytes, drilldownRatio: drilldownBytes / reportBytes,
    commitsBytes, commitsRatio: commitsBytes / reportBytes,
    events: report.events.reduce((n,e) => n+e.length,0), states: report.states.length,
    excluded: report.excluded,
    attributionReads: { enumerated: report.attribution.reduce((n,a) => n+a.enumerated,0), processed: report.attribution.reduce((n,a) => n+a.processed,0), eligible: report.attribution.reduce((n,a) => n+a.eligible,0) },
    coverage,
    rssNote: 'Linux RSS sampling may miss short-lived Git subprocesses; this is a sampled lower bound.',
    timingNote: 'analysisMs includes excludedMs and attributionMs; hot-cache phase timings are zero.'
  }, null, 2))
}

try {
  if (argv[0] === '--fixture') {
    const { withRepo, benchmarkHistory } = await import('../tests/fixtures/repository.js')
    await withRepo(benchmarkHistory(), async path => {
      const params = [path, ...argv.slice(1)]
      await measure(params)
      if (!params.includes('--no-cache')) await measure(params)
    })
  } else await measure(argv)
} catch (error) { fail(error) }
