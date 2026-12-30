<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import type { StrataReport } from '../../shared/schema'
import { geometry, type Selection } from '../chart/geometry'
import { nearest } from '../chart/scale'
import { mineral } from '../chart/palette'
import type { Labels } from '../i18n/en'
import ChartAxis from './ChartAxis.vue'
import Crosshair from './Crosshair.vue'
import FaultLayer from './FaultLayer.vue'

const props = defineProps<{ report: StrataReport; t: Labels; percent?: boolean; frameIndex?: number }>()
const emit = defineEmits<{ select: [selection: Selection] }>()
const frame = ref<HTMLDivElement>()
const w = ref(1080)
const h = ref(470)
const pattern = useId()
const left = computed(() => {
  const peak = Math.max(0, ...props.report.snapshots.map(s => s.totalLines))
  return Math.max(56, (Math.ceil(peak / 1000) * 2).toLocaleString(props.t.locale).length * 8 + 22)
})
const width = computed(() => Math.max(184, w.value - left.value - 26))
const height = computed(() => h.value - 82)
const chart = computed(() => geometry(props.report.snapshots, props.report.cohorts, width.value, height.value, props.percent))
const faultPositions = computed(() => new Map(props.report.snapshots.map((s,i) => [s.sha, chart.value.positions[i]])))
const visibleFaults = computed(() => props.frameIndex === undefined ? props.report.faults : props.report.faults.filter(f => props.report.snapshots.findIndex(s => s.sha === f.to) <= props.frameIndex!))
const hasLines = computed(() => props.report.snapshots.some(s => s.totalLines > 0))
const hover = ref<{ index: number; y: number; year?: number }>()
watch([chart, () => props.frameIndex], () => { hover.value = undefined })

let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (width && height) { w.value = width; h.value = height }
  })
  observer.observe(frame.value!)
})
onUnmounted(() => observer.disconnect())

function locate(event: MouseEvent) {
  const rect = frame.value!.getBoundingClientRect()
  const x = event.clientX - rect.left - left.value
  const y = event.clientY - rect.top - 40
  if (x < 0 || x > width.value || y < 0 || y > height.value) return
  const positions = props.frameIndex === undefined ? chart.value.positions : chart.value.positions.slice(0, props.frameIndex + 1)
  if (props.frameIndex !== undefined && x > positions.at(-1)!) return
  const target = event.target as SVGElement
  const year = target.getAttribute('data-year')
  return { index: nearest(positions, x), y, year: year ? Number(year) : undefined }
}

function selectLayer(event: MouseEvent, year: number) {
  const hit = locate(event)
  if (hit) emit('select', { kind: 'layer', year, sha: props.report.snapshots[hit.index].sha })
}
</script>

<template>
  <section class="profile">
    <div class="section-title">
      <h2><span class="section-mark" aria-hidden="true">A—A′</span>{{ t.section }}<small>{{ t.locale === 'zh-CN' ? '代码按写入年份分层' : 'Lines layered by year written' }}</small></h2>
      <span v-if="report.faults.length" class="fault-key"><i/>{{ t.faults }} ({{ report.faults.length }}) · {{ t.locale === 'zh-CN' ? '存量跃迁' : 'Changes in live lines' }}</span>
    </div>
    <div ref="frame" class="frame">
      <svg v-if="hasLines" class="plot" :data-mode="percent ? '100%' : 'KLOC'" :viewBox="`0 0 ${w} ${h}`" role="img" :aria-label="t.section"
        @mousemove="hover = locate($event)" @mouseleave="hover = undefined" @blur.capture="hover = undefined">
        <defs>
          <clipPath :id="pattern+'-reveal'"><rect x="-20" y="-20" :width="frameIndex === undefined ? width+40 : chart.positions[frameIndex]+20" :height="height+40"/></clipPath>
          <pattern :id="pattern+'-hatch'" width="7" height="7" patternUnits="userSpaceOnUse">
            <path d="M-1 1 1-1M0 7 7 0M6 8 8 6" stroke="var(--texture)" stroke-width=".8"/>
          </pattern>
          <pattern :id="pattern+'-dot'" width="7" height="6" patternUnits="userSpaceOnUse" fill="var(--texture)">
            <circle cx="1" cy="1" r=".8"/><circle cx="4.5" cy="4" r=".8"/>
          </pattern>
        </defs>
        <g :transform="`translate(${left} 40)`">
          <g :clip-path="`url(#${pattern}-reveal)`"><g v-for="(layer, i) in chart.layers" :key="layer.year">
            <path class="layer" :d="layer.d" :data-year="layer.year" :fill="mineral(i)"
              @click="selectLayer($event, layer.year)"/>
            <path v-if="i%3 !== 1" :d="layer.d" :fill="`url(#${pattern}-${i%3 ? 'dot' : 'hatch'})`" pointer-events="none"/>
          </g>
          </g><ChartAxis :percent="percent" :chart="chart" :width="width" :height="height" :t="t"/>
          <FaultLayer :faults="visibleFaults" :positions="faultPositions" :height="height" :t="t"
            @select="emit('select', { kind: 'fault', from: $event.from, to: $event.to })"/>
          <text v-if="frameIndex !== undefined" class="frame-date" :x="width" y="-20" text-anchor="end" fill="var(--ink)">{{ new Date(report.snapshots[frameIndex].effectiveTime * 1000).toISOString().slice(0,10) }}</text>
          <path v-if="frameIndex !== undefined" class="playhead"  :d="`M${chart.positions[frameIndex]} 0V${height}`" stroke="var(--ink)" stroke-width="2"/>
          <Crosshair v-if="hover" :snapshot="report.snapshots[hover.index]" :year="hover.year"
            :x="chart.positions[hover.index]" :y="hover.y" :width="width" :height="height" :t="t"/>
        </g>
      </svg>
      <p v-else class="empty">{{ report.snapshots.length ? t.zero : t.empty }}</p>
    </div>
    <details v-if="report.faults.length" class="fault-events">
      <summary>{{ t.faults }} · {{ t.locale === 'zh-CN' ? '查看所有区间（标记已合组）' : 'Inspect all intervals (markers grouped)' }}</summary>
      <div class="rank-heading">{{ t.net }}</div>
      <button v-for="fault in visibleFaults" :key="fault.interval" @click="emit('select', { kind: 'fault', from: fault.from, to: fault.to })">
        <time>{{ new Date(report.snapshots.find(s => s.sha === fault.to)!.effectiveTime * 1000).toISOString().slice(0,10) }}</time>
        <span>{{ t[fault.kind] }}</span><b>{{ fault.delta > 0 ? '+' : '' }}{{ fault.delta.toLocaleString(t.locale) }}</b><span aria-hidden="true">→</span>
      </button>
    </details>
    <div v-if="hasLines" class="legend">
      <strong>{{ t.cohorts }}</strong>
      <span v-for="(layer, i) in chart.layers" :key="layer.year"><i :style="{ background: mineral(i) }"/>{{ layer.year }}</span>
    </div>
  </section>
</template>
