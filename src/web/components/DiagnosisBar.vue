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
const ignored = computed(() => props.original.analysis.ignoreRevs.count)
const cacheSources = (intervals: number[]) => intervals.map(interval => ({
  interval, attribution: props.original.attribution.find(a => a.scope === 'cache' && a.interval === interval)
}))
</script>
<template>
  <section class="diagnosis">
    <div class="metrics">
      <button :disabled="diagnosis.early === null" :title="t.earlyHint" @click="$emit('metric','early')">
        <span>{{ t.earlyYears }}<template v-if="diagnosis.first !== undefined"> · {{ diagnosis.first }}–{{ diagnosis.first + 1 }}</template></span>
        <b>{{ diagnosis.early === null ? '—' : (diagnosis.early*100).toFixed(1)+'%' }}</b>
      </button>
      <button :disabled="!diagnosis.jump" :title="t.jumpHint" @click="$emit('jump')">
        <span>{{ t.largestJump }}<template v-if="jumpDate"> · {{ jumpDate }}</template></span>
        <b>{{ diagnosis.jump ? signed(diagnosis.jump.delta)+' '+t.lineUnit : '—' }}</b>
      </button>
      <button :disabled="diagnosis.age === null" :title="t.ageHint" @click="$emit('metric','age')">
        <span>{{ t.medianAge }}</span>
        <b>{{ diagnosis.age === null ? '—' : number(diagnosis.age)+' '+(!chinese && diagnosis.age === 1 ? 'year' : t.ageUnit) }}</b>
      </button>
    </div>
    <p v-if="diagnosis.future">{{ chinese ? '存在未来写入年份，年龄下限为 0' : 'Future author years present; age floored at 0' }}</p>
    <details v-if="groups.length" class="filtered-noise">
      <summary>{{ t.filtered }}</summary>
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
    <small v-if="ignored > 0">{{ t.ignored(ignored) }}</small>
  </section>
</template>
