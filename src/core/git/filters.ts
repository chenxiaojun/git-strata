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
