// 段内 * 和 ? 不跨 /。按最近星号回退，不把用户输入编译为正则表达式。
function wildcard<T>(tokens: T[], values: string[], star: T, match: (token: T, value: string) => boolean) {
  let i = 0, j = 0, retry = -1, start = 0
  while (j < values.length) {
    if (tokens[i] === star) { retry = i++; start = j }
    else if (i < tokens.length && match(tokens[i], values[j])) { i++; j++ }
    else if (retry >= 0) { i = retry + 1; j = ++start }
    else return false
  }
  while (tokens[i] === star) i++
  return i === tokens.length
}

export function exclusions(patterns: string[]) {
  const rules = patterns.map((pattern, index) => {
    const invalid = (): never => { throw new Error('--exclude 第 ' + (index + 1) + ' 项无效，请使用仓库相对 glob') }
    if (/^(?:[!\\\/]|[a-z]:[\\/])/i.test(pattern) && !/^\\[\\*?!{}\[\]()]/.test(pattern)) invalid()
    const rule = pattern.split('/').map(part => {
      if (!part || part === '.' || part === '..') return invalid()
      if (part === '**') return null
      const chars = [...part]
      const tokens: (string | null | false)[] = []
      for (let i = 0; i < chars.length; i++) {
        const c = chars[i]
        if (c === '\\') {
          if (!chars[++i] || !/[\\*?!{}\[\]()]/.test(chars[i])) return invalid()
          tokens.push(chars[i])
        } else if (c === '*' && chars[i+1] !== '*') tokens.push(null)
        else if (c === '?' && chars[i+1] !== '(') tokens.push(false)
        else if (/[*{}\[\]()]/.test(c)) return invalid()
        else tokens.push(c)
      }
      return (value: string) => wildcard(tokens, [...value], null, (c, v) => c === false || c === v)
    })
    // 目录前缀要求至少一个子路径，不能排除其他切片的同名普通文件。
    if (rule.length > 1 && rule.at(-1) === null) rule.push(() => true)
    return rule
  })
  return (path: string) => {
    if (!rules.length) return false
    const parts = path.split('/')
    return rules.some(rule => wildcard(rule, parts, null, (fn, value) => fn!(value)))
  }
}

export function pathPattern(path: string, directory = false) {
  if (directory && path === '.') return '*'
  return path.replace(/[\\*?!{}\[\]()]/g, '\\$&') + (directory ? '/**' : '')
}
