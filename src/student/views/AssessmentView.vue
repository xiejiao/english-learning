<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { assessmentTitle, DEFAULT_PRACTICE_COUNT, scoreAssessment } from '../../services/assessment/session'
import { localStudyDay } from '../../services/learning/new-words'
import AppIcon from '../../shared/components/AppIcon.vue'
import StudyBanner from '../components/StudyBanner.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { useAssessmentStore } from '../../stores/assessment'
import { useLearningStore } from '../../stores/learning'
import { useFamilyStore } from '../../stores/family'
import { useTextbookStore } from '../../stores/textbook'
import type { AssessmentSession, PracticeScope } from '../../types/assessment'

const route = useRoute()
const router = useRouter()
const catalog = useTextbookStore()
const assessment = useAssessmentStore()
const learning = useLearningStore()
const family = useFamilyStore()
const unitId = computed(() => typeof route.params.unitId === 'string' ? route.params.unitId : '')
const unit = computed(() => catalog.units.find((item) => item.id === unitId.value))
const scope = computed<PracticeScope>(() => unitId.value ? { type: 'unit', unitId: unitId.value }
  : route.query.scope === 'mistakes' || route.query.scope === 'personal' ? { type: route.query.scope } : { type: 'today' })
const title = computed(() => scope.value.type === 'unit' ? '单元自测' : scope.value.type === 'mistakes' ? '错词练习'
  : scope.value.type === 'personal' ? '生词本练习' : '今日新词练习')
const emptyText = computed(() => scope.value.type === 'today' ? '今天还没有完成首次学习的新词。' :
  scope.value.type === 'mistakes' ? '当前范围没有可练习的错词。'
    : scope.value.type === 'personal' ? '生词本暂无可练习的词条，请先补充中文释义。' : '本单元暂无可练习的词条。')
const history = ref<AssessmentSession[]>([])
const unfinished = computed(() => history.value.find((item) => !item.completedAt
  && (scope.value.type !== 'today' || localStudyDay(new Date(item.createdAt)) === learning.today)))
const loading = ref(true)
const historyError = ref(false)
const scopeError = ref(false)
const starting = ref(false)
const startError = ref('')
const available = ref(0)
const count = ref(DEFAULT_PRACTICE_COUNT)
const countInput = ref<HTMLInputElement>()
const canStart = computed(() => !loading.value && !scopeError.value && Number.isInteger(count.value)
  && count.value >= 1 && count.value <= available.value)
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
let request = 0

async function load() {
  const ticket = ++request
  const currentScope = scope.value
  loading.value = true
  scopeError.value = false
  historyError.value = false
  startError.value = ''
  const [size, sessions] = await Promise.allSettled([
    assessment.available(currentScope),
    assessment.list(currentScope.type === 'unit' ? currentScope.unitId : undefined),
  ])
  if (ticket !== request) return

  if (size.status === 'fulfilled') {
    available.value = size.value
    count.value = Math.min(DEFAULT_PRACTICE_COUNT, available.value)
  } else {
    scopeError.value = true
  }
  if (sessions.status === 'fulfilled') {
    history.value = sessions.value.filter((item) => {
      if (currentScope.type !== 'personal' && item.textbookId && item.textbookId !== catalog.textbook?.id) return false
      return (item.scopeType ?? 'unit') === currentScope.type
    })
  } else {
    historyError.value = true
  }
  loading.value = false
}

watch([() => route.fullPath, () => catalog.status, () => scope.value.type === 'today' ? learning.today : undefined], () => {
  if (catalog.status === 'ready') void load()
}, { immediate: true })
watch(countInput, (input) => input?.focus(), { flush: 'post' })

