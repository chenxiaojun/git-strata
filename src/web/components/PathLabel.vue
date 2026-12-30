<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{ path: string }>()
const label = ref<HTMLElement>()
const expanded = ref(false)
const truncated = ref(false)
const split = computed(() => props.path.replace(/\/+$/, '').lastIndexOf('/') + 1)

function measure() {
  if (expanded.value) return
  truncated.value = Array.from(label.value!.children).some(el => el.scrollWidth > el.clientWidth)
}
let observer: ResizeObserver
onMounted(() => {
  observer = new ResizeObserver(measure)
  observer.observe(label.value!)
  measure()
})
onBeforeUnmount(() => observer.disconnect())

function toggle() {
  if (truncated.value) expanded.value = !expanded.value
}
</script>
<template>
  <code ref="label" class="path-label" :class="expanded ? 'full' : 'short'" :title="path"
    :role="truncated ? 'button' : undefined" :tabindex="truncated ? 0 : undefined"
    :aria-expanded="truncated ? expanded : undefined"
    @click="toggle" @keydown.enter.prevent="toggle" @keydown.space.prevent="toggle">
    <template v-if="expanded">{{ path }}</template>
    <template v-else>
      <span v-if="split">{{ path.slice(0, split) }}</span><b>{{ path.slice(split) }}</b>
    </template>
  </code>
</template>
<style scoped>
.path-label { min-width: 0; font: 13px/1.45 var(--mono); text-align: left; }
.path-label[role="button"] { cursor: pointer; }
.short { display: flex; flex-wrap: nowrap; overflow: hidden; }
.short > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.short span { flex: 0 1 auto; min-width: 0; }
.short b { flex: 0 0 auto; max-width: 100%; font-weight: normal; }
.short span + b { max-width: 60%; }
.full { display: block; overflow-wrap: anywhere; white-space: normal; }
</style>
