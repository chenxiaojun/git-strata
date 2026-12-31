<script setup lang="ts">
import { computed } from 'vue'
import type { Snapshot } from '../../shared/schema'
import type { Labels } from '../i18n/en'
import { day, month, type Range } from '../chart/view'

const props = defineProps<{ snapshots: Snapshot[]; t: Labels }>()
const range = defineModel<Range>({ required: true })
const last = computed(() => props.snapshots.length - 1)
const format = computed(() => {
  const [start, end] = range.value.map(i => props.snapshots[i].effectiveTime)
  return end - start < 60 * 86400 ? day : month
})
const date = (index: number) => format.value(props.snapshots[index].effectiveTime)
function move(event: Event, side: 0 | 1) {
  const input = event.target as HTMLInputElement
  const [start, end] = range.value
  const next = side ? Math.max(start + 1, input.valueAsNumber) : Math.min(end - 1, input.valueAsNumber)
  input.valueAsNumber = next
  range.value = side ? [start, next] : [next, end]
}
</script>
<template>
  <div class="time-range" role="group" :aria-label="t.range">
    <time>{{ date(range[0]) }}</time>
    <div class="track" :style="{ '--start': range[0] / (last-1), '--end': (last-range[1]) / (last-1) }">
      <input type="range" min="0" :max="last-1" :value="range[0]" :aria-label="t.start"
        :aria-valuetext="date(range[0])" @input="move($event, 0)">
      <input type="range" min="1" :max="last" :value="range[1]" :aria-label="t.end"
        :aria-valuetext="date(range[1])" @input="move($event, 1)">
    </div>
    <time>{{ date(range[1]) }}</time>
    <button :disabled="range[0] === 0 && range[1] === last" @click="range = [0,last]">{{ t.reset }}</button>
  </div>
</template>
<style scoped>
.time-range { display: flex; align-items: center; gap: 12px; font: 13px var(--mono); padding: 4px 0 8px; }
button { color: var(--accent); padding: 0; }
.track { flex: 1; position: relative; height: 38px; }
/* 两条轨道错开一个手柄宽度，相邻切片仍可分别拖动。 */
.track::before, .track::after { content: ''; position: absolute; top: 17px; height: 4px; border-radius: 2px; }
.track::before { inset-inline: 10px; background: var(--rule); }
.track::after { left: calc(10px + (100% - 40px) * var(--start)); right: calc(10px + (100% - 40px) * var(--end)); background: var(--accent); }
input { position: absolute; left: 0; top: 0; width: calc(100% - 20px); height: 100%; appearance: none; margin: 0; background: transparent; pointer-events: none; z-index: 1; }
input + input { left: 20px; }
input::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; border-radius: 50%; background: var(--paper); border: 3px solid var(--accent); pointer-events: auto; cursor: grab; }
input::-moz-range-thumb { box-sizing: border-box; width: 20px; height: 20px; border-radius: 50%; background: var(--paper); border: 3px solid var(--accent); pointer-events: auto; cursor: grab; }
input:focus-visible::-webkit-slider-thumb { outline: 2px solid var(--ink); outline-offset: 2px; }
input:focus-visible::-moz-range-thumb { outline: 2px solid var(--ink); outline-offset: 2px; }
@media(max-width: 540px) {
  .time-range { gap: 7px; font-size: 11px; }
  button { font-size: 12px; }
}
</style>
