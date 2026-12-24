<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { assessmentAnswerLabel, asWrittenTranslation, questionLabels } from '../../services/assessment/questions'
import { assessmentScope, assessmentSetupRoute, assessmentTitle } from '../../services/assessment/session'
import { createPronunciationPlayer } from '../../services/textbook/pronunciation'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import type { SkipReason } from '../../types/assessment'
import { useAssessmentSession } from '../assessment/use-session'
import SpellingInput from '../components/SpellingInput.vue'
import SpellingFeedback from '../components/SpellingFeedback.vue'
import StudyBanner from '../components/StudyBanner.vue'
import StudyFeedback from '../components/StudyFeedback.vue'

const { assessment, session, loading, loadError, load, displayQuestion } = useAssessmentSession()
const index = ref(0)
const answer = ref('')
const saving = ref(false)
const saveError = ref('')
const audioError = ref('')
const playing = ref(false)
const played = ref(false)
const player = createPronunciationPlayer()
let audioTimeout: number | undefined
const promptHeading = ref<HTMLElement>()
const spellingInput = ref<InstanceType<typeof SpellingInput>>()
const nextButton = ref<HTMLButtonElement>()
const response = computed(() => session.value?.answers[index.value])
const savingLabel = computed(() => index.value + 1 === session.value?.questions.length ? '正在交卷…' : '正在保存…')
const canAdvance = computed(() => !!response.value && !saving.value && !session.value?.completedAt
  && !!session.value?.questions[index.value + 1])
const question = computed(() => {
  const item = session.value?.questions[index.value]
  if (!item) return undefined
  return displayQuestion(response.value ? item : asWrittenTranslation(item))
})
const unitRoute = computed(() => session.value
  ? assessmentSetupRoute(assessmentScope(session.value), session.value.unitTestTask)
  : { name: 'student-home' })
const resultRoute = computed(() => ({ name: 'student-result', params: { sessionId: session.value?.id } }))
const waitingForAudio = computed(() => question.value?.kind === 'listening' && !played.value)

async function loadPractice() {
  await load()
  index.value = session.value?.answers.length ?? 0
}

onMounted(loadPractice)
onBeforeUnmount(stopAudio)
watch([() => session.value?.id, index, loading], ([id, , pending]) => {
  if (id && !pending && !loadError.value) playAudio()
}, { flush: 'post' })
watch(spellingInput, (input) => input?.focus(), { flush: 'post' })
watch([nextButton, canAdvance], ([button, enabled]) => {
  if (enabled) button?.focus()
}, { flush: 'post' })

function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat) event.preventDefault()
}

function stopAudio() {
  window.clearTimeout(audioTimeout)
  player.stop()
  playing.value = false
}

function playAudio() {
  const target = question.value
  if (target?.kind !== 'listening' || response.value || saving.value) return
  stopAudio()
  audioError.value = ''
  played.value = false
  playing.value = true
  const fail = (message: string) => {
    stopAudio()
    audioError.value = message
  }
  audioTimeout = window.setTimeout(() => fail('发音未能播放完成，可以重播或跳过。'), 15000)
  player.play({ word: target.word, audios: target.audio?.sources }, target.audio?.accent ?? 'us', fail, () => {
    window.clearTimeout(audioTimeout)
    playing.value = false
    played.value = true
  })
}

async function submit(value: string, skipReason?: SkipReason) {
  if (!session.value || !question.value || response.value || saving.value) return
  if (!skipReason && (!value.trim() || waitingForAudio.value)) return
  stopAudio()
  saving.value = true
  saveError.value = ''
  try {
    const updated = skipReason
      ? await assessment.skip(session.value.id, index.value, skipReason)
      : await assessment.submit(session.value.id, index.value, value)
    if (!updated?.answers[index.value]) {
      saveError.value = '当前作答无法保存，请重新打开练习。'
      return
    }
    session.value = updated
    answer.value = updated.answers[index.value].value
  } catch {
    saveError.value = '答案保存失败，请重试。'
  } finally {
    saving.value = false
  }
}

