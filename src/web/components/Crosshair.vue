<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot } from '../../shared/schema'
import type { Labels } from '../i18n/en'

const props = defineProps<{
  snapshot: Snapshot; year?: number; x: number; y: number; width: number; height: number; t: Labels
}>()
const rows = computed(() => {
  const { snapshot, t, year } = props
  const date = new Date(snapshot.timestamp * 1000).toLocaleDateString(t.locale, {
    timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric'
  })
  const values = [[t.date, date], [t.total, snapshot.totalLines.toLocaleString(t.locale)]]
  if (year !== undefined) values.push([t.cohort + ' ' + year, (snapshot.cohortLines[year] ?? 0).toLocaleString(t.locale) + ' · ' + (snapshot.totalLines ? (snapshot.cohortLines[year] ?? 0) / snapshot.totalLines * 100 : 0).toFixed(1) + '%'])
  return values
})
const boxHeight = computed(() => rows.value.length * 23 + 16)
const boxWidth = computed(() => Math.max(280, ...rows.value.map(([label, value]) => 52 + (label.length + value.length) * 8)))
const left = computed(() => {
  const w = boxWidth.value
  const x = props.x + w + 14 <= props.width ? props.x + 14 : props.x - w - 14
  return Math.max(-48, Math.min(props.width + 40 - w, x))
})
const top = computed(() => Math.max(0, props.y + boxHeight.value + 12 <= props.height ? props.y + 12 : props.y - boxHeight.value - 12))
</script>

<template>
  <g class="crosshair" pointer-events="none">
    <path :d="`M${x} 0V${height}M0 ${y}H${width}`" stroke="var(--ink)" stroke-dasharray="3 3"/>
    <circle :cx="x" :cy="y" r="4" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/>
    <g :transform="`translate(${left} ${top})`">
      <rect :width="boxWidth" :height="boxHeight" fill="var(--ink)" rx="2"/>
      <g v-for="([label, value], i) in rows" :key="label" :transform="`translate(16 ${23+i*23})`" fill="var(--paper)">
        <text opacity=".8">{{ label }}</text><text text-anchor="end" :x="boxWidth - 32">{{ value }}</text>
      </g>
    </g>
  </g>
</template>
