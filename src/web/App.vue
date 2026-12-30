<script setup lang="ts">
import { computed, ref, shallowRef, nextTick, watch, onUnmounted, watchEffect } from 'vue'
import type { StrataReport } from '../shared/schema'
import type { Selection } from './chart/geometry'
import type { Preferences } from '../shared/html'
import { exportHtml } from './export/html'
import { exportPng } from './export/png'
import DiagnosisBar from './components/DiagnosisBar.vue'
import ExclusionBar from './components/ExclusionBar.vue'
import DrillDrawer from './components/DrillDrawer.vue'
import Toolbar from './components/Toolbar.vue'
import StrataChart from './components/StrataChart.vue'
import { project } from '../shared/projection'
import { pathPattern } from '../shared/exclusions'
import { windowReport, command, type Window } from './chart/view'
import { diagnose } from './chart/diagnosis'
import { en } from './i18n/en'
import { zh } from './i18n/zh'

const props = defineProps<{ report: StrataReport; sample?: boolean; shell?: string; preferences?: Preferences }>()
const emit = defineEmits<{ select: [selection: Selection] }>()
const dark = ref(props.preferences?.dark ?? false)
const chinese = ref(props.preferences?.chinese ?? false)
const selected = ref<Selection>()
let returnFocus: HTMLElement | undefined
watch(selected, async value => { if (!value) { await nextTick(); returnFocus?.focus() } })
const original = shallowRef(props.report)
const patterns = ref<string[]>(props.preferences?.exclusions ?? [])
const window = ref<Window>(props.preferences?.window ?? 'all')
const percent = ref(props.preferences?.percent ?? false)
const projected = computed(() => patterns.value.length ? project(original.value, patterns.value) : original.value)
const report = computed(() => windowReport(projected.value, window.value))
const diagnosis = computed(() => diagnose(report.value.snapshots))
const cli = computed(() => command(original.value, patterns.value))
function exclude(path: string, directory: boolean) {
  const pattern = pathPattern(path, directory)
  if (!patterns.value.includes(pattern)) patterns.value = [...patterns.value, pattern]
}
const playing = ref(false)
const frame = ref<number | undefined>(props.preferences?.frame === undefined ? undefined : Math.max(0, Math.min(props.preferences.frame, report.value.snapshots.length - 1)))
let timer: ReturnType<typeof setInterval> | undefined
function pause() { playing.value = false; clearInterval(timer); timer = undefined }
function play() {
  if (playing.value) return pause()
  if (report.value.snapshots.length < 2) return
  if (frame.value === undefined || frame.value >= report.value.snapshots.length - 1) frame.value = 0
  playing.value = true
  timer = setInterval(() => {
    frame.value = (frame.value ?? 0) + 1
    if (frame.value >= report.value.snapshots.length - 1) pause()
  }, globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1200 : 600)
}
function visibility() { if (document.hidden) pause() }
document.addEventListener('visibilitychange', visibility)
onUnmounted(() => { pause(); document.removeEventListener('visibilitychange', visibility) })
watch([window, patterns, percent], () => { pause(); frame.value = undefined })
watch(report, r => {
  const s = selected.value
  if (s?.kind === 'hotspot' && !r.hotspots.some(h => h.path === s.path) ||
      s?.kind === 'layer' && (!r.cohorts.includes(s.year) || !r.snapshots.some(v => v.sha === s.sha)) ||
      s?.kind === 'summary' && !r.snapshots.some(v => v.sha === s.sha) ||
      s?.kind === 'fault' && !r.snapshots.some(v => v.sha === s.from)) selected.value = undefined
})
function lastLayer(mode?: string) {
  const snap = report.value.snapshots.at(-1)
  if (snap) select({ kind: 'summary', sha: snap.sha, years: mode === 'early' && diagnosis.value.first !== undefined ? [diagnosis.value.first, diagnosis.value.first+1] : undefined, distribution: mode === 'age' })
}

