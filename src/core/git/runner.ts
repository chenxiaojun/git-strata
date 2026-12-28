import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { dirname, basename } from 'node:path'

export class GitError extends Error {
  constructor(public code: number | null, message: string) { super(message) }
}

const environment = {
  PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
  HOME: process.env.HOME, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0',
  GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0',
  GIT_LITERAL_PATHSPECS: '1', GIT_NO_REPLACE_OBJECTS: '1'
}

async function* execute(cwd: string, args: string[], input: string, signal?: AbortSignal) {
  signal?.throwIfAborted()
  // Git 2.34 仍会先打开已配置的文件，需在 blame 解析参数时清空列表。
  if (args[0] === 'blame') args = ['blame', '--no-ignore-revs-file', ...args.slice(1)]
  const proc = spawn('git', ['--no-pager', '-c', 'core.fsmonitor=false',
    '-c', 'color.ui=false', '-c', 'maintenance.auto=false', '-c', 'log.showSignature=false',
    '-c', 'blame.ignoreRevsFile=', ...args],
    { cwd, env: environment, signal })
  const exit = once(proc, 'close').catch(error => [error])
  let error = ''
  proc.stderr.on('data', data => { if (error.length < 4096) error += data })
  proc.stdin.on('error', (err: NodeJS.ErrnoException) => { if (err.code !== 'EPIPE') proc.kill() })
  proc.stdin.end(input)
  try {
    for await (const chunk of proc.stdout) yield chunk as Buffer
    const [code] = await exit
    signal?.throwIfAborted()
    if (code instanceof Error) throw code
    if (code !== 0) throw new GitError(code, error.trim() || `git ${args[0]} 失败`)
  } finally {
    if (proc.exitCode === null && !proc.killed) proc.kill()
    await exit
  }
}

export class Git {
  calls = 0
  active = 0
  peak = 0
  constructor(public cwd: string, public signal?: AbortSignal) {}

  async *stream(args: string[], input = '') {
    this.calls++
    this.peak = Math.max(this.peak, ++this.active)
    try { yield* execute(this.cwd, args, input, this.signal) }
    finally { this.active-- }
  }

  async text(...args: string[]) {
    const chunks = []
    for await (const chunk of this.stream(args)) chunks.push(chunk)
    return Buffer.concat(chunks).toString().replace(/\n$/, '')
  }

  async *records(args: string[], separator = '\0') {
    let tail = Buffer.alloc(0)
    for await (const chunk of this.stream(args)) {
      const data = Buffer.concat([tail, chunk])
      let start = 0
      for (let end; (end = data.indexOf(separator, start)) >= 0; start = end + 1)
        yield data.toString('utf8', start, end)
      tail = data.subarray(start)
    }
    if (tail.length) yield tail.toString()
  }
}

// 仅供隔离测试数据构造，真实分析流程不调用。
export async function fixtureGit(dir: string, args: string[], input = '') {
  if (dirname(dir) !== tmpdir() || !basename(dir).startsWith('git-strata-test-'))
    throw new Error('测试仓库必须位于系统临时目录')
  for await (const _ of execute(dir, args, input)) { /* 消费输出 */ }
}
