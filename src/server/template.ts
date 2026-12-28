import { readFile, writeFile, realpath } from 'node:fs/promises'
import { join, dirname, basename, sep } from 'node:path'
import { constants } from 'node:fs'
import { injectReport } from '../shared/html.js'
import type { StrataReport } from '../shared/schema.js'

export async function render(report: StrataReport) {
  const url = new URL('../../dist/web/template.html', import.meta.url)
  return injectReport(await readFile(url, 'utf8'), report)
}

export async function saveHtml(path: string, html: string, force: boolean) {
  const parent = await realpath(dirname(path)).catch(error => {
    throw new Error(`无法访问输出目录 ${dirname(path)}（${error.code}），请检查目录是否存在及访问权限`)
  })
  if (!/\.html$/i.test(path) || parent.split(sep).includes('.git'))
    throw new Error('请指定 Git 元数据目录之外的 .html 文件')
  const target = join(parent, basename(path))
  const flags = constants.O_WRONLY | constants.O_CREAT | (force ? constants.O_TRUNC | constants.O_NOFOLLOW : constants.O_EXCL)
  try {
    await writeFile(target, html, { flag: flags, mode: 0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new Error(`文件已存在：${path}。如需覆盖，请使用 --force 或 -f`)
    throw new Error(`无法写入 ${path}（${(error as NodeJS.ErrnoException).code}），请检查输出目录写入权限和磁盘空间`)
  }
}
