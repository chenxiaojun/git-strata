import { readFileSync } from 'node:fs'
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
  const { report, metrics } = await run(params, true).finally(() => clearInterval(timer))
  if (timer) poll()
  const total = metrics.reusedFiles + metrics.blameCalls
  console.log(JSON.stringify({
    repository: report.repository.name, ...report.summary, slices: report.snapshots.length,
    ...metrics, reuseRate: total ? metrics.reusedFiles / total : null,
    sampledNodeAndGitPeakMiB: sampledPeakMiB || null,
    nodePeakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
    reportBytes: Buffer.byteLength(JSON.stringify(report))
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
