<script setup lang="ts">
import { computed, ref, shallowRef, nextTick, watch, onUnmounted, watchEffect } from 'vue'
import type { StrataReport } from '../shared/schema'
import type { Selection } from './chart/geometry'
import type { Preferences } from '../shared/html'
import { markdownSummary, rankings } from './export/summary'
import type { ShareOptions } from './export/share'
import { exportHtml } from './export/html'
import { exportPng } from './export/png'
import TimeRange from './components/TimeRange.vue'
import UndoToast from './components/UndoToast.vue'
import DiagnosisBar from './components/DiagnosisBar.vue'
import ExclusionBar from './components/ExclusionBar.vue'
import DrillDrawer from './components/DrillDrawer.vue'
import Toolbar from './components/Toolbar.vue'
import StrataChart from './components/StrataChart.vue'
import { createProjection } from '../shared/projection'
import { pathPattern } from '../shared/exclusions'
import { selection, lastChange, command, type Range } from './chart/view'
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
const range = ref<Range>(props.preferences?.range ?? [0, original.value.snapshots.length - 1])
const percent = ref(props.preferences?.percent ?? false)
const dimensions = ['year', 'directory', 'language'] as const
const dimension = ref(props.preferences?.dimension ?? 'year')
const project = createProjection(original.value)
const projected = computed(() => project(patterns.value))
const expanded = ref(false)
const report = computed(() => selection(projected.value, range.value, patterns.value, project))
const groups = computed(() => {
  // 先应用排除集合，再读取同一索引的区间计数。
  if (dimension.value === 'year' || !projected.value.paths.length) return
  return dimension.value === 'language' ? report.value.languageGroups : project.groups('directory', range.value)
})
const diagnosis = computed(() => report.value.diagnosis)
const fullHistory = ref(false)
const hotFiles = computed(() => fullHistory.value
  ? report.value.hotspots.slice(0, expanded.value ? undefined : 20)
  : report.value.topChanges)
const cli = computed(() => command(original.value, patterns.value))
const toast = ref<{ pattern: string; path: string; lines: number }>()
let timeout: ReturnType<typeof setTimeout>
onUnmounted(() => clearTimeout(timeout))

function exclude(path: string, directory: boolean) {
  const pattern = pathPattern(path, directory)
  const before = report.value.summary.totalLines
  patterns.value = [...patterns.value, pattern]
  toast.value = { pattern, path, lines: before - report.value.summary.totalLines }
  clearTimeout(timeout)
  timeout = setTimeout(() => { toast.value = undefined }, 5000)
}
function restore(pattern?: string) {
  patterns.value = pattern ? patterns.value.filter(p => p !== pattern) : []
  if (!pattern || toast.value?.pattern === pattern) {
    clearTimeout(timeout)
    toast.value = undefined
  }
}
function lastLayer(mode?: string) {
  const snap = report.value.snapshots.at(-1)
  if (snap) select({ kind: 'summary', sha: snap.sha, recent: mode === 'recent', distribution: mode === 'age' })
}

const sheet = ref<HTMLElement>()
const failed = ref(false)
function select(selection: Selection) {
  if (!selected.value) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  selected.value = selection
  emit('select', selection)
}
const summaryText = () => markdownSummary(report.value, patterns.value, t.value)
async function save(format: 'html' | 'png', options?: ShareOptions) {
  failed.value = false
  try {
    if (format === 'html') exportHtml(props.shell!, original.value, { dark: dark.value, chinese: chinese.value, exclusions: patterns.value, range: range.value, percent: percent.value, dimension: dimension.value }, options!)
    else await exportPng(sheet.value!.querySelector('svg.plot')!, report.value, t.value, groups.value)
  } catch (error) {
    failed.value = true
    console.error(error)
  }
}
const t = computed(() => chinese.value ? zh : en)
watchEffect(() => { document.documentElement.lang = t.value.locale })
const leaders = computed(() => rankings(report.value, t.value))
const stats = computed(() => [
  [t.value.commits, report.value.summary.commitCount],
  [t.value.files, report.value.summary.fileCount]
] as const)
</script>

