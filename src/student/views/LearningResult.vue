<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { overviewViewedCount } from '../../services/learning/new-words'
import { studyResult } from '../../services/learning/session'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import type { StudySession } from '../../types/learning'
import StudyBanner from '../components/StudyBanner.vue'
import ResultRewards from '../components/ResultRewards.vue'

const route = useRoute()
const learning = useLearningStore()
const catalog = useTextbookStore()
const session = ref<StudySession>()
const loading = ref(true)
const error = ref(false)
const result = computed(() => session.value ? studyResult(session.value) : undefined)
const evidenceIds = computed(() => session.value ? [session.value.id] : [])
const hasPersonal = computed(() => session.value?.items.some((item) => item.personal))
const hasRatings = computed(() => session.value?.items.some((item) => item.rating || item.ratings?.meaning || item.ratings?.spelling))
const nextIsReview = computed(() => !!learning.quest?.reviewWork?.pending)
const nextUnitId = computed(() => {
  const current = catalog.units.find((unit) => unit.id === session.value?.unitId)
  return current && learning.hasNewWords(current) ? current.id : ''
})
const practiceUnits = computed(() => {
  if (catalog.textbook?.id !== session.value?.textbookId) return []
  const ids = new Set(session.value?.items.map(({ unitId }) => unitId))
  return catalog.units.filter((unit) => ids.has(unit.id) && unit.words.length)
})

async function load() {
  loading.value = true
  error.value = false
  try {
    session.value = await learning.readResult(String(route.params.sessionId))
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="learn-page study-flow">
    <StudyBanner icon="spark" :title="session?.mode === 'overview' ? '整单元浏览结果' : '本次学习结果'"
      :subtitle="session?.mode === 'overview' ? session.items[0]?.unitTitle : undefined" :demo="session?.isDemo" />
    <p v-if="loading" class="card state" role="status">正在读取学习结果…</p>
    <div v-else-if="error" class="card state" role="alert">
      <p>学习结果读取失败，请重试。</p>
      <button type="button" class="button secondary" @click="load">重新读取</button>
    </div>
    <div v-else-if="!session || !result" class="card state">
      <p>当前成员找不到这条学习记录。</p>
      <RouterLink class="button secondary" :to="{ name: 'student-home' }">返回首页</RouterLink>
    </div>
    <div v-else-if="session.status === 'active'" class="card state">
      <p>{{ session.mode === 'overview' ? '本单元还没浏览完。' : '这一组还没学完。' }}</p>
      <RouterLink class="button primary"
        :to="session.mode === 'personal' ? { name: 'student-personal-learn' }
          : { name: session.mode === 'overview' && session.unitId ? 'student-unit-overview' : 'student-learn', params: { unitId: session.unitId ?? '' } }">
        {{ session.mode === 'overview' ? '继续浏览' : '继续学习' }}
      </RouterLink>
    </div>
    <template v-else>
      <section class="card score-card study-settlement">
        <ResultRewards scope="study" :user-id="session.userId" :evidence-ids="evidenceIds" />
        <p v-if="session.mode === 'overview'">本次浏览 <strong>{{ overviewViewedCount(session) }} / {{ session.items.length }}</strong> 个词条。</p>
        <dl v-if="session.mode !== 'overview' || result.learned" class="stat-grid study-result-grid">
          <div><dt>{{ session.mode === 'overview' ? '本次自评' : '本次学习' }}</dt><dd>{{ result.learned }}</dd></div>
          <div v-if="hasRatings"><dt>两项都记得</dt><dd>{{ result.bothRemembered }}</dd></div>
          <div v-if="hasRatings"><dt>待练习</dt><dd>{{ result.pending }}</dd></div>
        </dl>
        <dl v-if="hasRatings" class="study-recall-summary">
          <div>
            <dt>中文词义</dt>
            <dd>记得 {{ result.meaning.remembered }} · 没记住 {{ result.meaning.forgotten }} · 未评 {{ result.meaning.unrated }}</dd>
          </div>
          <div>
            <dt>英文拼写</dt>
            <dd>记得 {{ result.spelling.remembered }} · 没记住 {{ result.spelling.forgotten }} · 未评 {{ result.spelling.unrated }}</dd>
          </div>
        </dl>
        <p v-if="result.legacy.remembered || result.legacy.forgotten" class="muted">
          旧版综合自评：记得 {{ result.legacy.remembered }} · 没记住 {{ result.legacy.forgotten }}
        </p>
        <div class="actions">
          <RouterLink v-if="session.mode === 'overview' && session.unitId" class="button primary"
            :to="{ name: 'student-unit-overview', params: { unitId: session.unitId } }">再浏览一次</RouterLink>
          <RouterLink v-else-if="session.mode === 'personal'" class="button primary" :to="{ name: 'student-personal-vocabulary' }">返回生词本</RouterLink>
          <RouterLink v-else-if="nextIsReview" class="button primary" :to="{ name: 'student-review' }">查看今日考核</RouterLink>
          <RouterLink v-else-if="nextUnitId || learning.nextWord" class="button primary" :to="{ name: 'student-learn', params: { unitId: nextUnitId } }">继续学习</RouterLink>
          <RouterLink v-if="session.mode === 'overview'" class="button secondary" :to="{ name: 'student-units' }">返回单元</RouterLink>
          <RouterLink class="button secondary" :to="{ name: 'student-home' }">返回首页</RouterLink>
        </div>
      </section>
      <section v-if="practiceUnits.length || hasPersonal" class="card assessment-history">
        <h2>练习与自测</h2>
        <div class="actions">
          <RouterLink v-if="hasPersonal" class="button secondary"
            :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'personal' } }">练习生词本</RouterLink>
          <RouterLink v-if="practiceUnits.length" class="button secondary"
            :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'today' } }">练习今日新词</RouterLink>
          <RouterLink v-for="unit in practiceUnits" :key="unit.id" class="button secondary"
            :to="{ name: 'student-assessment', params: { unitId: unit.id } }">
            {{ practiceUnits.length === 1 ? '本单元自测' : `${unit.title}自测` }}
          </RouterLink>
        </div>
      </section>
      <p v-else-if="catalog.status === 'ready' || catalog.status === 'error'" class="card assessment-history muted">这组词暂无可进入的单元自测。</p>
    </template>
  </div>
</template>
