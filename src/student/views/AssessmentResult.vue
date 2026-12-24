<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { assessmentAnswerLabel, questionLabels } from '../../services/assessment/questions'
import { assessmentScope, assessmentSetupRoute, assessmentTitle, scoreAssessment, wrongAnswers } from '../../services/assessment/session'
import { unitTestTaskPassPercent } from '../../services/rewards/config'
import { unitTestTaskPassed } from '../../services/rewards/unit-test'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import AppIcon from '../../shared/components/AppIcon.vue'
import { useTextbookStore } from '../../stores/textbook'
import { useAssessmentSession } from '../assessment/use-session'
import StudyBanner from '../components/StudyBanner.vue'
import ResultRewards from '../components/ResultRewards.vue'

const route = useRoute()
const router = useRouter()
const { assessment, session, loading, loadError, load, displayQuestion } = useAssessmentSession()
const catalog = useTextbookStore()
const retrying = ref(false)
const retryError = ref('')
const score = computed(() => session.value ? scoreAssessment(session.value) : undefined)
const taskPassed = computed(() => !!session.value && unitTestTaskPassed(session.value))
const taskPercent = computed(() => score.value?.total ? Math.floor(score.value.correct / score.value.total * 100) : 0)
const wrong = computed(() => session.value ? wrongAnswers(session.value)
  .map(({ question, answer }) => ({ question: displayQuestion(question), answer })) : [])
const evidenceIds = computed(() => {
  const round = session.value
  return round ? [round.id, ...round.questions.flatMap(({ id }) => id ? [id] : [])] : []
})
const unitRoute = computed(() => session.value
  ? assessmentSetupRoute(assessmentScope(session.value), session.value.unitTestTask)
  : { name: 'student-home' })

onMounted(load)

async function retry(wrongOnly: boolean) {
  if (!session.value || retrying.value || catalog.status !== 'ready') return
  const id = session.value.id
  retrying.value = true
  retryError.value = ''
  try {
    const next = await assessment.retry(id, wrongOnly)
    if (!next?.session) {
      retryError.value = '当前教材里没有足够的词条可以重新出题。'
      return
    }
    if (route.name === 'student-result' && route.params.sessionId === id) {
      await router.push({ name: 'student-practice', params: { sessionId: next.session.id } })
    }
  } catch {
    retryError.value = '练习创建失败，请重试。'
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="unitRoute"><AppIcon name="back" :size="17" /> {{ session?.unitTestTask ? '返回测试任务' : '返回练习记录' }}</RouterLink>
    <p v-if="loading" class="card state" role="status">正在读取成绩…</p>
    <div v-else-if="loadError" class="card state" role="alert">
      <p>成绩读取失败，请重试。</p>
      <button class="button secondary" type="button" @click="load">重新读取</button>
    </div>
    <p v-else-if="!session || !score" class="card state">当前成员找不到这条练习记录。</p>
    <div v-else-if="!session.completedAt" class="card state">
      <p>这轮练习还没完成。</p>
      <RouterLink class="button primary" :to="{ name: 'student-practice', params: { sessionId: session.id } }">继续练习</RouterLink>
    </div>
    <template v-else>
      <StudyBanner icon="spark" :title="session.unitTestTask ? '单元测试结果' : '练习结果'" :subtitle="assessmentTitle(session)" :demo="session.isDemo" />
      <section class="card score-card study-settlement">
        <p v-if="session.unitTestTask" class="game-speech" role="status">
          <strong>{{ taskPassed ? '单元测试任务已完成' : '单元测试任务尚未达标' }}</strong>
          <span v-if="!taskPassed">。全部作答且正确率达到 {{ unitTestTaskPassPercent }}% 后即可完成。</span>
        </p>
        <ResultRewards scope="practice" :user-id="session.userId" :evidence-ids="evidenceIds" />
        <dl class="stat-grid practice-result-grid">
          <div><dt>总题数</dt><dd>{{ score.total }}</dd></div>
          <div><dt>首次答对</dt><dd>{{ score.correct }}</dd></div>
          <div><dt>答错</dt><dd>{{ score.wrong }}</dd></div>
          <div><dt>跳过</dt><dd>{{ score.skipped }}</dd></div>
          <div><dt>正确率</dt><dd>{{ session.unitTestTask ? `${taskPercent}%` : score.percent === undefined ? '暂无' : `${score.percent}%` }}</dd></div>
        </dl>
        <p class="muted">
          {{ session.unitTestTask ? `正确率按全部 ${score.total} 题计算。`
            : score.submitted ? `正确率按实际提交的 ${score.submitted} 题计算。` : '暂无正确率，这轮没有提交作答。' }}
        </p>
        <div class="actions">
          <RouterLink v-if="session.unitTestTask && !taskPassed" class="button primary" :to="unitRoute">重新测试</RouterLink>
          <button v-else-if="!session.unitTestTask" class="button primary" type="button" :disabled="retrying || catalog.status !== 'ready'" @click="retry(false)">
            {{ retrying ? '正在准备题目…' : '再练一次' }}
          </button>
          <button v-if="wrong.length" class="button secondary" type="button" :disabled="retrying || catalog.status !== 'ready'" @click="retry(true)">
            重做本轮错题
          </button>
          <RouterLink class="button secondary" :to="{ name: 'student-mistakes' }">查看错词</RouterLink>
          <RouterLink class="button secondary"
            :to="{ name: 'student-detection', params: { unitId: session.unitId ?? '' } }">分项检测</RouterLink>
          <RouterLink class="button secondary" :to="{ name: 'student-home' }">返回首页</RouterLink>
        </div>
        <p v-if="retryError" class="assessment-error" role="alert">{{ retryError }}</p>
        <p v-else-if="catalog.status === 'error'" class="muted">教材暂时无法读取，成绩仍可查看。</p>
      </section>
      <section v-if="score.breakdown.length" class="card assessment-history">
        <h2>各题型表现</h2>
        <ul class="assessment-list">
          <li v-for="row in score.breakdown" :key="row.kind" class="assessment-history-row">
            <strong>{{ questionLabels[row.kind] }}</strong>
            <span class="muted">
              作答 {{ row.submitted }} / {{ row.total }} 题 · 跳过 {{ row.skipped }} · {{ row.percent === undefined ? '暂无正确率' : `正确率 ${row.percent}%` }}
            </span>
          </li>
        </ul>
      </section>
      <section class="card assessment-history">
        <h2>本轮错词</h2>
        <ul v-if="wrong.length" class="assessment-list">
          <li v-for="{ question, answer } in wrong" :key="question.id ?? question.wordId" class="assessment-wrong-row">
            <div class="metric-row">
              <strong lang="en">{{ question.word }}</strong>
              <span>{{ questionLabels[question.kind] }}</span>
            </div>
            <p>{{ withPartOfSpeech(question.meaning, question.partOfSpeech) }}</p>
            <dl>
              <div><dt>你的答案</dt><dd>{{ assessmentAnswerLabel(question, answer.value) }}</dd></div>
              <div><dt>正确答案</dt><dd>{{ assessmentAnswerLabel(question, question.correctAnswer) }}</dd></div>
            </dl>
          </li>
        </ul>
        <p v-else class="muted">这轮没有记录到答错的词条。</p>
      </section>
    </template>
  </div>
</template>
