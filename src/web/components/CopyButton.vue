<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import type { Labels } from '../i18n/en'

const props = defineProps<{ t: Labels; label: string; text: () => string }>()
const copied = ref(false)
const fallback = ref('')
let timer: ReturnType<typeof setTimeout>
onUnmounted(() => clearTimeout(timer))
async function copy() {
  const value = props.text()
  try {
    await navigator.clipboard.writeText(value)
    fallback.value = ''
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => { copied.value = false }, 1800)
  } catch {
    fallback.value = value
  }
}
</script>
<template>
  <button aria-live="polite" @click="copy">{{ copied ? t.copied : label }}</button>
  <textarea v-if="fallback" readonly :aria-label="label" :value="fallback" @focus="($event.target as HTMLTextAreaElement).select()"/>
</template>
