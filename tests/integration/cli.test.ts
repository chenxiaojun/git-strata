import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'
import { serve } from '../../src/server/index.js'
import { project } from '../../src/shared/projection.js'
import { pathPattern } from '../../src/shared/exclusions.js'
import { cli, jsonReport } from '../fixtures/cli.js'
import { withRepo } from '../fixtures/repository.js'

test.each(['-h', '--help', '-v', '--version'])('%s 在空目录中退出 0，且不分析、不写文件或缓存', async flag => {
  const path = await mkdtemp(join(tmpdir(), 'git-strata-test-'))
  const { version } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  try {
    // 只允许读取：任何 Git 子进程、导出或缓存写入都会使测试失败。
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [
      '--experimental-permission', '--allow-fs-read=*', '--disable-warning=ExperimentalWarning',
      fileURLToPath(new URL('../../dist/cli/index.js', import.meta.url)),
      flag, '--json', '--out', 'report.html'
    ], { cwd: path, timeout: 8000 })
    expect(stderr).toBe('')
    if (flag === '-h' || flag === '--help') {
      expect(stdout).toContain('Usage: git-strata [path] [options]')
      for (const option of ['-h, --help', '-v, --version', '--branch', '--pick-branch', '--slices', '--jobs', '--no-incremental', '--include', '--exclude',
        '--respect-ignore-revs', '--no-cache', '--no-open', '--verbose', '--port', '--out', '--json', '-f, --force'])
        expect(stdout).toContain(option)
      expect(stdout).toContain('default: HEAD')
      expect(stdout).toContain('default: 36')
      expect(stdout).toContain('Examples:')
    } else expect(stdout).toBe(version + '\n')
    expect(await readdir(path)).toEqual([])
  } finally { await rm(path, { recursive: true, force: true }) }
})

function fails(args: string[], message: string, nodeArgs?: string[]) {
  return expect(cli([...args, '--no-open', '--no-cache'], nodeArgs)).rejects.toMatchObject({
    code: 1, stdout: '', stderr: expect.stringContaining(message)
  })
}

test('交互分支与显式分支互斥，包括显式 HEAD', async () => {
  await fails(['--pick-branch', '--branch', 'main'], '--pick-branch 与 --branch 不能同时使用')
  await fails(['--branch=HEAD', '--pick-branch'], '--pick-branch 与 --branch 不能同时使用')
})

test('无 TTY 时立即退出并提示显式指定分支', async () => {
  await fails(['--pick-branch'], '--branch <name>')
  await fails(['--pick-branch', '--json'], 'TTY')
})

test('默认不等待输入，提示实际分析分支，JSON 不混入分支提示', async () => {
  await withRepo([{ files: { a: 'main' } }, { branch: 'side', from: 1, files: { a: 'side' } }], async path => {
    for (const name of ['main', 'side']) {
      const args = name === 'main' ? [] : ['--branch', name]
      const target = join(path, name + '.html')
      const { stdout, stderr } = await cli([path, ...args, '--out', target, '--no-cache'])
      expect(stdout.trim()).toBe('已导出 ' + target)
      expect(stderr.split('\n').filter(s => s.startsWith('Branch:'))).toEqual([
        'Branch: ' + name + ' (use --branch <name> or --pick-branch to switch)'
      ])
    }
    const { stdout, stderr } = await cli([path, '--json', '--no-cache'])
    expect(JSON.parse(stdout).repository.branch).toBe('main')
    expect(stderr).not.toContain('Branch:')
  })
})

test('目录和分支错误明确指出原因并退出 1', async () => {
  await fails([tmpdir()], '不是 Git')
  await withRepo([], async path => {
    await fails([join(path, '不存在')], '路径不存在')
    await fails([path, '--branch', 'missing'], '分支不存在：missing')
    await fails([path, '--branch', 'main~1'], '分支名无效')
  })
})

test('拒绝非正整数和超出安全范围的切片数', async () => {
  for (const value of ['0', '-2', '1.5', 'abc', '9007199254740992'])
    await fails(['--slices=' + value], '--slices 需要正整数')
})

test('指定端口冲突时不改用随机端口', async () => {
  await withRepo([], async path => {
    const { server, url } = await serve('occupied')
    const port = new URL(url).port
    try {
      await fails([path, '--port', port], `端口 ${port} 已被占用`)
    } finally { server.close() }
  })
})

test('区分输出目录不存在和无法写入，即使测试以 root 运行', async () => {
  await withRepo([], async path => {
    await fails([path, '--out', join(path, 'missing', 'a.html')], '无法访问输出目录')
    // Node 子进程可读且可调用 Git，但没有文件写权限。
    await fails([path, '--out', join(path, '报告.html')], '输出目录写入权限',
      ['--experimental-permission', '--allow-fs-read=*', '--allow-child-process'])
  })
})

