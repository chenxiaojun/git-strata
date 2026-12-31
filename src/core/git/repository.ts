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
  const qualified = branch.startsWith('refs/heads/') || branch.startsWith('refs/remotes/')
  const ref = branch === 'HEAD' || qualified ? branch : 'refs/heads/' + branch
  if (branch !== 'HEAD' && await optional(git, 'check-ref-format', ref) === null)
    throw new Error(`分支名无效：${branch}`)
  const resolveCommit = (target: string) => optional(git, 'rev-parse', '--verify', '--quiet', '--end-of-options', target + '^{commit}')
  let headSha = await resolveCommit(ref)
  if (!headSha && branch !== 'HEAD' && !qualified) headSha = await resolveCommit('refs/remotes/' + branch)
  const name = branch === 'HEAD' ? (await optional(git, 'symbolic-ref', '-q', 'HEAD'))?.replace(/^refs\/heads\//, '') : branch
  if (!headSha && (branch !== 'HEAD' || !name)) throw new Error(`分支不存在：${branch}`)
  return { boundary, info: { name: basename(root), branch: name ?? 'HEAD', headSha, shallow } }
}

// 只列举本地已有的引用，忽略 origin/HEAD 等符号别名。
export async function branches(git: Git) {
  const { info } = await repository(git, 'HEAD')
  const names = [info.branch]
  const locals = new Set<string>()
  const refs = await git.text('for-each-ref', '--sort=refname', '--format=%(refname)%09%(symref)', 'refs/heads', 'refs/remotes')
  for (const row of refs.split('\n')) {
    const [ref, alias] = row.split('\t')
    if (!ref || alias) continue
    const name = ref.split('/').slice(2).join('/')
    if (ref.startsWith('refs/heads/')) {
      locals.add(name)
      if (name !== info.branch) names.push(name)
    } else names.push(locals.has(name) ? ref : name)
  }
  return names
}
