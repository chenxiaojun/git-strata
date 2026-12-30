import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { test as base, expect } from '@playwright/test'
import { withRepo, type Revision } from '../fixtures/repository.js'

export const subject = '</script><script>window.injected=true</script>'
const revisions = Array.from({ length: 7 }, (_, i) => ({
  files: { 'lib/rock.ts': 'base\n'.repeat(1000) + (i === 0 ? '' : (i + '\n').repeat(1000)) },
  subject: i === 1 ? subject : 'change ' + i,
  year: 2020
}))

export const test = base.extend<{ offlineUrl: string; sample: { history: Revision[]; layers: number } }>({
  sample: [{ history: revisions, layers: 1 }, { option: true }],
  offlineUrl: async ({ page, context, sample }, use, info) => {
    const target = info.outputPath('fixture.html')
    await withRepo(sample.history, async path => {
      await promisify(execFile)(process.execPath, ['dist/cli/index.js', path, '--no-cache', '--out', target])
    })
    await context.setOffline(true)
    const requests: string[] = []
    const errors: string[] = []
    page.on('request', req => {
      if (!req.isNavigationRequest() && !/^(data:|blob:)/.test(req.url())) requests.push(req.url())
    })
    page.on('pageerror', err => errors.push(err.message))
    const url = pathToFileURL(target).href
    await page.goto(url)
    await expect(page.locator('.sheet')).toBeVisible()
    await expect(page.locator('.layer')).toHaveCount(sample.layers)
    await use(url)
    expect(errors).toEqual([])
    expect(requests).toEqual([])
  }
})

export { expect }

// 确定性 10,000 路径 × 36 片，所有片均有更新；无真实仓库数据。
export async function performanceReport() {
  const { normal } = await import('../fixtures/report.js')
  const { project } = await import('../../src/shared/projection.js')
  const commits = Array.from({ length: 36 }, (_,i) => ({ sha: i.toString(16).padStart(40,'0'), authorYear: 2020, committedAt: 1577836800+i*86400*30, subject: 'synthetic '+i, merge: false }))
  return project({ ...normal, repository: { name: 'synthetic-10k', branch: 'main', headSha: commits[35].sha, shallow: false },
    commits, snapshots: commits.map(c => ({ sha: c.sha, timestamp: c.committedAt, effectiveTime: c.committedAt, totalLines: 0, fileCount: 0, cohortLines: {}, drilldown: {} })),
    paths: Array.from({ length: 10000 }, (_,i) => `src/group-${Math.floor(i/100)}/file-${i}.ts`),
    states: Array.from({ length: 36 }, (_,i) => ({ lines: { 2020: 10+i }, origins: [i] })),
    events: Array.from({ length: 10000 }, () => commits.map((_,i) => [i,i] as [number,number])),
    intervals: commits.slice(1).map((_,i) => [i+1]), attribution: [], noise: [], excluded: [], hotspots: [],
    summary: { commitCount: 36, fileCount: 10000, totalLines: 0, dateRange: [commits[0].committedAt, commits[35].committedAt] }
  })
}
