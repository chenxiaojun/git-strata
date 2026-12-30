import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { StrataReport } from '../shared/schema.js'

export const schemaVersion = 3
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export function cacheDirectory(root: string) {
  return join(tmpdir(), 'git-strata-cache', digest(root))
}

export function cache(root: string, sha: string, slices: number, boundary: string, exclude: string[] = [], ignore: string[] | null = null, include: string[] = []) {
  const repoHash = digest(root)
  const dir = join(cacheDirectory(root), sha, String(slices))
  const optionsDigest = digest(JSON.stringify([exclude, ignore, include]))
  const file = join(dir, 'report-v' + schemaVersion + '-' + optionsDigest + '.json')
  const metadata = {
    schemaVersion, optionsDigest, algorithmVersion: 3, filterVersion: 4, shallowBoundary: digest(boundary),
    repoHash, resolvedSha: sha, requestedSlices: slices
  }
  return {
    file,
    async read(): Promise<StrataReport | undefined> {
      try {
        const data = JSON.parse(await readFile(file, 'utf8'))
        if (Object.entries(metadata).some(([k, v]) => data[k] !== v)) return
        if (data.checksum !== digest(JSON.stringify(data.report))) return
        if (!Array.isArray(data.report.modifications)) return
        if (data.report.schemaVersion !== schemaVersion || data.report.repository.headSha !== sha) return
        return data.report
      } catch { return }
    },
    async write(report: StrataReport, signal?: AbortSignal) {
      const pending = join(dir, randomUUID() + '.tmp')
      try {
        signal?.throwIfAborted()
        await mkdir(dir, { recursive: true, mode: 0o700 })
        const checksum = digest(JSON.stringify(report))
        await writeFile(pending, JSON.stringify({ ...metadata, report, checksum }),
          { mode: 0o600, flag: 'wx', signal })
        signal?.throwIfAborted()
        await rename(pending, file)
      } catch {
        await unlink(pending).catch(() => {})
        signal?.throwIfAborted()
        report.warnings.push('缓存写入失败')
      }
    }
  }
}
