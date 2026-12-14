<script setup lang="ts">
import { ref, watch } from 'vue'
import { downloadJson } from '../../services/backup/download'
import type { VocabularyIssue } from '../../services/textbook/maintenance'

const props = defineProps<{ issues: VocabularyIssue[]; filename: string }>()
const limit = ref(24)
watch(() => props.issues, () => { limit.value = 24 })

function download() {
  downloadJson({ exportedAt: new Date().toISOString(), issues: props.issues }, props.filename)
}
</script>

<template>
  <div v-if="issues.length" class="vocabulary-issues">
    <div class="actions"><button class="button secondary" type="button" @click="download">下载问题明细</button></div>
    <ul>
      <li v-for="(issue, index) in issues.slice(0, limit)" :key="index">
        <strong :class="{ 'assessment-error': issue.level === 'error' }">{{ issue.level === 'error' ? '错误' : '提示' }} · {{ issue.location }}</strong>
        <p>{{ issue.message }}</p>
      </li>
    </ul>
    <div v-if="issues.length > limit" class="actions">
      <button class="button secondary" type="button" @click="limit += 24">显示更多（{{ limit }} / {{ issues.length }}）</button>
    </div>
  </div>
</template>

<style scoped>
.vocabulary-issues { display: grid; gap: 8px; }
.vocabulary-issues ul { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; }
.vocabulary-issues li { padding-block: 6px; border-bottom: 1px solid var(--color-border); overflow-wrap: anywhere; }
</style>
