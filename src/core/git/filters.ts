const lockfiles = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'Cargo.lock',
  'go.sum', 'composer.lock', 'Gemfile.lock', 'poetry.lock', 'npm-shrinkwrap.json', 'bun.lock'])

export function included(path: string, mode: string) {
  return mode.startsWith('100') && !/(^|\/)(node_modules|vendor|build|dist)\//.test(path)
    && !/\.(min\.js|map)$/.test(path) && !lockfiles.has(path.split('/').at(-1)!)
}
