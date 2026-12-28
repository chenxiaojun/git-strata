<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import type { StrataReport } from '../shared/schema'
import type { Selection } from './chart/geometry'
import type { Preferences } from '../shared/html'
import { exportHtml } from './export/html'
import { exportPng } from './export/png'
import DrillDrawer from './components/DrillDrawer.vue'
import Toolbar from './components/Toolbar.vue'
import StrataChart from './components/StrataChart.vue'
import { en } from './i18n/en'
import { zh } from './i18n/zh'

const props = defineProps<{ report: StrataReport; sample?: boolean; shell?: string; preferences?: Preferences }>()
const emit = defineEmits<{ select: [selection: Selection] }>()
const dark = ref(props.preferences?.dark ?? false)
const chinese = ref(props.preferences?.chinese ?? false)
const selected = ref<Selection>()
const sheet = ref<HTMLElement>()
const failed = ref(false)
function select(selection: Selection) {
  selected.value = selection
  emit('select', selection)
}
async function save(format: 'html' | 'png') {
  failed.value = false
  try {
    if (format === 'html') exportHtml(props.shell!, props.report, { dark: dark.value, chinese: chinese.value })
    else await exportPng(sheet.value!.querySelector('svg.plot')!, props.report, t.value)
  } catch (error) {
    failed.value = true
    console.error(error)
  }
}
const t = computed(() => chinese.value ? zh : en)
watchEffect(() => { document.documentElement.lang = t.value.locale })
const stats = computed(() => [
  [t.value.commits, props.report.summary.commitCount],
  [t.value.files, props.report.summary.fileCount],
  [t.value.lines, props.report.summary.totalLines],
  [t.value.slices, props.report.snapshots.length]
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
      <StrataChart :report="report" :t="t" @select="select"/>
      <section v-if="report.hotspots.length" class="hotspots">
        <h2>{{ t.hotspots }} · {{ report.hotspots.length }}</h2>
        <button v-for="item in report.hotspots" :key="item.path" @click="select({ kind: 'hotspot', path: item.path })">
          <code>{{ item.path }}</code><span>{{ t.changes }} · {{ item.count }} ↗</span>
        </button>
      </section>
      <DrillDrawer v-if="selected" :report="report" :selection="selected" :t="t" @close="selected = undefined"/>
    </main>
  </div>
</template>