async function start() {
  if (starting.value || !canStart.value) return
  starting.value = true
  startError.value = ''
  const location = route.fullPath
  const student = family.activeId
  try {
    const { session, generation } = await assessment.start(scope.value, count.value)
    if (route.fullPath !== location || family.activeId !== student) return
    if (!session) {
      startError.value = generation.issues.ambiguous || generation.issues['insufficient-options']
        ? '词条释义有歧义或可用选项不足，暂时无法为这个范围出题。'
        : '这个范围暂无可以用于出题的词条。'
      return
    }
    await router.push({ name: 'student-practice', params: { sessionId: session.id } }).catch(() => {})
  } catch {
    startError.value = '练习创建失败，请检查浏览器的本地存储后重试。'
  } finally {
    starting.value = false
  }
}
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="{ name: scope.type === 'personal' ? 'student-personal-vocabulary' : scope.type === 'unit' ? 'student-units' : 'student-home' }">
      <AppIcon name="back" :size="17" /> {{ scope.type === 'personal' ? '返回生词本' : scope.type === 'unit' ? '返回单元' : '返回首页' }}
    </RouterLink>
    <StudyBanner icon="target" :title="title" :subtitle="unit?.title ?? catalog.textbook?.title" :demo="catalog.textbook?.isDemo" />
    <nav class="actions practice-scope-links" aria-label="练习范围">
      <RouterLink class="button secondary" :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'today' } }">今日新词</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-units' }">选择单元</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-mistakes' }">查看错词</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-detection', params: { unitId } }">分项检测</RouterLink>
    </nav>
    <CatalogState>
      <p v-if="scope.type === 'unit' && !unit" class="card state">找不到这个单元，请返回单元列表重新选择。</p>
      <template v-else>
        <section class="card assessment-start study-question">
          <h2>综合练习</h2>
          <p class="muted">混合英译中、中译英拼写和听音辨词。释义有歧义或有效选项不够时，会改出其他可判定的题。</p>
          <RouterLink v-if="!loading && !historyError && unfinished" class="button secondary resume-practice"
            :to="{ name: 'student-practice', params: { sessionId: unfinished.id } }">
            继续上次练习（{{ unfinished.answers.length }} / {{ unfinished.questions.length }}）
          </RouterLink>
          <p v-if="loading" class="muted" role="status">正在读取可练习词条…</p>
          <div v-else-if="scopeError" class="state" role="alert">
            <p>练习范围读取失败，请重试。</p>
            <button class="button secondary" type="button" @click="load">重新读取</button>
          </div>
          <form v-else-if="available" class="assessment-spelling practice-count" @submit.prevent="start">
            <label for="practice-count">练习题量（1–{{ available }}）</label>
            <input id="practice-count" ref="countInput" v-model.number="count" type="number" inputmode="numeric" min="1" :max="available" step="1" required />
            <div class="actions">
              <button class="button primary" type="submit" :disabled="starting || !canStart" :aria-busy="starting || undefined">
                {{ starting ? '正在准备题目…' : unfinished ? '开始新一轮' : '开始练习' }}
              </button>
            </div>
          </form>
          <div v-else class="state">
            <p>{{ emptyText }}</p>
            <RouterLink v-if="scope.type === 'today'" class="button secondary" :to="{ name: 'student-learn', params: { unitId: '' } }">学习今日新词</RouterLink>
          </div>
          <p v-if="startError" class="assessment-error" role="alert">{{ startError }}</p>
        </section>
        <section class="card assessment-history">
          <h2>练习记录</h2>
          <p v-if="loading" class="muted" role="status">正在读取记录…</p>
          <div v-else-if="historyError" class="state" role="alert">
            <p>练习记录读取失败。</p>
            <button class="button secondary" type="button" @click="load">重新读取</button>
          </div>
          <ul v-else-if="history.length" class="assessment-list">
            <li v-for="item in history" :key="item.id" class="assessment-history-row">
              <div>
                <strong>{{ assessmentTitle(item) }}</strong>
                <p class="muted">
                  {{ dateFormat.format(new Date(item.createdAt)) }}
                  · {{ item.completedAt ? `答对 ${scoreAssessment(item).correct} 题` : `已处理 ${item.answers.length} / ${item.questions.length} 题` }}
                </p>
              </div>
              <RouterLink class="button secondary" :to="{ name: item.completedAt ? 'student-result' : 'student-practice', params: { sessionId: item.id } }">
                {{ item.completedAt ? '查看成绩' : '继续练习' }}
              </RouterLink>
            </li>
          </ul>
          <p v-else class="muted">这个范围还没有练习记录。</p>
        </section>
      </template>
    </CatalogState>
  </div>
</template>
