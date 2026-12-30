<script setup lang="ts">
import { ref } from 'vue'
const props = defineProps<{ patterns: string[]; chinese: boolean; cli: { text: string; args: string[] } }>()
defineEmits<{ restore: [pattern: string]; clear: [] }>()
const fallback = ref(false)
async function copy() { try { await navigator.clipboard.writeText(props.cli.text) } catch { fallback.value = true } }
</script>
<template>
      <section v-if="patterns.length" class="exclusions">
        <button v-for="p in patterns" :key="p" @click="$emit('restore', p)">{{ p }} ×</button>
        <button @click="$emit('clear')">{{ chinese ? '全部恢复' : 'Restore all' }}</button>
        <button @click="copy">{{ chinese ? '复制等价 CLI 命令' : 'Copy equivalent CLI command' }}</button>
        <textarea v-if="fallback" readonly :value="cli.text + '\n' + JSON.stringify(cli.args)" aria-label="CLI command"/>
      </section>
</template>
