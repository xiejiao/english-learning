<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { detectionKinds, type DetectionUnit } from '../../services/assessment/detection'
import { questionLabels } from '../../services/assessment/questions'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { useAssessmentStore } from '../../stores/assessment'
import { useTextbookStore } from '../../stores/textbook'
import StudyBanner from '../components/StudyBanner.vue'

const route = useRoute()
const catalog = useTextbookStore()
const assessment = useAssessmentStore()
const unitId = ref(typeof route.params.unitId === 'string' ? route.params.unitId : '')
const units = ref<DetectionUnit[]>([])
const loading = ref(true)
const error = ref(false)
const visibleUnits = computed(() => units.value.filter((unit) => !unitId.value || unit.id === unitId.value))
const hasLegacy = computed(() => visibleUnits.value.some((unit) => unit.words.some((word) => word.results['zh-en'])))
const columns = computed(() => detectionKinds.filter((kind) => kind !== 'zh-en' || hasLegacy.value))

async function load() {
  loading.value = true
  error.value = false
  try {
    units.value = await assessment.detections()
    if (!units.value.some((unit) => unit.id === unitId.value)) unitId.value = ''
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
    <RouterLink class="back-link" :to="{ name: 'student-assessment', params: { unitId } }">
      <AppIcon name="back" :size="17" /> 返回练习
    </RouterLink>
    <StudyBanner icon="target" title="分项检测" subtitle="每项显示最近一次实际作答结果。" :demo="catalog.textbook?.isDemo" />
    <CatalogState>
      <p v-if="loading" class="card state" role="status">正在读取分项检测记录…</p>
      <div v-else-if="error" class="card state" role="alert">
        <p>分项记录读取失败，请重试。</p>
        <button class="button secondary" type="button" @click="load">重新读取</button>
      </div>
      <p v-else-if="!units.length" class="card state">这册教材暂无单元。</p>
      <template v-else>
        <div class="detection-filter">
          <label for="detection-unit">查看单元</label>
          <select id="detection-unit" v-model="unitId">
            <option value="">全部单元</option>
            <option v-for="unit in units" :key="unit.id" :value="unit.id">{{ unit.title }}</option>
          </select>
        </div>
        <section v-for="unit in visibleUnits" :key="unit.id" class="card assessment-history">
          <h2 :id="`detection-heading-${unit.id}`">{{ unit.title }}</h2>
          <table v-if="unit.words.length" class="detection-table" :aria-labelledby="`detection-heading-${unit.id}`">
            <thead>
              <tr>
                <th scope="col">词条</th>
                <th v-for="kind in columns" :key="kind" scope="col">{{ kind === 'zh-en' ? '旧版选词' : questionLabels[kind] }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="word in unit.words" :key="word.id">
                <th scope="row" lang="en">{{ withPartOfSpeech(word.word, word.partsOfSpeech) }}</th>
                <td v-for="kind in columns" :key="kind">
                  <span v-if="word.results[kind]?.correct" class="detection-correct">答对</span>
                  <span v-else-if="word.results[kind]" class="detection-incorrect">答错</span>
                  <span v-else class="muted">未测</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="muted">本单元暂无词条。</p>
        </section>
      </template>
    </CatalogState>
  </div>
</template>

<style scoped>
.detection-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.detection-filter label { font-weight: 700; }
.detection-filter select {
  max-width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  border: 2px solid var(--game-stone-edge);
  border-radius: 2px;
  background: var(--study-paper);
  color: var(--game-ink);
}
.detection-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.detection-table th, .detection-table td {
  padding: 9px 3px;
  border-bottom: 1px solid var(--game-parchment-shade);
  text-align: center;
  overflow-wrap: anywhere;
  font-size: .875rem;
}
.detection-table th:first-child { width: 40%; text-align: start; }
.detection-table tbody tr:last-child > * { border-bottom: 0; }
.detection-correct { color: var(--game-forest); font-weight: 700; }
.detection-incorrect { color: var(--game-warning); font-weight: 700; }
</style>
