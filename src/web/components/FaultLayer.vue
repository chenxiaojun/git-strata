<script setup lang="ts">
import { computed } from 'vue'
import type { Fault } from '../../shared/schema'
import type { Labels } from '../i18n/en'
import { faultColor } from '../chart/palette'

const props = defineProps<{ faults: Fault[]; positions: Map<string, number>; height: number; t: Labels }>()
const emit = defineEmits<{ select: [fault: Fault] }>()
// 断层按时间排序，相邻命中区域最多各占间距的一半。
const markers = computed(() => {
  const visible = props.faults.filter(f => f.marker)
  const xs = visible.map(f => props.positions.get(f.to)!)
  return visible.map((fault, i) => {
    const x = xs[i]
    const gap = Math.min(x - (xs[i-1] ?? -Infinity), (xs[i+1] ?? Infinity) - x)
    return { fault, x, hit: Math.max(24, Math.min(28, gap)) }
  })
})
function choose(event: MouseEvent, fallback: Fault) {
  const target = event.currentTarget as SVGGElement
  const svg = target.ownerSVGElement
  const matrix = (target.parentElement as unknown as SVGGElement)?.getScreenCTM?.()
  if (!svg || !matrix) return emit('select', fallback)
  const inverse = matrix.inverse()
  const x = inverse.a * event.clientX + inverse.c * event.clientY + inverse.e
  const closest = markers.value.reduce((best, m) => Math.abs(m.x-x) < Math.abs(best.x-x) ? m : best)
  emit('select', closest.fault)
}
const percent = (fault: Fault) => fault.rate === null ? '—' : (fault.delta > 0 ? '+' : '−') + (fault.rate * 100).toFixed(1) + '%'
</script>

<template>
  <g v-for="{ fault, x, hit } in markers" :key="fault.to" class="fault" tabindex="0" role="button" @keydown.enter.prevent="emit('select', fault)" @keydown.space.prevent="emit('select', fault)" :transform="`translate(${x} 0)`"
    :style="{ color: faultColor(fault.delta) }" @click="choose($event, fault)">
    <title>{{ t.fault }} {{ percent(fault) }} · {{ t[fault.kind] }}</title>
    <path :d="`M0 0V${height}`" stroke="transparent" :stroke-width="hit"/>
    <path :d="`M0 0V${height}`" stroke="var(--paper)" stroke-width="3" opacity=".8"/>
    <path :d="`M0 0V${height}`" stroke="currentColor" stroke-width="2" stroke-dasharray="6 4"/>
    <path :transform="`scale(${Math.min(hit/12, 1)} 1)`" d="M-6 -9H6L0 2Z" fill="currentColor"/>
  </g>
</template>
