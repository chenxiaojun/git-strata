<script setup lang="ts">
import { computed, ref } from 'vue'
const props = defineProps<{ path: string }>()
const expanded = ref(false)
const split = computed(() => props.path.lastIndexOf('/') + 1)
</script>
<template>
  <span class="path-label" tabindex="0" :title="path" :aria-label="path" @click="expanded = !expanded" @keydown.enter.prevent="expanded = !expanded" @keydown.space.prevent="expanded = !expanded">
    <code class="short"><span>{{ path.slice(0, split) }}</span><b>{{ path.slice(split) }}</b></code>
    <code v-if="expanded" class="full">{{ path }}</code>
    <code v-else class="full preview">{{ path }}</code>
  </span>
</template>
<style scoped>
.path-label { min-width: 0; max-width: 100%; position: relative; cursor: pointer; text-align: left; }
.short { display: flex; min-width: 0; max-width: 100%; }
.short span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.short b { flex: 0 1 auto; overflow-wrap: anywhere; font-weight: normal; }
.full { display: block; overflow-wrap: anywhere; white-space: normal; }
.preview { display: none; }
.path-label:hover .preview, .path-label:focus .preview { display: block; }
</style>
