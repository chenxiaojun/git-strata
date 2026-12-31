<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import type { StrataReport } from '../../shared/schema'
import type { Selection } from '../chart/geometry'
import { month, lastChange, type SelectionReport } from '../chart/view'
import { exclusions, pathPattern } from '../../shared/exclusions'
import { adjust, groupOf, otherLeaders } from '../../shared/dimensions'
import { groupLabel } from '../chart/groups'
import { rank, rankChanges } from '../../shared/projection'
import AttributionStatus from './AttributionStatus.vue'
import CopyButton from './CopyButton.vue'
import PathLabel from './PathLabel.vue'
import type { Labels } from '../i18n/en'

const props = defineProps<{ report: StrataReport; selection: Selection; t: Labels; patterns?: string[]; fullReport?: StrataReport; recent?: SelectionReport['recent'] }>()
defineEmits<{ close: []; exclude: [path: string, directory: boolean]; restore: [pattern: string]; navigate: [selection: Selection] }>()
const includeMerges = ref(false)
const limit = ref(100)
watch([() => props.selection, includeMerges], () => { limit.value = 100 })
const drawer = ref<HTMLDialogElement>()
onMounted(() => drawer.value!.showModal())
const number = (n: number, maximumFractionDigits = 0) => n.toLocaleString(props.t.locale, { maximumFractionDigits })
const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString(props.t.locale, {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
})
function filesAt(sha: string) {
  const report = props.fullReport ?? props.report
  const index = report.snapshots.findIndex(s => s.sha === sha)
  const excluded = exclusions(props.patterns ?? [])
  const files = new Map<string, number>()
  report.events.forEach((events, id) => {
    if (excluded(report.paths[id])) return
    const state = events.findLast(([i]) => i <= index)?.[1]
    if (state !== null && state !== undefined) files.set(report.paths[id], Object.values(report.states[state].lines).reduce((a,b) => a+b,0))
  })
  return files
}
const detail = computed(() => {
  const { selection: s, report, t } = props
  if (s.kind === 'hotspot') {
    if (s.windowCommits) return {
      title: s.path, subtitle: t.windowTop, commits: s.windowCommits,
      rows: [[t.changes, number(s.windowCommits.length)], [t.modified, lastChange(report, s.windowCommits)]]
    }
    const item = report.hotspots.find(h => h.path === s.path)!
    return {
      title: item.path, commits: item.commits,
      rows: [[t.changes, item.count], [t.top + ' ' + item.percentile * 100 + '% · ' + t.cutoff, '≥ ' + item.cutoff],
        [t.minimum, '≥ ' + item.minimum]]
    }
  }
  if (s.kind === 'fault') {
    const a = report.snapshots.find(v => v.sha === s.from)!
    const b = report.snapshots.find(v => v.sha === s.to)!
    const intervalRanking = () => {
      const deltas = filesAt(s.to)
      for (const [path, count] of filesAt(s.from)) adjust(deltas, path, -count)
      return rankChanges(deltas)
    }
    const original = props.fullReport ?? report
    const interval = original.snapshots.findIndex(v => v.sha === s.from)
    const intervalCommits = original.intervals[interval] ?? []
    const detected = report.faults.find(f => f.from === s.from && f.to === s.to)
    const item = detected ?? {
      before: a.totalLines, after: b.totalLines, delta: b.totalLines-a.totalLines,
      rate: a.totalLines ? Math.abs(b.totalLines-a.totalLines)/a.totalLines : null,
      days: Math.max(1,(b.effectiveTime-a.effectiveTime)/86400), base: Math.max(a.totalLines,2000),
      floor: 0, threshold: 0, rate30: Math.abs(b.totalLines-a.totalLines)*30/Math.max(1,(b.effectiveTime-a.effectiveTime)/86400)/Math.max(a.totalLines,2000), lines30: Math.abs(b.totalLines-a.totalLines)*30/Math.max(1,(b.effectiveTime-a.effectiveTime)/86400), kind: 'change' as const,
      reasons: [], ...intervalRanking(), commits: intervalCommits
    }
    const p = report.analysis.policy
    const percent = (value: number) => value.toLocaleString(t.locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
    const range = [date(a.effectiveTime), date(b.effectiveTime)]
    const delta = (item.delta > 0 ? '+' : '') + number(item.delta)
    const label = month(b.effectiveTime) + ' ' + (detected ? t.shift : t.interval)
    const amount = delta + ' ' + t.lineUnit
    return {
      title: t.locale === 'zh-CN' ? label + '（' + amount + '）' : label + ' (' + amount + ')',
      subtitle: range.join(' → '), commits: item.commits, ranking: item,
      rows: [[t.before, number(item.before)], [t.after, number(item.after)],
        [t.delta, delta], [t.fault, item.rate === null ? '—' : percent(item.delta < 0 ? -item.rate : item.rate)],
        [t.faultType, detected ? t[item.kind] : (t.locale === 'zh-CN' ? '普通区间' : 'Ordinary interval')]],
      thresholds: [[t.days, number(item.days, 1)], [t.base, number(item.base)],
        ...(!detected ? [] : item.kind === 'change' ? [
          [t.minimumLines, '≥ ' + number(item.floor)],
          [t.rate30, percent(item.rate30) + ' / > ' + percent(item.threshold)],
          [t.lines30, number(item.lines30) + ' / ≥ ' + number(p.velocity)],
          [t.threshold, item.reasons.map(reason => t[reason]).join(' + ')]
        ] : [[t.threshold, '≥ ' + number(p.bulkLines) + ' · ≥ ' + percent(p.bulkRate)]])]
    }
  }
  const snap = report.snapshots.find(v => v.sha === s.sha)!
  if (s.kind === 'group') {
    const { dimension, top } = s.scope
    const files = new Map<string, number>(), members = new Map<string, number>()
    const ids = new Set<number>()
    const excluded = exclusions(props.patterns ?? [])
    const index = (props.fullReport ?? report).snapshots.findIndex(v => v.sha === s.sha)
    let total = 0
    report.events.forEach((events, id) => {
      const path = report.paths[id]
      const key = groupOf(path, s.scope)
      if ((s.key ? key !== s.key : top.includes(key)) || excluded(path)) return
      const stateId = events.findLast(([i]) => i <= index)?.[1]
      if (stateId == null) return
      const state = report.states[stateId]
      const lines = Object.values(state.lines).reduce((a,b) => a+b, 0)
      files.set(path, lines)
      total += lines
      if (!s.key) adjust(members, key, lines)
      for (const origin of state.origins) ids.add(origin)
    })
    const share = (n: number, base: number) => (base ? n / base * 100 : 0).toFixed(1) + '%'
    const breakdown = otherLeaders(members, top)
      .map(([key,n]) => [key ? groupLabel(key,t) : t.unclassified, number(n) + ' · ' + share(n,total)])
    return { title: groupLabel(s.key,t) + ' ' + t.groupTitle[dimension], commits: [...ids], ranking: rank(files),
      rows: [[t.date, date(snap.timestamp)], [t.lines, number(total)], [t.share, share(total,snap.totalLines)]],
      breakdown }
  }
  if (s.kind === 'summary') {
    const files = new Map<string, number>(), ids = new Set<number>()
    if (s.recent) {
      const lines = props.recent?.lines ?? 0
      return { title: t.recentCode, subtitle: t.recentHint,
        commits: props.recent?.commits ?? [], ranking: rank(props.recent?.files ?? files),
        rows: [[t.date, date(snap.timestamp)], [t.lines, number(lines)],
          [t.share, snap.totalLines ? (lines * 100 / snap.totalLines).toFixed(1) + '%' : '—']] }
    }
    const years = report.cohorts
    for (const y of years) for (const id of snap.drilldown[y]?.commits ?? []) ids.add(id)
    const excluded = exclusions(props.patterns ?? [])
    const selectedIndex = (props.fullReport ?? report).snapshots.findIndex(v => v.sha === snap.sha)
    report.events.forEach((events, id) => {
      if (excluded(report.paths[id])) return
      const stateId = events.findLast(([i]) => i <= selectedIndex)?.[1]
      if (stateId === undefined || stateId === null) return
      const lines = years.reduce((n,y) => n + (report.states[stateId].lines[y] ?? 0),0)
      if (lines) files.set(report.paths[id], lines)
    })
    return { title: s.distribution ? t.cohorts : t.lines, commits: [...ids], ranking: rank(files),
      rows: s.distribution ? Object.entries(snap.cohortLines).map(([y,n]) => [y, number(n)]) : [[t.date, date(snap.timestamp)], [t.lines, number([...files.values()].reduce((a,b) => a+b,0))]] }
  }
  const item = snap.drilldown[s.year]
  return {
    title: t.locale === 'zh-CN' ? s.year + ' ' + t.retained : t.retained + ' ' + s.year, commits: item?.commits ?? [], ranking: item,
    rows: [[t.date, date(snap.timestamp)], [t.lines, number(snap.cohortLines[s.year] ?? 0)]]
  }
})
function commitUrl(sha: string) {
  const template = props.report.repository.remoteUrl
  if (template && /^https?:\/\//i.test(template)) return template.replace('{sha}', sha)
}
const commits = computed(() => [...new Set(detail.value.commits)].sort((a,b) => b-a).map(id => props.report.commits[id]))
const mergeCount = computed(() => commits.value.filter(c => c.merge).length)
const eligibleCommits = computed(() => includeMerges.value ? commits.value : commits.value.filter(c => !c.merge))
const shownCommits = computed(() => eligibleCommits.value.slice(0, limit.value))
const remaining = computed(() => eligibleCommits.value.length - shownCommits.value.length)
const faultIndex = computed(() => props.selection.kind === 'fault' ? props.report.snapshots.findIndex(s => s.sha === (props.selection as { from: string }).from) : -1)
const originalInterval = computed(() => (props.fullReport ?? props.report).snapshots.findIndex(s => props.selection.kind === 'fault' && s.sha === props.selection.from))
const attribution = computed(() => props.selection.kind === 'fault' ? props.report.attribution.find(a => a.interval === originalInterval.value && a.scope !== 'cache') : undefined)
const faultGroup = computed(() => props.report.faultGroups.find(g => g.members.includes(originalInterval.value)))
// 保留已排除行的位置，同时允许新的 Top 10 条目补位。
type Row = { path: string; lines: number; pattern: string; parent: boolean; hidden: boolean }
const rankings = shallowRef<{ label: string; directory: boolean; entries: Row[] }[]>([])
watch([() => props.selection, detail], ([selection, value], [previous]) => {
  const patterns = props.patterns ?? []
  const prior = selection === previous ? rankings.value : []
  if (!value.ranking && !prior.length) return
  const keys = selection.kind === 'group' ? ['files'] as const : ['directories', 'files'] as const
  rankings.value = keys.map((key, i) => {
    const directory = key === 'directories'
    const entries = (value.ranking?.[key] ?? []).map(entry => ({
      ...entry, pattern: pathPattern(entry.path, directory), parent: false, hidden: false
    }))
    for (const [index, row] of (prior[i]?.entries ?? []).entries()) {
      // 网页生成的目录规则都以 /** 结尾，* 仅匹配根层文件。
      const parent = patterns.some(p => p !== row.pattern && (p === '*' ? !directory && !row.path.includes('/')
        : p.endsWith('/**') && row.pattern.startsWith(p.slice(0, -2))))
      if (parent || patterns.includes(row.pattern)) entries.splice(index, 0, { ...row, parent, hidden: true })
    }
    return { label: directory ? props.t.directories : props.t.fileList, directory, entries }
  })
}, { immediate: true })
</script>

<template>
  <dialog ref="drawer" class="drawer" aria-labelledby="drill-title" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <div class="drawer-head">
      <span v-if="selection.kind === 'hotspot' && !selection.windowCommits && fullReport && report.snapshots.length < fullReport.snapshots.length"
        class="history-badge">{{ t.fullHistory }}</span>
      <h2 id="drill-title" :title="detail.title">{{ detail.title }}</h2>
      <button :aria-label="t.close" @click="$emit('close')">×</button>
    </div>
    <article class="drawer-body">
      <nav v-if="faultIndex >= 0">
        <button :disabled="faultIndex === 0" @click="$emit('navigate', { kind: 'fault', from: report.snapshots[faultIndex-1].sha, to: report.snapshots[faultIndex].sha })">← {{ t.locale === 'zh-CN' ? '上一条' : 'Previous' }}</button>
        <span>{{ t.locale === 'zh-CN' ? '第' : 'Interval' }} {{ faultIndex + 1 }} / {{ report.snapshots.length - 1 }}</span>
        <button :disabled="faultIndex >= report.snapshots.length-2" @click="$emit('navigate', { kind: 'fault', from: report.snapshots[faultIndex+1].sha, to: report.snapshots[faultIndex+2].sha })">{{ t.locale === 'zh-CN' ? '下一条' : 'Next' }} →</button>
      </nav>
      <p v-if="faultGroup && faultGroup.members.length > 1">{{ t.locale === 'zh-CN' ? '组内共' : 'Grouped intervals' }} {{ faultGroup.members.length }} · {{ t.locale === 'zh-CN' ? '标记已折叠，使用上一条/下一条逐区间查看' : 'Markers collapsed; navigate to inspect each interval' }}</p>
      <p v-if="detail.subtitle">{{ detail.subtitle }}</p>
      <div class="readings">
        <div v-for="[key, value] in detail.rows" :key="key"><span>{{ key }}</span><b>{{ value }}</b></div>
      </div>
      <div v-if="selection.kind === 'group' && detail.breakdown?.length" class="readings breakdown">
        <h3>{{ t.other }} · {{ t.top }} 3</h3>
        <div v-for="[label, value] in detail.breakdown" :key="label"><span>{{ label }}</span><b>{{ value }}</b></div>
      </div>
      <section v-for="group in rankings" :key="group.label">
        <h3>{{ group.label }} · {{ t.top }} 10</h3>
        <p class="rank-heading">{{ selection.kind === 'fault' ? t.net : t.lineCount }}</p>
        <p v-if="!group.entries.length">{{ t.none }}</p>
        <div v-for="entry in group.entries" :key="entry.path" class="rank" :class="{ excluded: entry.hidden }">
          <div class="rank-path">
            <PathLabel :path="entry.path"/>
            <small v-if="entry.path === '.'">{{ t.locale === 'zh-CN' ? '仅根层文件' : 'Root files only' }}</small>
            <small v-if="entry.parent">{{ t.covered }}</small>
          </div>
          <button v-if="entry.hidden" class="exclude-action" :disabled="entry.parent"
            @click="$emit('restore', entry.pattern)">{{ t.restore }}</button>
          <button v-else class="exclude-action" @click="$emit('exclude', entry.path, group.directory)">{{ t.excludeAction }}</button>
          <b>{{ number(entry.lines) }}</b>
        </div>
        <p v-if="group.label === t.directories" class="nested-hint">{{ t.nestedHint }}</p>
      </section>
      <details v-if="selection.kind === 'fault'" :key="selection.to" class="thresholds">
        <summary>{{ t.thresholdDetails }}</summary>
        <div class="readings">
          <div v-for="[key, value] in detail.thresholds" :key="key"><span>{{ key }}</span><b>{{ value }}</b></div>
        </div>
      </details>
      <AttributionStatus v-if="selection.kind === 'fault' && attribution?.status !== 'partial'" :attribution="attribution" :t="t"/>
      <template v-if="attribution && attribution.status !== 'invalidated'">
        <h3>{{ t.locale === 'zh-CN' ? '主线触发点' : 'Mainline trigger' }}</h3><p>{{ attribution.trigger?.sha.slice(0,8) ?? '—' }}</p>
        <h3>{{ t.locale === 'zh-CN' ? '可能相关的提交（不含合并）' : 'Likely related commits (excluding merges)' }}</h3><p v-for="c in attribution.top" :key="c.sha">{{ c.sha.slice(0,8) }} · {{ c.net > 0 ? '+' : '' }}{{ number(c.net) }}</p>
      </template>
      <h3 class="linked-commits">
        {{ t.related }} · {{ number(eligibleCommits.length) }}
        <small v-if="mergeCount && !includeMerges"> · {{ t.hiddenMerges(mergeCount) }}</small>
        <AttributionStatus v-if="attribution?.status === 'partial'" compact :attribution="attribution" :t="t"/>
      </h3>
      <div v-if="mergeCount" class="commit-controls">
        <label><input v-model="includeMerges" type="checkbox"> {{ t.includeMerges }} ({{ number(mergeCount) }})</label>
      </div>
      <p v-if="!eligibleCommits.length">{{ t.none }}</p>
      <div v-for="commit in shownCommits" :key="commit.sha" class="commit">
        <code :title="commit.sha"><a v-if="commitUrl(commit.sha)" :href="commitUrl(commit.sha)" target="_blank" rel="noopener noreferrer"
          :aria-label="commit.sha.slice(0, 8) + ' · ' + t.externalCommit">{{ commit.sha.slice(0, 8) }}<span aria-hidden="true"> ↗</span></a><template v-else>{{ commit.sha.slice(0, 8) }}</template></code>{{ ' ' }}<time>{{ date(commit.committedAt) }}</time>
        <CopyButton :t="t" :label="t.copyShow" :text="() => 'git show ' + commit.sha"/>
        <p v-if="commit.subject">{{ commit.subject }}</p>
      </div>
      <button v-if="remaining" class="more" @click="limit += 100">{{ t.more(number(remaining)) }}</button>
    </article>
    <slot/>
  </dialog>
</template>

<style scoped>
.drawer {
  position: fixed; inset: 0 0 0 auto; margin: 0; padding: 0; border: 0;
  height: 100vh; height: 100dvh; max-height: none; width: min(560px, 100%); max-width: none;
  background: var(--paper); color: var(--ink); overflow: hidden;
  border-left: 1px solid var(--ink); overflow-wrap: anywhere;
}
.drawer[open] { display: flex; flex-direction: column; }
.drawer::backdrop { background: #14141266; }
@media (prefers-reduced-motion: no-preference) {
  .drawer[open] { animation: slide .2s ease-out; }
  @keyframes slide { from { transform: translateX(100%); } }
}
.drawer-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 26px 30px; }
.drawer-head, .readings div { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.drawer-head {
  flex-shrink: 0; margin-inline: 26px; background: var(--paper); padding-block: 14px;
  border-bottom: 2px solid;
}
.history-badge {
  white-space: nowrap; font-size: 12px; color: var(--accent); border: 1px solid currentColor;
  padding: 2px 7px; border-radius: 12px;
}
.drawer-head button { font-size: 24px; width: 38px; }
h2 { display: block; font-size: 18px; max-height: 20vh; overflow: auto; }
.excluded .rank-path, .excluded > b { color: var(--muted); }
.excluded .path-label, .excluded > b { text-decoration: line-through; }
.excluded button { color: var(--accent); }
h3 { margin: 26px 0 10px; font-size: 15px; }
.readings div, .rank, .commit { border-bottom: 1px solid var(--rule); padding: 9px 0; }
b, code, time { font: 13px var(--mono); }
b { white-space: nowrap; font-weight: bold; }
.commit code { color: var(--accent); padding: 2px 8px; border: 1px solid var(--rule); border-radius: 99px; }
.thresholds { margin: 18px 0; }
.thresholds summary { color: var(--accent); cursor: pointer; }
.linked-commits small { color: var(--muted); font-weight: normal; }
.commit a { color: inherit; text-underline-offset: 2px; }
.commit button { display: inline-flex; margin-left: 8px; color: var(--muted); font-size: 12px; min-height: 26px; }
time, .readings span { color: var(--muted); }
.commit p { margin-top: 5px; }
.rank { display: grid; grid-template-columns: minmax(0,1fr) 80px 9ch; gap: 8px; align-items: center; }
.rank-path { min-width: 0; }
.rank-path small { display: block; }
.rank > b { text-align: right; font-variant-numeric: tabular-nums; }
.exclude-action { border: 1px solid var(--rule); padding: 4px 8px; border-radius: 3px; white-space: nowrap; flex-shrink: 0; }
.nested-hint { margin-top: 10px; color: var(--muted); font-size: 12px; }
.more { margin-top: 14px; color: var(--accent); }
.commit-controls { padding: 10px 0 14px; border-bottom: 1px solid var(--rule); }
@media (max-width: 400px) { .rank { grid-template-columns: minmax(0,1fr) 80px 8ch; gap: 5px; } }
</style>
