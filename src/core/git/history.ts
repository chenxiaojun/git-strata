import type { Commit } from '../../shared/schema.js'
import type { Git } from './runner.js'

export const year = (seconds: number) => new Date(seconds * 1000).getUTCFullYear()
export const diffFlags = ['--no-ext-diff', '--no-textconv']

export async function history(git: Git, sha: string) {
  const commits: Commit[] = []
  const main: Commit[] = []
  const parents = new Map<string, string[]>()
  let next = sha
  // 拓扑逆序保证子节点先于父节点读入，保留旁支元数据供钻探。
  for await (const line of git.records(['log', '--encoding=UTF-8', '--topo-order', '--no-notes',
    '--format=%H %P%x09%at%x09%ct%x09%s', sha, '--'], '\n')) {
    const [refs, author, time, ...title] = line.split('\t')
    const [id, ...ancestors] = refs.trim().split(' ')
    if (ancestors.length > 1) parents.set(id, ancestors)
    const commit = { sha: id, merge: ancestors.length > 1, authoredAt: +author, authorYear: year(+author), committedAt: +time, subject: title.join('\t') }
    commits.push(commit)
    if (id === next) {
      main.push(commit)
      next = ancestors[0]
    }
  }
  return { parents, commits: commits.reverse(), main: main.reverse() }
}

export interface Change {
  path: string
  oldPath?: string
  status: string
  similarity?: number
  oldMode: string
  mode: string
  blob: string
}

export async function* changes(git: Git, sha: string) {
  const records = git.records(['log', '--encoding=UTF-8', '--first-parent', '--reverse', '--diff-merges=first-parent',
    '--root', '--raw', '-z', '--no-abbrev', '--no-notes', '-M', ...diffFlags, '--format=@%H', sha, '--'])
  let id = ''
  let files: Change[] = []
  for await (const raw of records) {
    const field = raw.trimStart()
    if (!field) continue
    if (field.startsWith('@')) {
      if (id) yield { id, files }
      id = field.slice(1)
      files = []
      continue
    }
    const [oldMode, mode, , blob, kind] = field.slice(1).split(' ')
    const status = kind[0]
    const oldPath = status === 'R' ? (await records.next()).value : undefined
    const path = (await records.next()).value
    if (typeof path !== 'string') throw new Error('Git 变更记录不完整')
    files.push({ path, oldPath: oldPath || undefined, status, oldMode, mode, blob, similarity: +kind.slice(1) })
  }
  if (id) yield { id, files }
}
