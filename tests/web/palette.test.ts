import { expect, test } from 'vitest'
import { faultColor, mineral } from '../../src/web/chart/palette'
import { readFileSync } from 'node:fs'

const themes = readFileSync(new URL('../../src/web/styles/themes.css', import.meta.url), 'utf8')

test('矿物色按顺序循环，两套主题均定义所用变量', () => {
  const colors = Array.from({length: 8}, (_, i) => mineral(i))
  expect(new Set(colors).size).toBe(8)
  expect(mineral(8)).toBe(mineral(0))
  for (const color of [...colors, faultColor(1), faultColor(-1)])
    expect(themes.split(color.slice(4, -1) + ':')).toHaveLength(3)
})

test('亮暗底色和断层增减标记符合指定色值', () => {
  expect(faultColor(20)).toBe('var(--gain)')
  expect(faultColor(-20)).toBe('var(--loss)')
  for (const color of ['#F6F3EC', '#1F1E1C', '#0D0F10', '#1C2124', '#F5A623', '#FF4D4F'])
    expect(themes).toContain(color)
})
