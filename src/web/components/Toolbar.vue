<script setup lang="ts">
import type { Labels } from '../i18n/en'

defineProps<{ t: Labels; sample: boolean; html: boolean; png: boolean }>()
defineEmits<{ save: [format: 'html' | 'png'] }>()
const dark = defineModel<boolean>('dark', { required: true })
const chinese = defineModel<boolean>('chinese', { required: true })
</script>

<template>
  <header>
    <div class="wrap tools">
      <div class="wordmark">
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
          <path d="M1 9 17 2 33 9 17 16Z" fill="var(--accent)"/>
          <path d="m1 13 16 7 16-7v5l-16 7-16-7zm0 9 16 7 16-7v4l-16 7-16-7z" fill="currentColor"/>
        </svg>
        git-strata
      </div>
      <span v-if="sample" class="sample">{{ t.sample }}</span>
      <div class="exports">
        <button class="png" :disabled="!png" @click="$emit('save', 'png')">{{ t.png }}</button>
        <button class="html" :disabled="!html" @click="$emit('save', 'html')">{{ t.html }}</button>
      </div>
      <button class="language" :aria-label="t.language" :title="t.language" @click="chinese = !chinese">
        <span :class="{ active: !chinese }">EN</span><span aria-hidden="true">/</span><span :class="{ active: chinese }">ZH</span>
      </button>
      <button class="theme" :aria-label="dark ? t.light : t.dark" :title="dark ? t.light : t.dark" @click="dark = !dark">
        <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
          <g v-if="dark"><circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></g>
          <path v-else d="M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z"/>
        </svg>
      </button>
    </div>
  </header>
</template>
