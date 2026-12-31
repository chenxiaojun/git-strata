export type Dimension = 'year' | 'directory' | 'language'
export type GroupDimension = Exclude<Dimension, 'year'>
export type GroupScope = { dimension: GroupDimension; nested: boolean; top: string[] }
export type Groups = GroupScope & { keys: string[]; lines: number[][] }

const languages = new Map<string, string>()
for (const [name, extensions] of Object.entries({
  TypeScript: 'ts tsx mts cts', JavaScript: 'js jsx mjs cjs', Vue: 'vue', Svelte: 'svelte',
  Python: 'py pyw pyi', Ruby: 'rb', PHP: 'php', Java: 'java', Kotlin: 'kt kts', Scala: 'scala',
  C: 'c h', 'C++': 'cc cpp cxx hpp hxx hh', 'C#': 'cs', 'F#': 'fs fsx', 'Objective-C': 'm mm',
  Go: 'go', Rust: 'rs', Swift: 'swift', Dart: 'dart', Zig: 'zig', Lua: 'lua', Tcl: 'tcl', Perl: 'pl pm',
  R: 'r', Julia: 'jl', Haskell: 'hs', Elixir: 'ex exs', Erlang: 'erl', Clojure: 'clj cljs',
  Shell: 'sh bash zsh fish', PowerShell: 'ps1 psm1', SQL: 'sql', HTML: 'html htm',
  CSS: 'css', SCSS: 'scss', Sass: 'sass', Less: 'less', Markdown: 'md markdown mdx',
  JSON: 'json jsonc jsonl', YAML: 'yaml yml', TOML: 'toml', XML: 'xml', SVG: 'svg',
  Build: 'mk mak cmake in ac am m4 dockerfile gradle vcxproj csproj sln',
  Config: 'conf cfg ini env properties gitignore gitattributes editorconfig dockerignore npmignore',
  Text: 'txt rst',
  GraphQL: 'graphql gql', Protobuf: 'proto', Terraform: 'tf', TeX: 'tex'
})) for (const ext of extensions.split(' ')) languages.set(ext, name)

export function languageOf(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  if (/^(?:gnumakefile|makefile|dockerfile|configure|cmakelists\.txt|build|workspace)$/.test(name)
    || /^(?:dockerfile|makefile)\./.test(name) || name.endsWith('.gradle.kts')) return 'Build'
  if (/^(?:readme|license|licence|copying|authors|notice|changelog)$/.test(name)) return 'Text'
  if (name.startsWith('.env.')) return 'Config'
  const dot = name.lastIndexOf('.')
  if (dot < 0) return ''
  const language = languages.get(name.slice(dot + 1))
  return dot > 0 || language === 'Config' ? language ?? '' : ''
}

// 未识别后缀仅用于拆解“其他”，不参与独立图层排名。
export function languageMember(path: string) {
  return languageOf(path) || path.match(/[^/.](\.[a-z0-9_+-]{1,24})$/i)?.[1].toLowerCase() || ''
}

export function otherLeaders(counts: Map<string, number>, top: string[]) {
  return [...counts].filter(([key]) => !top.includes(key))
    .sort(([a,x],[b,y]) => y - x || (a < b ? -1 : 1)).slice(0,3)
}

export function directoryOf(path: string, nested = false) {
  const first = path.indexOf('/')
  if (first < 0) return '.'
  const next = nested ? path.indexOf('/', first + 1) : -1
  return path.slice(0, (next < 0 ? first : next) + 1)
}

export function groupOf(path: string, scope: GroupScope) {
  return scope.dimension === 'directory' ? directoryOf(path, scope.nested) : languageMember(path)
}

export function groupCounts() {
  return { directory: new Map<string, number>(), nested: new Map<string, number>(), language: new Map<string, number>() }
}

export function adjust(counts: Map<string, number>, key: string, delta: number) {
  const value = (counts.get(key) ?? 0) + delta
  if (value) counts.set(key, value)
  else counts.delete(key)
}

export function singleRoot(slices: ReturnType<typeof groupCounts>[]) {
  const roots = new Set<string>()
  for (const slice of slices) {
    for (const key of slice.directory.keys()) {
      roots.add(key)
      if (roots.size > 1) break
    }
    if (roots.size > 1) break
  }
  return roots.size === 1 && !roots.has('.')
}

export function groupLayers(slices: ReturnType<typeof groupCounts>[], dimension: GroupDimension): Groups {
  const nested = dimension === 'directory' && singleRoot(slices)
  const counts = slices.map(s => s[nested ? 'nested' : dimension])
  const peaks = new Map<string, number>()
  for (const slice of counts) for (const [key, n] of slice) {
    if (n > (peaks.get(key) ?? 0)) peaks.set(key, n)
  }
  const top = [...peaks.keys()].filter(key => key && (dimension !== 'language' || !key.startsWith('.'))).sort((a,b) => peaks.get(b)! - peaks.get(a)! || (a < b ? -1 : 1)).slice(0, 8)
  const keys = peaks.size > top.length ? [...top, ''] : top
  const lines = counts.map(slice => {
    const values = top.map(key => slice.get(key) ?? 0)
    if (keys.length > top.length) {
      let other = 0
      for (const [key, n] of slice) if (!top.includes(key)) other += n
      values.push(other)
    }
    return values
  })
  return { dimension, nested, top, keys, lines }
}
