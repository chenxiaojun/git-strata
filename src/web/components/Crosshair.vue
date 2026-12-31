<script setup lang="ts">
import { computed } from 'vue'
import { shorten } from '../chart/groups'
import type { Snapshot } from '../../shared/schema'
import type { Labels } from '../i18n/en'

const props = defineProps<{
  snapshot: Snapshot; year?: number; group?: { label: string; lines: number }; x: number; y: number; width: number; height: number; t: Labels
}>()
const rows = computed(() => {
  const { snapshot, t, year } = props
  const date = new Date(snapshot.timestamp * 1000).toLocaleDateString(t.locale, {
    timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric'
  })
  const values = [[t.date, date], [t.total, snapshot.totalLines.toLocaleString(t.locale)]]
  if (year !== undefined) {
    const lines = props.group?.lines ?? snapshot.cohortLines[year] ?? 0
    const label = props.group ? shorten(props.group.label, Math.min(260, props.width - 64)) : t.cohort + ' ' + year
    values.push([label, lines.toLocaleString(t.locale) + ' · ' + (snapshot.totalLines ? lines / snapshot.totalLines * 100 : 0).toFixed(1) + '%'])
  }
  return values
})
const boxHeight = computed(() => rows.value.length * 23 + 16)
const boxWidth = computed(() => Math.max(280, ...rows.value.map(([label, value]) => 52 + (label.length + value.length) * 8)))
const left = computed(() => {
  const w = boxWidth.value
  const x = props.x + w + 14 <= props.width ? props.x + 14 : props.x - w - 14
  return Math.max(-48, Math.min(props.width + (props.group ? 80 : 40) - w, x))
})
const top = computed(() => Math.max(0, props.y + boxHeight.value + 12 <= props.height ? props.y + 12 : props.y - boxHeight.value - 12))
</script>

<template>
  <g class="crosshair" pointer-events="none">
    <path :d="`M${x} 0V${height}M0 ${y}H${width}`" stroke="var(--ink)" stroke-dasharray="3 3"/>
    <circle :cx="x" :cy="y" r="4" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/>
    <g :transform="`translate(${left} ${top})`">
      <rect :width="boxWidth" :height="boxHeight" fill="var(--ink)" rx="2"/>
      <g v-for="([label, value], i) in rows" :key="i" :transform="`translate(16 ${23+i*23})`" fill="var(--paper)">
        <text opacity=".8">{{ label }}</text><text text-anchor="end" :x="boxWidth - 32">{{ value }}</text>
      </g>
    </g>
  </g>
</template>
