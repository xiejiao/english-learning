<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { assessmentSetupRoute, assessmentTitle, DEFAULT_PRACTICE_COUNT, scoreAssessment } from '../../services/assessment/session'
import { localStudyDay } from '../../services/learning/new-words'
import { rewardRules, unitAssessmentMinimum, unitTestTaskCount, unitTestTaskPassPercent } from '../../services/rewards/config'
import { unitTestTaskPassed } from '../../services/rewards/unit-test'
import { countPracticeWords } from '../../services/assessment/questions'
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
const task = computed(() => scope.value.type === 'unit' && route.query.task === 'unit-test')
const title = computed(() => task.value ? '单元测试任务' : scope.value.type === 'unit' ? '单元自测' : scope.value.type === 'mistakes' ? '错词练习'
  : scope.value.type === 'personal' ? '生词本练习' : '今日新词练习')
const emptyText = computed(() => scope.value.type === 'today' ? '今天还没有完成首次学习的新词。' :
  scope.value.type === 'mistakes' ? '当前范围没有可练习的错词。'
    : scope.value.type === 'personal' ? '生词本暂无可练习的词条，请先补充中文释义。' : '本单元暂无可练习的词条。')
const history = ref<AssessmentSession[]>([])
const passed = computed(() => history.value.find(unitTestTaskPassed))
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
const minimum = computed(() => scope.value.type === 'unit' && !catalog.textbook?.isDemo ? unitAssessmentMinimum : 1)
const canStart = computed(() => !loading.value && !scopeError.value && Number.isInteger(count.value)
  && count.value >= minimum.value && count.value <= available.value)
const taskQuestionCount = computed(() => Math.min(unitTestTaskCount,
  countPracticeWords(unit.value?.words.map((word) => ({ word, unitId: unitId.value })) ?? [])))
const taskUnlocked = computed(() => {
  const current = unit.value
  return !catalog.textbook?.isDemo && current && learning.status === 'ready'
    && !!current.words.length && learning.countInUnit(current) === current.words.length
})
const canStartTask = computed(() => !loading.value && !historyError.value && !passed.value
  && taskUnlocked.value && taskQuestionCount.value >= unitAssessmentMinimum)
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
let request = 0

