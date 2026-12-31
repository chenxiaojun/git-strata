<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Labels } from '../i18n/en'
const props = defineProps<{ patterns: string[]; t: Labels; cli: { text: string; args: string[] } }>()
defineEmits<{ restore: [pattern: string]; clear: [] }>()
const state = ref<'ready' | 'copied' | 'fallback'>('ready')
watch(() => props.cli.text, () => { state.value = 'ready' })
async function copy() {
  try {
    await navigator.clipboard.writeText(props.cli.text)
    state.value = 'copied'
  } catch { state.value = 'fallback' }
}
</script>
<template>
  <section v-if="patterns.length" class="exclusions">
    <strong>{{ t.excluded }} ({{ patterns.length }}){{ t.locale === 'zh-CN' ? '：' : ':' }}</strong>
    <button v-for="p in patterns" :key="p" class="chip" :title="t.restore + ' ' + p" @click="$emit('restore', p)">
      <code>{{ p }}</code> ×
    </button>
    <button @click="$emit('clear')">{{ t.restoreAll }}</button>
    <button aria-live="polite" @click="copy">{{ state === 'copied' ? t.copied : t.copy }}</button>
    <textarea v-if="state === 'fallback'" readonly :value="cli.text + '\n' + JSON.stringify(cli.args)" :aria-label="t.copy" @focus="($event.target as HTMLTextAreaElement).select()"/>
  </section>
</template>