test('重复排除，冷/热末片和峰值统计走 stderr，JSON 无杂项',async()=>{
  await withRepo([
    {files:{'.helm/cache/i.yaml':'1\n2\n','generated/a':'three','ok.json':'{}','ok.yaml':'a'}},
    {files:{'.helm/cache/i.yaml':null}}
  ],async path=>{
    for(let i=0;i<2;i++){
      const {stdout,stderr}=await cli([path,'--json','--verbose','--exclude','generated/**','--exclude','generated/a','--respect-ignore-revs'])
      const report=JSON.parse(stdout)
      expect(report.schemaVersion).toBe(3)
      expect(report.paths).toEqual(['ok.json','ok.yaml'])
      expect(report.summary.totalLines).toBe(2)
      expect(stderr).toContain('自定义 1 个文件，1 行')
      expect(stderr).toContain('采样峰值：3 行，切片 1')
      expect(stderr).toContain('已请求，未应用')
    }
    const { stderr } = await cli([path,'--json','--exclude','generated/**','--respect-ignore-revs'])
    expect(stderr).not.toMatch(/末片排除|采样峰值|已观测下界/)
    expect(stderr).toContain('已请求，未应用')
    await fails([path,'--exclude','../bad'],'--exclude')
  })
})

test('打包 CLI 重复排除与离线报告投影逐片同值，目录和字面特殊文件不多扣',async()=>{
  const name = "lib/[*]? 'a\n.ts"
  await withRepo([
    {year:2018,files:{[name]:'old','lib/keep':'a','gen/data':'1'}},
    {year:2020,files:{'lib/keep':'a\n'+'b\n'.repeat(3000),'gen/data':'2'}}
  ],async path=>{
    const rules = [pathPattern(name),pathPattern('gen',true),'gen/data']
    const report = await jsonReport(path)
    const projected = project(report,rules)
    const rerun = await jsonReport(path,...rules.map(value=>'--exclude='+value))
    expect(rerun.paths).toEqual(['lib/keep'])
    expect(projected.snapshots).toEqual(rerun.snapshots)
    expect(projected.faults).toEqual(rerun.faults)
    expect(projected.summary).toEqual(rerun.summary)
  })
})

test('include 多路径并集与 exclude 叠加，范围外改名不残留，缓存隔离', async () => {
  await withRepo([
    { files: { 'src/a': 'one', 'src/tmp': 'tmp', 'src2/x': 'outside', readme: 'doc', '.cache/x': 'noise' } },
    { files: { 'src/a': null, 'outside/a': 'one', 'src/b': 'two' } }
  ], async path => {
    const args = ['--exclude', 'src/tmp']
    const all = await jsonReport(path, ...args)
    const scoped = await jsonReport(path, ...args, '--include', 'src/', '--include', 'readme')
    expect(scoped.analysis.include).toEqual(['readme','src/'])
    expect([...scoped.paths].sort()).toEqual(['readme','src/a','src/b'])
    expect(scoped.snapshots.map(s => s.totalLines)).toEqual([2,2])
    expect(scoped.excluded[0].cache.files).toBe(0)
    expect(scoped.excluded[0].custom.files).toBe(1)
    expect((await jsonReport(path, ...args, '--include', 'src')).summary.totalLines).toBe(1)
    expect(await jsonReport(path, ...args)).toEqual(all)
    for (const invalid of ['../src', '/tmp', '']) await fails([path,'--include',invalid], '--include')
  })
})

test('限定范围后跨提交采样的断层和缓存均不包含无关标题', async () => {
  await withRepo([
    { files: { 'src/a': 'one' } },
    { files: { outside: 'ignored' }, subject: 'unrelated title' },
    { files: { 'src/a': 'one\n'.repeat(3000) } }
  ], async path => {
    const args = ['--include', 'src/', '--slices', '2']
    const report = await jsonReport(path, ...args)
    expect(report.summary.commitCount).toBe(2)
    expect(report.faults[0].commits.map(id => report.commits[id].subject)).toEqual(['revision 3'])
    expect(JSON.stringify(report)).not.toContain('unrelated title')
    expect(await jsonReport(path, ...args)).toEqual(report)
  })
})

test('--jobs 校验正整数，--no-incremental 与不同并发输出一致', async () => {
  for (const value of ['0', '-1', '1.5', 'abc', '9007199254740992'])
    await fails(['--jobs=' + value], '--jobs 需要正整数')
  await withRepo([
    { year: 2018, files: { a: 'old\nkeep\n', b: '' } },
    { year: 2020, files: { a: 'new\nkeep\n' } }
  ], async path => {
    const run = (flags: string[]) => cli([path, '--json', '--no-cache', ...flags])
    const incremental = await run(['--jobs', '2'])
    const full = await run(['--jobs', '1', '--no-incremental'])
    expect(JSON.parse(incremental.stdout)).toEqual(JSON.parse(full.stdout))
  })
})
