<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import type { StrataReport } from '../shared/schema'
import type { Selection } from './chart/geometry'
import Toolbar from './components/Toolbar.vue'
import StrataChart from './components/StrataChart.vue'
import { en } from './i18n/en'
import { zh } from './i18n/zh'

const props = defineProps<{ report: StrataReport; sample?: boolean }>()
const emit = defineEmits<{ select: [selection: Selection] }>()
const dark = ref(false)
const chinese = ref(false)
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
  <div class="sheet" :data-theme="dark ? 'dark' : 'light'">
    <Toolbar v-model:dark="dark" v-model:chinese="chinese" :t="t" :sample="!!sample"/>
    <main class="wrap">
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
      <StrataChart :report="report" :t="t" @select="emit('select', $event)"/>
    </main>
  </div>
</template>
