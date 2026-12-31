import { expect, test } from 'vitest'
import { languageOf } from '../../src/shared/dimensions'
import { createProjection, project } from '../../src/shared/projection'
import type { StrataReport } from '../../src/shared/schema'
import { normal } from '../fixtures/report'

test('语言按文件名优先，扩展名不区分大小写，未知后缀归入其他', () => {
  expect(['src/a.TSX','a.c','b.cpp','a.py','x.rs','x.go','a.vue','Makefile','ci/Dockerfile',
    'a/CMakeLists.txt','a.in','a.ac','a.conf','a.def','README','.hidden','a.tcl','a.lua','a.h','a.hpp'].map(languageOf)).toEqual([
    'TypeScript','C','C++','Python','Rust','Go','Vue','Build','Build','Build','Build','Build','Config','','Text','','Tcl','Lua','C','C++'])
})

test('构建文件优先于通用后缀，配置和纯文本分别合并', () => {
  for (const [bucket, names] of Object.entries({
    Build: 'GNUmakefile Makefile.win a.mk a.cmake configure a.am a.m4 Dockerfile.dev a.gradle build.gradle.kts a.vcxproj',
    Config: 'a.cfg a.ini a.env .env .env.example .gitignore .editorconfig',
    Text: 'a.txt a.RST LICENSE COPYING README',
    Markdown: 'README.md', Shell: 'a.sh', Ruby: 'a.rb', JSON: 'a.json', YAML: 'a.yml a.yaml',
    TOML: 'a.toml', XML: 'a.xml', HTML: 'a.html', CSS: 'a.css', SQL: 'a.sql', Java: 'a.java'
  })) for (const name of names.split(' ')) expect(languageOf('src/' + name), name).toBe(bucket)
})

function fixture(paths: string[]): StrataReport {
  return { ...normal, paths, snapshots: normal.snapshots.slice(0,3), intervals: [[],[]],
    states: paths.map((_,i) => ({ lines: { 2020: i+1, 2021: 1 }, origins: [] })),
    events: paths.map((_,i) => [[0,i]]) }
}

test('--include src 下钻一级，直属文件留在 src/，根文件与跨目录按时间窗决定层级', () => {
  const source = fixture(['src/core/a.ts','src/web/b.ts','src/index.ts','README','lib/x.c'])
  source.analysis = { ...source.analysis, include: ['src'] }
  source.events[3].push([1,null])
  source.events[4].push([1,null])
  const update = createProjection(project(source))
  expect(update.groups('directory',[0,2]).keys).toEqual(['src/','lib/','.'])
  expect(update.groups('directory',[1,2]).keys).toEqual(['src/','src/web/','src/core/'])
  update(['README','lib/**'])
  expect(update.groups('directory',[0,2]).lines).toEqual(Array(3).fill([4,3,2]))
  update([])
  expect(update.groups('directory',[0,2]).nested).toBe(false)
})

test('峰值 Top 8 + 其他，修改、删除重建、重叠排除与恢复逐片对照全量', () => {
  const source = fixture(['in','ac','ts','py','rs','go','vue','js','lua','c','cpp'].map((ext,i) => 'd'+i+'/a.'+ext))
  source.events[10].push([1,null],[2,0])
  source.events[3].push([1,8])
  const report = project(source)
  const update = createProjection(report)
  expect(update.groups('language',[0,2]).keys).toEqual(['C++','C','Lua','Python','JavaScript','Vue','Go','Rust',''])
  for (const rules of [[],['d9/**'],['d9/**','d9/a.c'],['d9/a.c'],['**'],[]]) {
    const actual = update(rules)
    const full = project(source,rules)
    expect(actual.snapshots).toEqual(full.snapshots)
    for (const dim of ['directory','language'] as const) {
      const { lines, keys } = update.groups(dim,[0,2])
      expect(keys.length).toBeLessThanOrEqual(9)
      full.snapshots.forEach((snapshot,i) => {
        const expected = keys.map(() => 0)
        source.paths.forEach((_,id) => {
          if (rules.length && (rules[0] === '**' || id === 9)) return
          const state = source.events[id].findLast(([slice]) => slice <= i)?.[1]
          if (state == null) return
          const key = dim === 'directory' ? 'd'+id+'/' : languageOf(source.paths[id])
          expected[keys.indexOf(keys.includes(key) ? key : '')] += state+2
        })
        expect(lines[i]).toEqual(expected)
        expect(lines[i].reduce((a,b) => a+b,0)).toBe(snapshot.totalLines)
      })
    }
  }
})
