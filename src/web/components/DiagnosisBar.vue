<script setup lang="ts">
import AttributionStatus from './AttributionStatus.vue'
import { computed } from 'vue'
import type { StrataReport } from '../../shared/schema'
import type { Labels } from '../i18n/en'
import { excludedGroups, type diagnose } from '../chart/diagnosis'
const props = defineProps<{ report: StrataReport; original: StrataReport; chinese: boolean; t: Labels; diagnosis: ReturnType<typeof diagnose> }>()
defineEmits<{ metric: [mode: string]; jump: [] }>()
const groups = computed(() => excludedGroups(props.original))
const number = (n: number) => n.toLocaleString(props.t.locale)
const date = (slice: number) => new Date(props.original.snapshots[slice].effectiveTime * 1000).toISOString().slice(0,10)
const jumpDate = computed(() => {
  const jump = props.diagnosis.jump
  return jump ? new Date(props.report.snapshots[jump.index+1].effectiveTime*1000).toISOString().slice(0,7) : ''
})
const signed = (n: number) => (n >= 0 ? '+' : '') + number(n)
const summary = computed(() => {
  const { report, diagnosis: d, chinese, t } = props
  if (groups.value.length) {
    const peak = Math.max(...groups.value.map(g => g.peak))
    return chinese ? `默认已过滤缓存异常峰值 ${number(peak)} 行；当前存量 ${number(d.total)} 行。`
      : `Default-filtered cache anomalies peaked at ${number(peak)} lines; ${number(d.total)} live lines remain.`
  }
  if (d.jump) return chinese
    ? `采样历史覆盖 ${report.snapshots.length} 个切片；点击指标查看存量结构与区间变化。`
    : `History spans ${report.snapshots.length} snapshots; inspect the metrics for composition and interval changes.`
  return report.snapshots.length ? `${t.total}：${number(d.total)} ${t.lineUnit}` : (chinese ? '仓库中暂无提交。' : 'No commits in this repository.')
})
const cacheSources = (intervals: number[]) => intervals.map(interval => ({
  interval, attribution: props.original.attribution.find(a => a.scope === 'cache' && a.interval === interval)
}))
</script>
<template>
  <section class="diagnosis">
    <p>{{ report.repository.shallow ? (chinese ? '可见历史 · ' : 'Visible history · ') : '' }}{{ summary }}</p>
    <div class="metrics">
      <button :disabled="!report.snapshots.length" @click="$emit('metric','total')">{{ t.total }} · {{ report.snapshots.length ? number(diagnosis.total) : '—' }}</button>
      <button :disabled="diagnosis.early === null" @click="$emit('metric','early')">{{ t.earlyYears }}{{ diagnosis.first === undefined ? '' : ' (' + diagnosis.first + '–' + (diagnosis.first+1) + ')' }} · {{ diagnosis.early === null ? '—' : (diagnosis.early*100).toFixed(1)+'%' }}</button>
      <button :disabled="!diagnosis.jump" @click="$emit('jump')">{{ t.largestJump }}{{ jumpDate ? ' ('+jumpDate+')' : '' }} · {{ diagnosis.jump ? signed(diagnosis.jump.delta)+' '+t.lineUnit : '—' }}</button>
      <button :disabled="diagnosis.age === null" @click="$emit('metric','age')">{{ t.medianAge }} · {{ diagnosis.age === null ? '—' : number(diagnosis.age)+' '+t.ageUnit }}</button>
    </div>
    <p v-if="diagnosis.future">{{ chinese ? '存在未来写入年份，年龄下限为 0' : 'Future author years present; age floored at 0' }}</p>
    <details v-if="groups.length" class="filtered-noise">
      <summary>{{ chinese ? '查看默认已过滤异常' : 'View anomalies already filtered by default' }}</summary>
      <article v-for="g in groups" :key="g.reason+g.paths.join(',')" class="noise-group">
        <strong>{{ t[g.reason] }}</strong> · {{ t.peak }} {{ number(g.peak) }} {{ t.lineUnit }} · {{ number(g.slices.length) }} {{ t.occurrences }}
        <p>{{ date(g.slices[0]) }} → {{ date(g.slices.at(-1)!) }}</p>
        <p>{{ g.paths.length ? g.paths.map(id => original.paths[id]).join(', ') : t.filteredScope }}</p>
        <details v-if="g.intervals.length" class="source-details">
          <summary>{{ t.viewSources }} →</summary>
          <section v-for="{ interval, attribution: a } in cacheSources(g.intervals)" :key="interval">
            <p>{{ date(interval) }} → {{ date(interval+1) }}</p>
            <AttributionStatus :attribution="a" :t="t"/>
            <template v-if="a && a.status !== 'invalidated'">
            <p v-if="a!.trigger">{{ chinese ? '主线触发点' : 'Mainline trigger' }} · {{ a.trigger!.sha.slice(0,8) }} · {{ signed(a.trigger!.net) }} {{ t.lineUnit }}</p>
              <p v-for="c in a.top" :key="c.sha">{{ c.sha.slice(0,8) }} · {{ signed(c.net) }} {{ t.lineUnit }}</p>
            </template>
          </section>
        </details>
        <small v-else>{{ t.noSources }}</small>
      </article>
    </details>
    <small>{{ t.ignoreLabel }}{{ chinese ? '：' : ': ' }}{{ !original.analysis.ignoreRevs.requested ? t.ignoreDefault : (original.analysis.ignoreRevs.count ? t.ignoreApplied : t.ignorePending) + ' · ' + number(original.analysis.ignoreRevs.count) }}</small>
  </section>
</template>
