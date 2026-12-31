import { createInterface } from 'node:readline'
import { branches } from '../core/git/repository.js'
import { Git } from '../core/git/runner.js'

export async function pickBranch(path: string, signal: AbortSignal) {
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new Error('--pick-branch 需要交互式终端 (TTY)，请改用 --branch <name>')

  const names = await branches(new Git(path, signal))
  names.forEach((name, i) => console.error(`${i === 0 ? '*' : ' '} ${i + 1}. ${name}`))
  const input = createInterface({ input: process.stdin, terminal: false, signal })
  try {
    process.stderr.write('请选择分支编号：')
    for await (const line of input) {
      const answer = line.trim()
      // 当前分支按 HEAD 解析，兼容尚无首次提交的仓库。
      if (answer === '1') return 'HEAD'
      if (/^[1-9]\d*$/.test(answer) && Number(answer) <= names.length) return names[Number(answer) - 1]
      process.stderr.write(`请输入 1–${names.length} 之间的编号：`)
    }
    signal.throwIfAborted()
    throw new Error('未选择分支')
  } finally { input.close() }
}
