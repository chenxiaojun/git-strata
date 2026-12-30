<script setup lang="ts">
import { computed } from 'vue'
import type { geometry } from '../chart/geometry'
import type { Labels } from '../i18n/en'

const props = defineProps<{ chart: ReturnType<typeof geometry>; width: number; height: number; t: Labels; percent?: boolean }>()

// 每个主刻度区间十等分，窄区间减少细分以保持可读。
function subdivisions(anchors: number[]) {
  return anchors.slice(1).flatMap((end, i) => {
    const start = anchors[i]
    const parts = Math.abs(end - start) >= 70 ? 10 : 5
    return Array.from({ length: parts - 1 }, (_, j) => ({
      pos: start + (end - start) * (j + 1) / parts,
      size: (j + 1) * 2 === parts ? 6 : 3
    }))
  })
}
const horizontal = computed(() => subdivisions([...new Set([0, ...props.chart.years.map(t => t.x), props.width])]))
const vertical = computed(() => subdivisions(props.chart.levels.map(t => t.y)))
</script>

<template>
  <g class="axes" pointer-events="none">
    <g class="grid">
      <path v-for="tick in chart.years" :key="tick.year" :d="`M${tick.x} 0v${height}`"/>
      <path v-for="tick in chart.levels" :key="tick.value" :d="`M0 ${tick.y}h${width}`"/>
    </g>
    <g class="ruler">
      <rect :width="width" :height="height" fill="none"/>
      <path v-for="{ pos, size } in horizontal" :key="'x'+pos" :d="`M${pos} 0v-${size}M${pos} ${height}v${size}`"/>
      <path v-for="{ pos, size } in vertical" :key="'y'+pos" :d="`M0 ${pos}h-${size}M${width} ${pos}h${size}`"/>
      <path v-for="tick in chart.years" :key="tick.year" :d="`M${tick.x} 0v-9M${tick.x} ${height}v9`"/>
      <path v-for="tick in chart.levels" :key="tick.value" :d="`M0 ${tick.y}h-9M${width} ${tick.y}h9`"/>
    </g>
    <text x="0" y="-20">{{ percent ? '100%' : t.unit }}</text>
    <text v-for="tick in chart.levels" :key="tick.value" text-anchor="end" x="-14" :y="tick.y+4">{{ percent ? tick.value.toFixed(1) + '%' : tick.value.toLocaleString(t.locale, { maximumFractionDigits: 3 }) }}</text>
    <text v-for="tick in chart.years" :key="tick.year" text-anchor="middle" :x="tick.x" :y="height+26">{{ tick.year }}</text>
  </g>
</template>
