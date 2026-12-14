<script setup lang="ts">
import { ref, watch } from 'vue'
import { questionKinds, questionLabels } from '../../services/assessment/questions'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { useAssessmentStore } from '../../stores/assessment'
import { useTextbookStore } from '../../stores/textbook'
import type { Mistake } from '../../types/assessment'
import StudyBanner from '../components/StudyBanner.vue'

const catalog = useTextbookStore()
const assessment = useAssessmentStore()
const records = ref<Mistake[]>([])
const loading = ref(true)
const error = ref(false)
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

async function load() {
  loading.value = true
  error.value = false
  try {
    records.value = await assessment.mistakes()
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

watch(() => catalog.status, (status) => {
  if (status === 'ready') void load()
}, { immediate: true })
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="{ name: 'student-home' }"><AppIcon name="back" :size="17" /> 返回首页</RouterLink>
    <StudyBanner icon="book" title="我的错词"
      :subtitle="catalog.textbook ? `${catalog.textbook.title}和我的生词本` : undefined" :demo="catalog.textbook?.isDemo" />
    <CatalogState>
      <p v-if="loading" class="card state" role="status">正在读取错词…</p>
      <div v-else-if="error" class="card state" role="alert">
        <p>错词读取失败，请重试。</p>
        <button class="button secondary" type="button" @click="load">重新读取</button>
      </div>
      <div v-else-if="!records.length" class="card state">
        <p>还没有错词记录。开始一次练习后，再来查看。</p>
        <RouterLink class="button secondary" :to="{ name: 'student-units' }">选择单元</RouterLink>
      </div>
      <section v-else class="card assessment-history">
        <div class="metric-row">
          <h2>共 {{ records.length }} 个错词</h2>
          <RouterLink class="button primary"
            :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'mistakes' } }">错词练习</RouterLink>
        </div>
        <ul class="assessment-list">
          <li v-for="record in records" :key="`${record.unitId}:${record.wordId}`" class="assessment-wrong-row">
            <div class="metric-row">
              <strong lang="en">{{ record.word }}</strong>
              <span>累计错 {{ record.count }} 次</span>
            </div>
            <p>{{ withPartOfSpeech(record.meaning, record.partOfSpeech) }}</p>
            <p class="muted">最近答错 {{ dateFormat.format(new Date(record.lastWrongAt)) }}</p>
            <ul class="practice-mistake-kinds">
              <template v-for="kind in questionKinds" :key="kind">
                <li v-if="record.byKind[kind]">{{ questionLabels[kind] }} {{ record.byKind[kind] }} 次</li>
              </template>
            </ul>
          </li>
        </ul>
      </section>
    </CatalogState>
  </div>
</template>
