<script setup lang="ts">
import type { Attribution } from '../../shared/schema'
import type { Labels } from '../i18n/en'
defineProps<{ attribution?: Attribution; t: Labels; compact?: boolean }>()
const statuses = {
  complete: 'attributionComplete', partial: 'attributionPartial', timeout: 'attributionTimeout',
  skipped: 'attributionSkipped', invalidated: 'attributionInvalidated'
} as const
const limits: Record<string, keyof Labels> = {
  rename_boundary: 'limitRename', triggers: 'limitTriggers', trigger_paths: 'limitPaths',
  window_candidates: 'limitWindowCandidates', candidates: 'limitCandidates', shallow: 'limitShallow',
  total_time: 'limitTotalTime', total_output: 'limitTotalOutput', time: 'limitTime', output: 'limitOutput'
}
</script>
<style scoped>
small.attribution-status { display: block; margin-top: 5px; font-weight: normal; color: var(--muted); }
</style>
<template>
  <small v-if="compact && attribution" class="attribution-status"
    :title="[...attribution.limits.map(l => t[limits[l] ?? 'attributionUnknownLimit']),
      t.attributionProgress + ': ' + (attribution.enumerated ?? '—') + ' / ' + (attribution.processed ?? '—')].join(' · ')">
    {{ attribution.limits.includes('trigger_paths') ? t.manyFiles : t.attributionPartial }}
  </small>
  <div v-else class="attribution-status">
    <p>{{ attribution ? t[statuses[attribution.status]] : t.attributionMissing }}</p>
    <template v-if="attribution && attribution.status !== 'invalidated'">
      <p v-if="attribution.limits.length">{{ t.attributionLimits }}: {{ attribution.limits.map(l => t[limits[l] ?? 'attributionUnknownLimit']).join(' · ') }}</p>
      <p v-if="['partial', 'timeout', 'skipped'].includes(attribution.status)">{{ t.attributionProgress }}: {{ attribution.enumerated?.toLocaleString(t.locale) ?? '—' }} / {{ attribution.processed?.toLocaleString(t.locale) ?? '—' }}</p>
      <p v-if="attribution.status === 'complete' && !attribution.trigger && !attribution.top.length">{{ t.attributionEmpty }}</p>
    </template>
  </div>
</template>