<template>
  <div ref="sheet" class="sheet" :data-theme="dark ? 'dark' : 'light'">
    <Toolbar v-model:dark="dark" v-model:chinese="chinese" :t="t" :sample="!!sample"
      :summary="summaryText" :sanitized="original.sanitized" :redactions="original.redactions" :titles="original.commits.some(c => c.subject)" :remote="!!original.repository.remoteUrl"
      :excluded="!!(patterns.length || original.analysis.exclude.length)" :png="report.snapshots.some(s => s.totalLines > 0)" :html="!!shell" @save="save"/>
    <main class="wrap">
      <p v-if="failed" role="alert" class="warning">{{ t.failure }}</p>
      <section class="info">
        <div class="repository">
          <h1>{{ report.repository.name }}</h1>
          <div class="repository-meta">
            <span class="branch" :title="t.branchHint(report.repository.branch)" :aria-label="t.branch">
              <svg width="15" height="17" viewBox="0 0 16 18" stroke="currentColor" stroke-width="1.5" fill="none" aria-hidden="true">
                <circle cx="4" cy="3" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="4" cy="15" r="2"/>
                <path d="M4 5v8m8-6c0 5-8 2-8 6"/>
              </svg>{{ report.repository.branch }}
            </span>
            <span v-if="report.analysis.include.length" class="scope">· {{ t.scope }}: {{ report.analysis.include.join(', ') }}</span>
          </div>
        </div>
        <dl>
          <div v-for="[label, value] in stats" :key="label">
            <dt>{{ label }}</dt><dd>{{ value.toLocaleString(t.locale) }}</dd>
          </div>
          <div>
            <dt>{{ t.lines }}</dt>
            <dd>
              <button v-if="report.summary.totalLines" class="current-lines" :title="t.filesHint" @click="lastLayer()">
                {{ report.summary.totalLines.toLocaleString(t.locale) }}
              </button>
              <template v-else>0</template>
            </dd>
          </div>
        </dl>
      </section>
      <details v-if="original.touches || original.paths.length" class="leaders">
        <summary><span>{{ t.topDirectories }} · {{ leaders.directories }}</span> / {{ t.windowTop }}</summary>
        <p v-for="file in leaders.files" :key="file">{{ file }}</p>
        <p v-if="!leaders.files.length">{{ t.none }}</p>
      </details>
      <p v-if="report.repository.shallow" class="warning">{{ t.shallow }}</p>
      <DiagnosisBar :report="report" :original="original" :chinese="chinese" :t="t" :diagnosis="diagnosis" @metric="lastLayer" @jump="select({ kind: 'fault', from: report.snapshots[diagnosis.jump!.index].sha, to: report.snapshots[diagnosis.jump!.index+1].sha })"/>
      <ExclusionBar :patterns="patterns" :t="t" :cli="cli" @restore="restore" @clear="restore()"/>
      <StrataChart :groups="groups" :percent="percent" :report="report" :t="t" @select="select">
        <template #mode>
          <div class="chart-controls">
            <div v-if="original.paths.length" class="axis-toggle" role="group" :aria-label="t.dimension">
              <button v-for="key in dimensions" :key="key" :aria-pressed="dimension === key" @click="dimension = key">{{ t.by[key] }}</button>
            </div>
            <div class="axis-toggle" role="group" :aria-label="t.axisMode">
              <button :aria-pressed="!percent" @click="percent = false">{{ t.lineCount }}</button>
              <button :aria-pressed="percent" @click="percent = true">{{ t.share }}</button>
            </div>
          </div>
        </template>
        <TimeRange v-if="original.snapshots.length > 2" v-model="range" :snapshots="original.snapshots" :t="t"/>
      </StrataChart>
      <section v-if="report.hotspots.length || report.modifications?.length" class="hotspots">
        <div class="hotspot-heading">
          <h2>{{ fullHistory ? t.fullHotspots + ' · ' + report.hotspots.length : t.windowTop }}</h2>
          <div class="axis-toggle">
            <button :aria-pressed="!fullHistory" @click="fullHistory = false">{{ t.selection }}</button>
            <button :aria-pressed="fullHistory" @click="fullHistory = true">{{ t.fullHistory }}</button>
          </div>
        </div>
        <p v-if="!hotFiles.length">{{ t.none }}</p>
        <button v-for="item in hotFiles" :key="item.path" class="hot-file"
          @click="select({ kind: 'hotspot', path: item.path, windowCommits: fullHistory ? undefined : item.commits })">
          <code>{{ item.path }}</code>
          <time>{{ t.modified }} {{ lastChange(report, item.commits) }}</time>
          <span>{{ t.changes }} · {{ item.count }} ↗</span>
        </button>
        <button v-if="fullHistory && report.hotspots.length > 20" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? t.collapse : t.expand + ' (' + report.hotspots.length + ')' }}
        </button>
      </section>
      <DrillDrawer v-if="selected" :recent="report.recent" :report="report" :selection="selected" :t="t" :patterns="patterns" :full-report="projected" @exclude="exclude" @restore="restore" @navigate="select" @close="selected = undefined">
        <UndoToast v-if="toast" :toast="toast" :t="t" @undo="restore"/>
      </DrillDrawer>
      <UndoToast v-else-if="toast" :toast="toast" :t="t" @undo="restore"/>
    </main>
  </div>
</template>
