import { args } from './args.js'
import { progress } from './progress.js'
import { analyze } from '../core/analyzer.js'

export async function run(argv: string[], bench = false) {
  const options = args(argv)
  if (options.out !== undefined || options.port || !options.open)
    throw new Error('当前阶段仅支持分析，尚未开放 HTML 导出或 HTTP 服务')
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  try {
    const result = await analyze({ ...options, signal: controller.signal, progress: bench ? undefined : progress })
    if (!bench && process.stderr.isTTY) process.stderr.write('\n')
    for (const warning of result.report.warnings) console.error(warning)
    return result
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
