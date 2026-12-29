import { expect, test } from 'vitest'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { analyze } from '../../src/core/analyzer.js'
import { Git, fixtureGit } from '../../src/core/git/runner.js'
import { ignoreRevs, withIgnoreArgs } from '../../src/core/git/ignore-revs.js'
import { options, withRepo } from '../fixtures/repository.js'

test('仅使用所选分支已提交列表，配置多值、空值重置和缓存按有效集合隔离',async()=>{
  await withRepo([{year:2018,files:{a:'const a = 1\n'}},{year:2021,files:{a:'const a = 2\n'}}],async path=>{
    const git = new Git(path)
    const sha = await git.text('rev-parse','HEAD')
    const config = (value:string) => fixtureGit(path,['config','--local','--add','blame.ignoreRevsFile',value])
    await fixtureGit(path,['fast-import','--quiet'],
      'commit refs/heads/side\ncommitter B <b@example.test> 1640995200 +0000\ndata 4\nlist\nfrom '+sha+
      '\nM 100644 inline ignored\ndata 40\n'+sha+'\nM 120000 inline link\ndata 7\nignored\n\ndone\n')
    await writeFile(join(path,'ignored'),'not a valid revision')
    const opts = {...options(path),branch:'side',cache:true,respectIgnoreRevs:true,exclude:['ignored']}
    const off = await analyze({...opts,respectIgnoreRevs:false})
    expect(off.report.snapshots.at(-1)!.cohortLines).toEqual({2021:1})
    const unconfigured = await analyze(opts)
    expect(unconfigured.report.warnings).toContain('忽略修订已请求，未应用（未配置或列表为空）')
    await config('missing')
    await expect(analyze(opts)).rejects.toThrow('列表无效')
    await config('')
    await config('ignored')
    const on = await analyze(opts)
    expect(on.metrics.cacheHit).toBe(false)
    expect(on.report.analysis.ignoreRevs).toEqual({requested:true,count:1})
    expect(on.report.snapshots.at(-1)!.cohortLines).toEqual({2018:1})
    expect(on.report.summary.totalLines).toBe(off.report.summary.totalLines)
    await config('ignored')
    expect((await analyze(opts)).metrics.cacheHit).toBe(true)
    await expect(analyze({...opts,branch:'main'})).rejects.toThrow('列表无效')
    await config('')
    expect((await analyze(opts)).report).toEqual(unconfigured.report)
    const side = await git.text('rev-parse','side')
    for (const item of ['../external','/outside','link','a']) {
      await config('')
      await config(item)
      await expect(ignoreRevs(git,side)).rejects.toThrow(/^忽略修订列表无效，请检查目标提交中的普通文件、完整提交 ID 和大小限制$/)
    }
    await withIgnoreArgs(Array(129).fill(sha),async args=>{
      expect(args[0]).toBe('--ignore-revs-file')
      const output = await git.text('blame',...args,'--incremental','--no-ext-diff','--no-textconv',sha,'--','a')
      expect(output.startsWith(off.report.commits[0].sha)).toBe(true)
    })
  })
})
