const lockfiles = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'Cargo.lock',
  'go.sum', 'composer.lock', 'Gemfile.lock', 'poetry.lock', 'npm-shrinkwrap.json', 'bun.lock'])

export function category(path: string, mode: string, exclude?: (path: string) => boolean) {
  if (!mode.startsWith('100')) return 'other'
  if (/(^|\/)(node_modules|vendor|build|dist)\//.test(path)
    || /\.(min\.js|map)$/.test(path) || lockfiles.has(path.split('/').at(-1)!)) return 'baseline'
  if (/(^|\/)(\.cache|\.helm\/(?:.*\/)?cache)\//s.test(path)) return 'cache'
  return exclude?.(path) ? 'custom' : 'included'
}

export function included(path: string, mode: string) {
  return category(path, mode) === 'included'
}

// 相对路径按段匹配。尾斜杠限定目录，避免误选其他切片中的同名文件。
export function inclusion(paths: string[]) {
  const rules = paths.map(input => {
    const path = input.replace(/^\.\//, '')
    const base = path.replace(/\/$/, '')
    if (/^[a-z]:|\\/i.test(path) || base.split('/').some(s => !s || s === '.' || s === '..'))
      throw new Error('--include 需要仓库相对文件或目录路径')
    return { path, prefix: base + '/' }
  })
  return (file: string) => !rules.length || rules.some(r => file === r.path || file.startsWith(r.prefix))
}