async function load() {
  const ticket = ++request
  const currentScope = scope.value
  const isTask = task.value
  loading.value = true
  scopeError.value = false
  historyError.value = false
  startError.value = ''
  const [size, sessions] = await Promise.allSettled([
    isTask ? Promise.resolve(0) : assessment.available(currentScope),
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
      return (item.scopeType ?? 'unit') === currentScope.type && !!item.unitTestTask === isTask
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

async function reloadTask() {
  await Promise.all([load(), learning.load()])
}

async function start() {
  if (starting.value || !(task.value ? canStartTask.value : canStart.value)) return
  starting.value = true
  startError.value = ''
  const location = route.fullPath
  const student = family.activeId
  try {
    const { session, generation } = await (task.value ? assessment.startUnitTask(unitId.value) : assessment.start(scope.value, count.value))
    if (route.fullPath !== location || family.activeId !== student) return
    if (!session) {
      startError.value = generation.issues.ambiguous || generation.issues['insufficient-options']
        ? '词条释义有歧义或可用选项不足，暂时无法为这个范围出题。'
        : '这个范围暂无可以用于出题的词条。'
      return
    }
    await router.push({ name: session.completedAt ? 'student-result' : 'student-practice', params: { sessionId: session.id } }).catch(() => {})
  } catch {
    startError.value = task.value ? '暂时无法开启测试，请确认本单元已全部学完后重试。' : '练习创建失败，请检查浏览器的本地存储后重试。'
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
    <nav v-if="!task" class="actions practice-scope-links" aria-label="练习范围">
      <RouterLink class="button secondary" :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'today' } }">今日新词</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-units' }">选择单元</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-mistakes' }">查看错词</RouterLink>
      <RouterLink class="button secondary" :to="{ name: 'student-detection', params: { unitId } }">分项检测</RouterLink>
    </nav>
    <CatalogState>
      <p v-if="scope.type === 'unit' && !unit" class="card state">找不到这个单元，请返回单元列表重新选择。</p>
      <template v-else>
        <section v-if="task" class="card assessment-start study-question">
          <p v-if="loading || learning.status === 'loading'" class="muted" role="status">正在确认测试任务…</p>
          <div v-else-if="historyError || learning.status === 'error'" role="alert">
            <p>测试任务读取失败。</p>
            <button class="button secondary" type="button" @click="reloadTask">重新读取</button>
          </div>
          <template v-else-if="passed">
            <p><strong>这个单元的测试任务已完成。</strong></p>
            <RouterLink class="button primary" :to="{ name: 'student-result', params: { sessionId: passed.id } }">查看成绩</RouterLink>
          </template>
          <template v-else-if="!taskUnlocked">
            <p>学完本单元全部词条后解锁正式测试。</p>
            <RouterLink v-if="unit" class="button primary" :to="{ name: 'student-learn', params: { unitId } }">学习本单元</RouterLink>
          </template>
          <p v-else-if="taskQuestionCount < unitAssessmentMinimum">本单元可出题的词少于 {{ unitAssessmentMinimum }} 个，暂不安排测试任务。</p>
          <template v-else>
            <p>抽考 {{ taskQuestionCount }} 个词的英文拼写。全部作答且正确率达到 {{ unitTestTaskPassPercent }}% 即可完成任务。</p>
            <p class="muted">首次达标可得 {{ rewardRules['unit-test'].exp }} EXP、{{ rewardRules['unit-test'].coins }} 金币及对应的表现奖励。已发过的单元奖励只结算一次。</p>
            <div class="actions">
              <button class="button primary" type="button" :disabled="starting || !canStartTask" @click="start">
                {{ starting ? '正在准备题目…' : unfinished ? '继续单元测试' : '开始单元测试' }}
              </button>
              <RouterLink class="button secondary" :to="assessmentSetupRoute(scope)">先做单元自测</RouterLink>
            </div>
          </template>
          <p v-if="startError" class="assessment-error" role="alert">{{ startError }}</p>
        </section>
        <section v-else class="card assessment-start study-question">
          <h2>综合练习</h2>
          <p class="muted">看中文释义，默写教材中的英文单词。</p>
          <p v-if="scope.type === 'unit' && !catalog.textbook?.isDemo" class="muted">
            每天首次完成一轮单元自测可得 {{ rewardRules['unit-practice-day'].exp }} EXP。金币由正式单元测试任务发放。
          </p>
          <RouterLink v-if="!loading && !historyError && unfinished" class="button secondary resume-practice"
            :to="{ name: 'student-practice', params: { sessionId: unfinished.id } }">
            继续上次练习（{{ unfinished.answers.length }} / {{ unfinished.questions.length }}）
          </RouterLink>
          <p v-if="loading" class="muted" role="status">正在读取可练习词条…</p>
          <div v-else-if="scopeError" class="state" role="alert">
            <p>练习范围读取失败，请重试。</p>
            <button class="button secondary" type="button" @click="load">重新读取</button>
          </div>
          <form v-else-if="available >= minimum" class="assessment-spelling practice-count" @submit.prevent="start">
            <label for="practice-count">练习题量（{{ minimum }}–{{ available }}）</label>
            <input id="practice-count" ref="countInput" v-model.number="count" type="number" inputmode="numeric" :min="minimum" :max="available" step="1" required />
            <div class="actions">
              <button class="button primary" type="submit" :disabled="starting || !canStart" :aria-busy="starting || undefined">
                {{ starting ? '正在准备题目…' : unfinished ? '开始新一轮' : '开始练习' }}
              </button>
            </div>
          </form>
          <div v-else class="state">
            <p>{{ available ? `本单元可出题的词少于 ${minimum} 个，暂时无法开始自测。` : emptyText }}</p>
            <RouterLink v-if="scope.type === 'today'" class="button secondary" :to="{ name: 'student-learn', params: { unitId: '' } }">学习今日新词</RouterLink>
          </div>
          <p v-if="startError" class="assessment-error" role="alert">{{ startError }}</p>
        </section>
        <section class="card assessment-history">
          <h2>{{ task ? '测试记录' : '练习记录' }}</h2>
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
                {{ item.completedAt ? '查看成绩' : task ? '继续测试' : '继续练习' }}
              </RouterLink>
            </li>
          </ul>
          <p v-else class="muted">这个范围还没有练习记录。</p>
        </section>
      </template>
    </CatalogState>
  </div>
</template>
