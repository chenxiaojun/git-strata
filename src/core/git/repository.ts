import { readFile, stat } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { Git, GitError } from './runner.js'

// 部分 Git 查询以 1 表示没有匹配项，其他错误必须向上传递。
async function optional(git: Git, ...args: string[]) {
  try { return await git.text(...args) }
  catch (error) {
    if (error instanceof GitError && error.code === 1) return null
    throw error
  }
}

export async function repository(git: Git, branch: string) {
  const dir = await stat(git.cwd).catch(error => {
    if (error.code === 'ENOENT') throw new Error(`仓库路径不存在：${git.cwd}`)
    throw error
  })
  if (!dir.isDirectory()) throw new Error(`仓库路径不是目录：${git.cwd}`)
  const root = await git.text('rev-parse', '--show-toplevel').catch(error => {
    if (error instanceof GitError) throw new Error('目标目录不是 Git 工作仓库')
    throw error
  })
  git.cwd = root
  // 旧版 Git 未必支持 GIT_NO_LAZY_FETCH。避免缺失对象触发隐式 fetch。
  const partial = await optional(git, 'config', '--name-only', '--get-regexp',
    '^(extensions\\.partialclone|remote\\..*\\.promisor)$')
  if (partial) throw new Error('检测到部分克隆，请使用对象完整的本地仓库以避免自动下载')

  const shallow = await git.text('rev-parse', '--is-shallow-repository') === 'true'
  const boundary = shallow
    ? await readFile(resolve(root, await git.text('rev-parse', '--git-path', 'shallow')), 'utf8') : ''
  const ref = branch === 'HEAD' ? branch : 'refs/heads/' + branch
  if (branch !== 'HEAD' && await optional(git, 'check-ref-format', ref) === null)
    throw new Error(`分支名无效：${branch}`)
  const headSha = await optional(git, 'rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}')
  const name = branch === 'HEAD' ? await optional(git, 'symbolic-ref', '--short', '-q', 'HEAD') : branch
  if (!headSha && (branch !== 'HEAD' || !name)) throw new Error(`分支不存在：${branch}`)
  return { boundary, info: { name: basename(root), branch: name ?? 'HEAD', headSha, shallow } }
}
