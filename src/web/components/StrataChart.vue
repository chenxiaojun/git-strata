<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import type { StrataReport } from '../../shared/schema'
import { geometry, type Selection } from '../chart/geometry'
import type { Groups } from '../../shared/dimensions'
import { groupLabel, shorten } from '../chart/groups'
import { nearest } from '../chart/scale'
import { mineral } from '../chart/palette'
import type { Labels } from '../i18n/en'
import ChartAxis from './ChartAxis.vue'
import Crosshair from './Crosshair.vue'
import FaultLayer from './FaultLayer.vue'

const props = defineProps<{ report: StrataReport; t: Labels; percent?: boolean; groups?: Groups }>()
const emit = defineEmits<{ select: [selection: Selection] }>()
const touch = window.matchMedia('(hover: none), (pointer: coarse)').matches
const frame = ref<HTMLDivElement>()
const w = ref(1080)
const h = ref(470)
const pattern = useId()
const left = computed(() => {
  const peak = Math.max(0, ...props.report.snapshots.map(s => s.totalLines))
  return Math.max(56, (Math.ceil(peak / 1000) * 2).toLocaleString(props.t.locale).length * 8 + 22)
})
const right = computed(() => props.groups ? Math.min(156, Math.round(w.value * .27)) : 48)
const labelFor = (id: number) => props.groups ? groupLabel(props.groups.keys[id], props.t) : String(id)
const hint = computed(() => props.groups
  ? (props.percent ? props.t.groupShare : props.t.groupHint)[props.groups.dimension]
  : props.percent ? props.t.shareHint : props.t.linesHint)
const width = computed(() => Math.max(120, w.value - left.value - right.value))
const height = computed(() => h.value - 82)
const chart = computed(() => geometry(props.report.snapshots, props.report.cohorts, width.value, height.value, props.percent, props.groups))
const faultPositions = computed(() => new Map(props.report.snapshots.map((s,i) => [s.sha, chart.value.positions[i]])))
const hasLines = computed(() => props.report.snapshots.some(s => s.totalLines > 0))
const pointed = ref<number>()
const focused = ref<number>()
const active = computed(() => pointed.value ?? focused.value)
const hover = ref<{ index: number; y: number; year?: number }>()
watch(chart, () => { hover.value = undefined })

watch(() => props.groups?.dimension, () => { pointed.value = focused.value = undefined })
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
  const target = event.target as SVGElement
  const year = target.getAttribute('data-layer')
  return { index: nearest(chart.value.positions, x), y, year: year ? Number(year) : undefined }
}

function selectLayer(event: MouseEvent, year: number) {
  const hit = locate(event)
  if (hit) openLayer(year, hit.index)
}

function selectLegend(year: number) {
  const index = props.report.snapshots.findLastIndex((s,i) =>
    (props.groups ? props.groups.lines[i][year] : s.cohortLines[year]) > 0)
  if (index >= 0) openLayer(year, index)
}

function openLayer(year: number, index: number) {
  const sha = props.report.snapshots[index].sha
  if (props.groups) {
    const { dimension, nested, top, keys } = props.groups
    emit('select', { kind: 'group', key: keys[year], scope: { dimension, nested, top }, sha })
  } else emit('select', { kind: 'layer', year, sha })
}
</script>

