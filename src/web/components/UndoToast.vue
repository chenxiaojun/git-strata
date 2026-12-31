<script setup lang="ts">
import type { Labels } from '../i18n/en'
defineProps<{ toast: { pattern: string; path: string; lines: number }; t: Labels }>()
defineEmits<{ undo: [pattern: string] }>()
</script>
<template>
  <div class="toast" role="status">
    <span>{{ t.excluded }} <code :title="toast.path">{{ toast.path }}</code> (-{{ toast.lines.toLocaleString(t.locale) }} {{ t.lineUnit }})</span>
    <button @click="$emit('undo', toast.pattern)">{{ t.undo }}</button>
  </div>
</template>
<style scoped>
.toast { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); max-width: 94%; width: max-content; }
.drawer .toast { position: static; transform: none; align-self: center; margin: 10px; flex: none; }
.toast, span { display: flex; align-items: center; gap: 6px; }
.toast { background: var(--ink); color: var(--paper); border-radius: 5px; padding: 4px 12px; z-index: 2; }
span { min-width: 0; white-space: nowrap; font-size: 13px; }
code { overflow: hidden; text-overflow: ellipsis; }
button { white-space: nowrap; text-decoration: underline; }
</style>