async function next() {
  if (!canAdvance.value) return
  stopAudio()
  played.value = false
  audioError.value = ''
  index.value = session.value?.answers.length ?? index.value + 1
  answer.value = ''
  saveError.value = ''
  await nextTick()
  if (!spellingInput.value) promptHeading.value?.focus()
}
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="unitRoute"><AppIcon name="back" :size="17" /> {{ session?.unitTestTask ? '返回测试任务' : '返回练习' }}</RouterLink>
    <p v-if="loading" class="card state" role="status">正在读取练习…</p>
    <div v-else-if="loadError" class="card state" role="alert">
      <p>练习读取失败，请重试。</p>
      <button class="button secondary" type="button" @click="loadPractice">重新读取</button>
    </div>
    <p v-else-if="!session" class="card state">当前成员找不到这条练习记录。</p>
    <template v-else>
      <StudyBanner icon="target" :title="assessmentTitle(session)" :subtitle="session.textbookTitle" :demo="session.isDemo"
        :progress="{ label: question ? questionLabels[question.kind] : '练习已完成',
          position: !question || response ? session.answers.length : index + 1,
          value: session.answers.length, max: session.questions.length }">
        <p v-if="session.generation && session.questions.length < session.generation.requested">
          实际生成 {{ session.questions.length }} 题。题源不足或释义、选项条件不满足的词条已略过。
        </p>
      </StudyBanner>
      <section v-if="session.completedAt && !question" class="card state">
        <p>本轮练习已完成。</p>
        <RouterLink class="button primary" :to="resultRoute">查看成绩</RouterLink>
      </section>
      <form v-else-if="question" class="card assessment-question study-question"
        @submit.prevent="submit(answer)" @keydown.enter="ignoreHeldEnter">
        <h2 ref="promptHeading" class="assessment-prompt" tabindex="-1" :lang="question.kind === 'en-zh' ? 'en' : undefined">
          {{ question.kind === 'listening' ? '听发音，选出对应的单词' : question.kind === 'spelling'
            ? withPartOfSpeech(question.prompt, question.partOfSpeech) : question.prompt }}
        </h2>
        <div v-if="question.kind === 'listening' && !response" class="practice-audio">
          <button class="button secondary" type="button" :disabled="saving || playing" @click="playAudio">
            <AppIcon name="audio" /> {{ playing ? '正在播放…' : played || audioError ? '重播发音' : '播放发音' }}
          </button>
          <p v-if="audioError" class="assessment-error" role="status">{{ audioError }} 无法播放时可以跳过。</p>
        </div>
        <template v-if="question.kind === 'spelling'">
          <div v-if="!response" class="assessment-spelling">
            <label for="spelling-answer">根据中文释义输入英文</label>
            <SpellingInput id="spelling-answer" ref="spellingInput" v-model="answer" :disabled="saving" />
          </div>
        </template>
        <fieldset v-else-if="question.kind === 'en-zh' || question.kind === 'listening'"
          class="assessment-options" :disabled="!!response || saving || waitingForAudio">
          <legend>选择一个答案</legend>
          <button v-for="option in question.options" :key="option" class="assessment-option" type="button"
            :class="{ 'is-submitted': response?.value === option, 'is-correct': !!response && option === question.correctAnswer }"
            :lang="question.kind === 'en-zh' ? undefined : 'en'" @click="submit(option)">
            <span>{{ assessmentAnswerLabel(question, option) }}</span>
            <AppIcon v-if="response && option === question.correctAnswer" name="check" :size="18" />
          </button>
        </fieldset>

        <SpellingFeedback v-if="question.kind === 'spelling' && response"
          :word="question.correctAnswer" :correct="response.correct" :submitted="response.skipReason ? undefined : response.value"
          :message="response.skipReason === 'audio-unavailable' ? '因发音不可用已跳过' : response.skipReason ? '已跳过' : undefined"
          :auto-advance="canAdvance" @advance="next" />
        <StudyFeedback v-else-if="response" :key="index"
          :tone="response.skipReason ? 'neutral' : response.correct ? 'success' : 'retry'"
          :title="response.skipReason === 'audio-unavailable' ? '因发音不可用已跳过' : response.skipReason ? '已跳过' : response.correct ? '答对了' : '答案有出入'">
          <p v-if="!response.correct && !response.skipReason">你的答案：{{ assessmentAnswerLabel(question, response.value) }}</p>
          <p>正确答案：{{ assessmentAnswerLabel(question, question.correctAnswer) }}</p>
        </StudyFeedback>
        <p v-if="saveError" class="assessment-error" role="alert">{{ saveError }}</p>
        <div class="actions" :class="{ 'spelling-actions': !response && question.kind === 'spelling' }">
          <template v-if="!response">
            <p v-if="question.kind !== 'spelling' && saving" class="muted" role="status">{{ savingLabel }}</p>
            <button class="button secondary" type="button" :disabled="saving"
              @click="submit('', audioError ? 'audio-unavailable' : 'student-skipped')">跳过本题</button>
            <button v-if="question.kind === 'spelling'" class="button primary" type="submit"
              :disabled="saving || !answer.trim()" :aria-busy="saving || undefined">
              {{ saving ? savingLabel : '提交答案' }}
            </button>
          </template>
          <ActionLink v-else-if="session.completedAt" class="button primary" :to="resultRoute">查看成绩</ActionLink>
          <button v-else ref="nextButton" type="button" class="button primary" :disabled="!canAdvance" @click="next">下一题</button>
        </div>
      </form>
    </template>
  </div>
</template>