const sheet = ref<HTMLElement>()
const failed = ref(false)
function select(selection: Selection) {
  if (!selected.value) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  selected.value = selection
  emit('select', selection)
}
async function save(format: 'html' | 'png') {
  pause()
  failed.value = false
  try {
    if (format === 'html') exportHtml(props.shell!, original.value, { dark: dark.value, chinese: chinese.value, exclusions: patterns.value, window: window.value, percent: percent.value, frame: frame.value })
    else await exportPng(sheet.value!.querySelector('svg.plot')!, { ...report.value, summary: { ...report.value.summary, totalLines: report.value.snapshots[frame.value ?? report.value.snapshots.length - 1]?.totalLines ?? 0 } }, t.value)
  } catch (error) {
    failed.value = true
    console.error(error)
  }
}
const t = computed(() => chinese.value ? zh : en)
watchEffect(() => { document.documentElement.lang = t.value.locale })
const stats = computed(() => [
  [t.value.commits, report.value.summary.commitCount],
  [t.value.files, report.value.summary.fileCount],
  [t.value.lines, report.value.summary.totalLines],
  [t.value.slices, report.value.snapshots.length]
] as const)
</script>

<template>
  <div ref="sheet" class="sheet" :data-theme="dark ? 'dark' : 'light'">
    <Toolbar v-model:dark="dark" v-model:chinese="chinese" :t="t" :sample="!!sample"
      :png="report.snapshots.some(s => s.totalLines > 0)" :html="!!shell" @save="save"/>
    <main class="wrap">
      <p v-if="failed" role="alert" class="warning">{{ t.failure }}</p>
      <section class="info">
        <div class="repository">
          <h1>{{ report.repository.name }}</h1>
          <span class="branch" :aria-label="t.branch">
            <svg width="15" height="17" viewBox="0 0 16 18" stroke="currentColor" stroke-width="1.5" fill="none" aria-hidden="true">
              <circle cx="4" cy="3" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="4" cy="15" r="2"/>
              <path d="M4 5v8m8-6c0 5-8 2-8 6"/>
            </svg>{{ report.repository.branch }}
          </span>
        </div>
        <dl>
          <div v-for="[label, value] in stats" :key="label">
            <dt>{{ label }}</dt><dd>{{ value.toLocaleString(t.locale) }}</dd>
          </div>
        </dl>
      </section>
      <p v-if="report.repository.shallow" class="warning">{{ t.shallow }}</p>
      <section class="view-tools">
        <label>{{ chinese ? '时间窗' : 'Time window' }} <select v-model="window"><option value="all">{{ chinese ? '全部' : 'All' }}</option><option value="3">{{ chinese ? '近 3 年' : 'Last 3 years' }}</option><option value="1">{{ chinese ? '近 1 年' : 'Last year' }}</option></select></label>
        <div class="axis-toggle" role="group" :aria-label="t.axisMode">
          <button :aria-pressed="!percent" @click="percent = false">KLOC</button><button :aria-pressed="percent" @click="percent = true">100%</button>
        </div>
        <button class="playback-button" :disabled="report.snapshots.length < 2" @click="play">{{ playing ? t.pause : frame === undefined ? t.play : frame >= report.snapshots.length-1 ? t.replay : t.resume }}</button>
        <button v-if="frame !== undefined" class="playback-button" @click="pause(); frame = undefined">{{ t.end }}</button>
        <time v-if="frame !== undefined">{{ new Date(report.snapshots[frame].effectiveTime * 1000).toISOString().slice(0,10) }}</time>
      </section>
      <DiagnosisBar :report="report" :original="original" :chinese="chinese" :t="t" :diagnosis="diagnosis" @metric="lastLayer" @jump="select({ kind: 'fault', from: report.snapshots[diagnosis.jump!.index].sha, to: report.snapshots[diagnosis.jump!.index+1].sha })"/>
      <ExclusionBar :patterns="patterns" :chinese="chinese" :cli="cli" @restore="patterns = patterns.filter(p => p !== $event)" @clear="patterns = []"/>
      <StrataChart :percent="percent" :frame-index="frame" :report="report"  :t="t" @select="select"/>
      <section v-if="report.hotspots.length" class="hotspots">
        <h2>{{ t.hotspots }} · {{ report.hotspots.length }}</h2>
        <button v-for="item in report.hotspots" :key="item.path" @click="select({ kind: 'hotspot', path: item.path })">
          <code>{{ item.path }}</code><span>{{ t.changes }} · {{ item.count }} ↗</span>
        </button>
      </section>
      <DrillDrawer v-if="selected" :report="report" :selection="selected" :t="t" :patterns="patterns" :full-report="projected" @exclude="exclude" @restore="patterns = patterns.filter(p => p !== $event)" @navigate="select" @close="selected = undefined"/>
    </main>
  </div>
</template>
