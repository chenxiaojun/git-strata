import type { Labels } from '../i18n/en'

export function groupLabel(key: string, t: Labels) {
  return key === '.' ? t.root : key || t.other
}

export function shorten(label: string, width: number) {
  let used = 0, prefix = ''
  for (const char of label) {
    used += char.charCodeAt(0) > 127 ? 13 : 8
    if (used > width - 12) return prefix + '…'
    prefix += char
  }
  return label
}
