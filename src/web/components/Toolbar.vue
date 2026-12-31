<script setup lang="ts">
import { nextTick, ref } from 'vue'
import CopyButton from './CopyButton.vue'
import type { ShareOptions } from '../export/share'
import type { Labels } from '../i18n/en'

const props = defineProps<{
  summary: () => string; sanitized?: boolean; remote: boolean; excluded: boolean
  t: Labels; sample: boolean; html: boolean; png: boolean
}>()
const emit = defineEmits<{ save: [format: 'html' | 'png', options?: ShareOptions] }>()
const opened = ref(false)
const dialog = ref<HTMLDialogElement>()
const options = ref<ShareOptions>({ trim: false, hideTitles: false, hideRemote: false })
async function open() {
  options.value = { trim: props.excluded, hideTitles: false, hideRemote: false }
  opened.value = true
  await nextTick()
  dialog.value!.showModal()
}
function download() {
  dialog.value!.close()
  emit('save', 'html', options.value)
}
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
      <span v-if="sanitized" class="sample sanitized">{{ t.sanitized }}</span>
      <div class="exports">
        <CopyButton :t="t" :text="summary" :label="t.copySummary"/>
        <button class="png" :disabled="!png" @click="$emit('save', 'png')">{{ t.png }}</button>
        <button class="html" aria-haspopup="dialog" :disabled="!html" @click="open">{{ t.html }}</button>
      </div>
      <dialog v-if="opened" ref="dialog" @close="opened = false" class="share" aria-labelledby="share-title" @click.self="dialog?.close()">
        <form @submit.prevent="download">
          <h2 id="share-title">{{ t.html }}<button type="button" :aria-label="t.close" @click="dialog?.close()">×</button></h2>
          <label><input v-model="options.trim" type="checkbox" :disabled="!excluded"> {{ t.trim }}</label>
          <label><input v-model="options.hideTitles" type="checkbox"> {{ t.hideTitles }}</label>
          <label v-if="remote"><input v-model="options.hideRemote" type="checkbox"> {{ t.hideRemote }}</label>
          <button class="download">{{ t.download }}</button>
        </form>
      </dialog>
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

<style scoped>
.share { padding: 0; color: var(--ink); background: var(--paper); border: 1px solid var(--rule); border-radius: 8px; }
.share::backdrop { background: #14141266; }
.share form { display: grid; gap: 14px; padding: 16px 24px 24px; }
.share h2 { justify-content: space-between; }
.share h2 button { font-size: 22px; }
.share label { display: flex; gap: 6px; align-items: center; }
.share input { accent-color: var(--accent); }
.download { background: var(--ink); color: var(--paper); margin-top: 6px; }
</style>
