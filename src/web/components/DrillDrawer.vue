<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { StrataReport } from '../../shared/schema'
import type { Selection } from '../chart/geometry'
import type { Labels } from '../i18n/en'

const props = defineProps<{ report: StrataReport; selection: Selection; t: Labels }>()
defineEmits<{ close: [] }>()
const drawer = ref<HTMLDialogElement>()
onMounted(() => drawer.value!.showModal())
const number = (n: number) => n.toLocaleString(props.t.locale)
const date = (seconds: number) => new Date(seconds * 1000).toLocaleDateString(props.t.locale, {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
})
const detail = computed(() => {
  const { selection: s, report, t } = props
  if (s.kind === 'hotspot') {
    const item = report.hotspots.find(h => h.path === s.path)!
    return {
      title: item.path, commits: item.commits,
      rows: [[t.changes, item.count], [t.top + ' ' + item.percentile * 100 + '% · ' + t.cutoff, '≥ ' + item.cutoff],
        [t.minimum, '≥ ' + item.minimum]]
    }
  }
  if (s.kind === 'fault') {
    const item = report.faults.find(f => f.from === s.from && f.to === s.to)!
    const p = report.analysis.policy
    const percent = (value: number) => value.toLocaleString(t.locale, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
    const range = [s.from, s.to].map(id => date(report.snapshots.find(v => v.sha === id)!.timestamp))
    return {
      title: range.join(' → '), commits: item.commits, ranking: item,
      rows: [[t.before, number(item.before)], [t.after, number(item.after)],
        [t.delta, number(item.delta)], [t.fault, item.rate === null ? '—' : percent(item.rate)],
        [t.faults, t[item.kind]], [t.days, number(item.days)], [t.base, number(item.base)],
        ...(item.kind === 'change' ? [
          [t.minimum, '≥ ' + number(item.floor)],
          [t.rate30, percent(item.rate30) + ' / > ' + percent(item.threshold)],
          [t.lines30, number(item.lines30) + ' / ≥ ' + number(p.velocity)],
          [t.threshold, item.reasons.map(reason => t[reason]).join(' + ')]
        ] : [[t.threshold, '≥ ' + number(p.bulkLines) + ' · ≥ ' + percent(p.bulkRate)]])]
    }
  }
  const snap = report.snapshots.find(v => v.sha === s.sha)!
  const item = snap.drilldown[s.year]
  return {
    title: t.cohort + ' · ' + s.year, commits: item?.commits ?? [], ranking: item,
    rows: [[t.date, date(snap.timestamp)], [t.lines, number(snap.cohortLines[s.year] ?? 0)]]
  }
})
const commits = computed(() => {
  const ids = new Set(detail.value.commits)
  return props.report.commits.filter(c => ids.has(c.sha)).reverse()
})
const rankings = computed(() => {
  const r = detail.value.ranking
  return r ? [{ label: props.t.directories, entries: r.directories }, { label: props.t.files, entries: r.files }] : []
})
</script>

<template>
  <dialog ref="drawer" class="drawer" aria-labelledby="drill-title" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <article>
      <div class="drawer-head">
        <strong>{{ t.drill }}</strong>
        <button :aria-label="t.close" @click="$emit('close')">×</button>
      </div>
      <h2 id="drill-title">{{ detail.title }}</h2>
      <div class="readings">
        <div v-for="[key, value] in detail.rows" :key="key"><span>{{ key }}</span><b>{{ value }}</b></div>
      </div>
      <section v-for="group in rankings" :key="group.label">
        <h3>{{ group.label }} · Top 10</h3>
        <p v-if="!group.entries.length">{{ t.none }}</p>
        <div v-for="entry in group.entries.slice(0, 10)" :key="entry.path" class="rank">
          <code>{{ entry.path }}</code><b>{{ number(entry.lines) }}</b>
        </div>
      </section>
      <h3>{{ t.related }} · {{ number(commits.length) }}</h3>
      <p v-if="!commits.length">{{ t.none }}</p>
      <div v-for="commit in commits" :key="commit.sha" class="commit">
        <code :title="commit.sha">{{ commit.sha.slice(0, 8) }}</code>
        <time>{{ date(commit.committedAt) }}</time>
        <p>{{ commit.subject }}</p>
      </div>
    </article>
  </dialog>
</template>

<style scoped>
.drawer {
  position: fixed; inset: 0 0 0 auto; margin: 0; padding: 0; border: 0;
  height: 100dvh; max-height: none; width: min(460px, 100%); max-width: none;
  background: var(--paper); color: var(--ink); overscroll-behavior: contain;
  border-left: 1px solid var(--ink); overflow-wrap: anywhere;
}
.drawer::backdrop { background: #14141266; }
@media (prefers-reduced-motion: no-preference) {
  .drawer[open] { animation: slide .2s ease-out; }
  @keyframes slide { from { transform: translateX(100%); } }
}
article { padding: 0 26px 30px; min-height: 100%; }
.drawer-head, .readings div, .rank { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.drawer-head {
  position: sticky; top: 0; background: var(--paper); padding-block: 14px;
  border-bottom: 2px solid; text-transform: uppercase; letter-spacing: .1em; font: 13px var(--mono);
}
.drawer-head button { font-size: 24px; width: 38px; }
h2 { font: 25px/1.3 Georgia, serif; margin: 24px 0 18px; }
h3 { margin: 26px 0 10px; font-size: 15px; }
.readings div, .rank, .commit { border-bottom: 1px solid var(--rule); padding: 9px 0; }
b, code, time { font: 13px var(--mono); }
b { white-space: nowrap; font-weight: bold; }
.commit code { color: var(--accent); margin-right: 14px; }
time, .readings span { color: var(--muted); }
.commit p { margin-top: 5px; }
</style>
