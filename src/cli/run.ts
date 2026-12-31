import { readFile } from 'node:fs/promises'
import { originTemplate } from '../core/git/remote.js'
import { args, help } from './args.js'
import { pickBranch } from './pick-branch.js'
import { progress } from './progress.js'
import { analyze } from '../core/analyzer.js'

export async function run(argv: string[], bench = false) {
  const options = args(argv)
  if (options.help) {
    process.stdout.write(help)
    return
  }
  if (options.version) {
    const { version } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
    console.log(version)
    return
  }
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  try {
    if (options.pickBranch) options.branch = await pickBranch(options.path, controller.signal)
    const result = await analyze({
      ...options, signal: controller.signal, progress: bench ? undefined : progress,
      onBranch: bench || options.json ? undefined : name =>
        console.error(`Branch: ${name} (use --branch <name> or --pick-branch to switch)`)
    })
    // 远端可独立于 HEAD 变化，解析结果不写入分析缓存。
    if (!bench) {
      const remote = options.remoteUrl ?? await originTemplate(options.path, controller.signal)
      if (remote) result.report.repository.remoteUrl = remote
    }
    if (!bench && process.stderr.isTTY) process.stderr.write('\n')
    const { excluded, analysis } = result.report
    if (!bench && options.verbose && excluded.length) {
      const last = excluded.at(-1)!
      const lines = (s: typeof last) => s.cache.lines + s.custom.lines
      const peak = excluded.reduce((best, s, i) => lines(s) > lines(excluded[best]) ? i : best, 0)
      const unknown = excluded.some(s => s.cache.unknown || s.custom.unknown)
      const describe = (c: typeof last.cache) => c.files + ' 个文件，' +
        (c.unknown ? '至少 ' : '') + c.lines + ' 行（其中二进制 ' + c.binary + '，未统计 ' + c.unknown + '）'
      console.error('末片排除：原规则 ' + last.baseline + ' 个文件（行数未统计），新增缓存 ' +
        describe(last.cache) + '，自定义 ' + describe(last.custom))
      if (excluded.length > 1) console.error('新增规则排除行数' + (unknown ? '已观测下界' : '采样峰值') +
        '：' + lines(excluded[peak]) + ' 行，切片 ' + (peak+1))
    }
    if (!bench && analysis.ignoreRevs.count) console.error('已应用忽略修订：' + analysis.ignoreRevs.count + ' 条')
    for (const warning of result.report.warnings) console.error(warning)
    return { ...result, options }
  } finally { process.off('SIGINT', stop) }
}

export function fail(error: unknown) {
  if (error instanceof Error && error.name === 'AbortError') {
    process.exitCode = 130
    console.error('分析已取消')
  } else {
    process.exitCode = 1
    console.error(error instanceof Error ? error.message : error)
  }
}