<template>
  <section class="profile">
    <div class="section-title">
      <h2><span class="section-mark" aria-hidden="true">A—A′</span>{{ t.section }}<small>{{ hint }}</small></h2>
      <slot name="mode"/>
    </div>
    <div v-if="hasLines || report.faults.length" class="chart-guidance">
      <p v-if="hasLines" class="chart-hint">{{ touch ? t.touchHint : t.hint }}</p>
      <span v-if="report.faults.length" class="fault-key"><i/>{{ t.faults }} ({{ report.faults.length }}) · {{ touch ? t.touchFault : t.faultHint }}</span>
    </div>
    <div ref="frame" class="frame">
      <svg v-if="hasLines" class="plot" :data-mode="percent ? t.share : t.lineCount" :viewBox="`0 0 ${w} ${h}`" role="img" :aria-label="t.section"
        @mousemove="hover = locate($event)" @mouseleave="hover = undefined" @blur.capture="hover = undefined">
        <defs>
          <pattern :id="pattern+'-hatch'" width="7" height="7" patternUnits="userSpaceOnUse">
            <path d="M-1 1 1-1M0 7 7 0M6 8 8 6" stroke="var(--texture)" stroke-width=".8"/>
          </pattern>
          <pattern :id="pattern+'-dot'" width="7" height="6" patternUnits="userSpaceOnUse" fill="var(--texture)">
            <circle cx="1" cy="1" r=".8"/><circle cx="4.5" cy="4" r=".8"/>
          </pattern>
        </defs>
        <g :transform="`translate(${left} 40)`">
          <g v-for="(layer, i) in chart.layers" :key="layer.year"
            :class="{ muted: active !== undefined && active !== layer.year, highlighted: active === layer.year }">
            <path class="layer" :d="layer.d" :data-layer="layer.year" :data-year="groups ? undefined : layer.year"
              :data-group="groups ? labelFor(layer.year) : undefined" :fill="mineral(i, groups?.keys[i] === '')"
              @click="selectLayer($event, layer.year)"/>
            <path v-if="i%3 !== 1" :d="layer.d" :fill="`url(#${pattern}-${i%3 ? 'dot' : 'hatch'})`" pointer-events="none"/>
          </g>
          <ChartAxis :percent="percent" :chart="chart" :width="width" :height="height"/>
          <FaultLayer :faults="report.faults" :positions="faultPositions" :height="height" :t="t"
            @select="emit('select', { kind: 'fault', from: $event.from, to: $event.to })"/>
          <text v-for="label in chart.labels" :key="label.year" class="year-label" :x="width + 13"
            :y="label.y + 4" fill="var(--ink)" pointer-events="none">{{ groups ? shorten(labelFor(label.year), right - 13) : label.year }}</text>
          <Crosshair v-if="hover" :snapshot="report.snapshots[hover.index]" :year="hover.year"
            :group="groups && hover.year !== undefined ? { label: labelFor(hover.year), lines: groups.lines[hover.index][hover.year] } : undefined"
            :x="chart.positions[hover.index]" :y="hover.y" :width="width" :height="height" :t="t"/>
        </g>
      </svg>
      <p v-else class="empty">{{ report.snapshots.length ? t.zero : t.empty }}</p>
    </div>
    <slot/>
    <details v-if="report.faults.length" class="fault-events">
      <summary>{{ t.allShifts }} ({{ report.faults.length }})</summary>
      <div class="rank-heading">{{ t.net }}</div>
      <button v-for="fault in report.faults" :key="fault.interval" @click="emit('select', { kind: 'fault', from: fault.from, to: fault.to })">
        <time>{{ new Date(report.snapshots.find(s => s.sha === fault.to)!.effectiveTime * 1000).toISOString().slice(0,10) }}</time>
        <span>{{ t[fault.kind] }}</span><b>{{ fault.delta > 0 ? '+' : '' }}{{ fault.delta.toLocaleString(t.locale) }}</b><span aria-hidden="true">→</span>
      </button>
    </details>
    <div v-if="hasLines" class="legend">
      <strong>{{ groups ? t.group[groups.dimension] : t.cohorts }}</strong>
      <button v-for="(layer, i) in chart.layers" :key="(groups?.dimension ?? 'year') + labelFor(layer.year)"
        @mouseenter="pointed = layer.year" @mouseleave="pointed = undefined"
        @focus="focused = layer.year" @blur="focused = undefined" @click="selectLegend(layer.year)">
        <i :style="{ background: mineral(i, groups?.keys[i] === '') }"/>{{ labelFor(layer.year) }}
      </button>
    </div>
  </section>
</template>
