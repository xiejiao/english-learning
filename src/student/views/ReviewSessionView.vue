<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import { createPronunciationPlayer } from '../../services/textbook/pronunciation'
import { useReviewStore } from '../../stores/review'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import type { ReviewGrade, ReviewLog, ReviewResponse, ReviewSession } from '../../types/review'
import SpellingInput from '../components/SpellingInput.vue'
import SpellingFeedback from '../components/SpellingFeedback.vue'
import StudyBanner from '../components/StudyBanner.vue'
import StudyFeedback from '../components/StudyFeedback.vue'

const route = useRoute()
const review = useReviewStore()
const id = String(route.params.sessionId)
const player = createPronunciationPlayer()
const session = ref<ReviewSession>()
const feedback = ref<ReviewLog>()
const spelling = ref('')
const spellingInput = ref<InstanceType<typeof SpellingInput>>()
const feedbackActions = ref<HTMLDivElement>()
const heading = ref<HTMLElement>()
const loading = ref(true)
const loadError = ref(false)
const busy = ref(false)
const error = ref('')
const item = computed(() => session.value?.items[feedback.value?.position ?? session.value.position])
const revealed = computed(() => !!feedback.value || (!!session.value && session.value.revealedPosition === session.value.position))
const resultRoute = { name: 'student-review-result', params: { sessionId: id } }
const grades: { value: ReviewGrade; text: string }[] = [
  { value: 'again', text: '没想起来' }, { value: 'hard', text: '想起来但很困难' },
  { value: 'good', text: '正常想起来' }, { value: 'easy', text: '很轻松' },
]

async function load() {
  loading.value = true
  loadError.value = false
  try {
    session.value = await review.load(id)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => player.stop())
watch(spellingInput, (input) => input?.focus(), { flush: 'post' })
watch(feedback, (log) => {
  if (log?.source === 'objective-spelling') {
    feedbackActions.value?.querySelector<HTMLElement>('button, a')?.focus()
  }
}, { flush: 'post' })

function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat) event.preventDefault()
}

function playAnswer() {
  const card = item.value
  if (!card) return
  const accent = card.audios?.uk || (!card.audios?.us && card.phonetics?.uk) ? 'uk' : 'us'
  player.play(card, accent, (message) => { error.value = message })
}

async function reveal() {
  if (busy.value || revealed.value || !session.value) return
  busy.value = true
  error.value = ''
  try {
    const saved = await review.reveal(id, session.value.position)
    if (saved) session.value = saved
  } catch {
    error.value = '无法显示答案，请重试。'
  } finally {
    busy.value = false
  }
}

async function submit(response: ReviewResponse) {
  if (busy.value || feedback.value || !session.value) return
  busy.value = true
  error.value = ''
  try {
    const saved = await review.submit(id, session.value.position, response)
    if (!saved) {
      error.value = '这张卡片暂时无法提交。请重新进入复习，或检查设备时间。'
      return
    }
    session.value = saved.session
    feedback.value = saved.log
  } catch {
    error.value = '评分保存失败，请重试。'
  } finally {
    busy.value = false
  }
}

async function next() {
  player.stop()
  feedback.value = undefined
  spelling.value = ''
  error.value = ''
  await nextTick()
  if (!spellingInput.value) heading.value?.focus()
}
</script>

<template>
  <div class="assessment-page study-flow">
    <StudyBanner class="review-session-banner" icon="clock" title="今日考核" :demo="session?.isDemo"
      :subtitle="item?.textbookId === PERSONAL_SCOPE ? '我的生词本' : undefined"
      :progress="session ? { label: item ? (item.dimension === 'meaning' ? '词义回忆' : '拼写回忆') : '本轮已完成',
        position: item ? (feedback ? feedback.position + 1 : session.position + 1) : session.position,
        value: session.position, max: session.items.length } : undefined">
      <template #heading-action>
        <RouterLink class="review-exit" :to="{ name: 'student-review' }">退出复习</RouterLink>
      </template>
    </StudyBanner>
    <p v-if="loading" class="card state" role="status">正在读取复习进度…</p>
    <div v-else-if="loadError" class="card state" role="alert">
      <p>复习进度读取失败。</p>
      <button class="button secondary" type="button" @click="load">重新读取</button>
    </div>
    <p v-else-if="!session" class="card state">当前成员找不到这轮复习。</p>
    <div v-else-if="session.interruptedAt" class="card state">
      <p>已保存这轮提交过的答案，未做的词会重新安排。</p>
      <RouterLink class="button primary" :to="{ name: 'student-review' }">查看今日考核</RouterLink>
    </div>
    <div v-else-if="session.status === 'completed' && !feedback" class="card state">
      <p>本轮复习已完成。</p>
      <RouterLink class="button primary" :to="resultRoute">查看本轮结果与剩余任务</RouterLink>
    </div>
    <section v-else-if="item" class="card assessment-question study-question" :data-dimension="item.dimension"
      @keydown.enter="ignoreHeldEnter">
      <template v-if="item.dimension === 'meaning'">
        <h2 ref="heading" class="word-title review-word" tabindex="-1" lang="en">{{ item.word }}</h2>
        <p v-if="!revealed" class="muted review-instruction">先试着回忆中文词义，再揭晓答案。</p>
        <ul v-else class="meanings review-meanings">
          <li v-for="(meaning, index) in item.meanings" :key="index">
            {{ withPartOfSpeech(meaning.zh, meaning.partOfSpeech) }}
          </li>
        </ul>
        <div v-if="!revealed" class="actions">
          <button class="button primary" type="button" :disabled="busy" @click="reveal">显示答案</button>
        </div>
        <div v-else-if="!feedback" class="study-review-grades" role="group" aria-label="词义回忆评分">
          <button v-for="grade in grades" :key="grade.value" class="button secondary" type="button" :disabled="busy"
            @click="submit({ dimension: 'meaning', grade: grade.value })">{{ grade.text }}</button>
        </div>
      </template>
      <template v-else>
        <h2 v-if="!feedback" ref="heading" class="muted review-instruction" tabindex="-1">根据中文释义输入英文</h2>
        <ul class="meanings review-meanings">
          <li v-for="(meaning, index) in item.meanings" :key="index">{{ withPartOfSpeech(meaning.zh, meaning.partOfSpeech) }}</li>
        </ul>
        <form v-if="!feedback" class="assessment-spelling" @submit.prevent="submit({ dimension: 'spelling', spelling })">
          <label for="review-spelling">英文拼写</label>
          <SpellingInput id="review-spelling" ref="spellingInput" v-model="spelling" :disabled="busy" />
          <div class="actions spelling-actions">
            <button class="button secondary" type="button" :disabled="busy"
              @click="submit({ dimension: 'spelling', spelling: '', forgot: true })">想不起来</button>
            <button class="button primary" type="submit" :disabled="busy || !spelling.trim()" :aria-busy="busy || undefined">
              {{ busy ? '正在保存…' : '提交拼写' }}
            </button>
          </div>
        </form>
      </template>
      <SpellingFeedback v-if="feedback?.source === 'objective-spelling'" :word="item.word" :correct="feedback.correct === true"
        :submitted="feedback.submitted" :message="feedback.submitted ? undefined : '这次没想起来'"
        :auto-advance="session.status !== 'completed'" @advance="next">
        <template v-if="feedback.correct === false" #default>
          <button class="button secondary" type="button" @click="playAnswer">播放正确读音</button>
        </template>
      </SpellingFeedback>
      <StudyFeedback v-else-if="feedback" :key="feedback.id" tone="neutral" title="词义评分已保存">
        <p>{{ grades.find(({ value }) => value === feedback?.grade)?.text }}</p>
      </StudyFeedback>
      <div v-if="feedback" ref="feedbackActions" class="actions review-feedback-actions">
        <RouterLink v-if="session.status === 'completed'" class="button primary" :to="resultRoute">查看本轮结果与剩余任务</RouterLink>
        <button v-else class="button primary" type="button" @click="next">下一页</button>
      </div>
      <p v-if="error" class="assessment-error" role="alert">{{ error }}</p>
    </section>
  </div>
</template>

<style scoped>
.review-exit {
  display: inline-flex;
  flex: none;
  align-self: start;
  align-items: center;
  min-height: 44px;
  padding-inline: 4px;
  color: var(--game-gold);
  font-size: .875rem;
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.review-exit:focus-visible { outline-color: var(--game-gold); }
@media (max-width: 767px) {
  .review-exit { min-height: 34px; font-size: .8rem; }
}
.review-instruction { font-size: .9rem; font-weight: 600; line-height: 1.45; }
.review-word { font-size: clamp(2.35rem, 7vw, 3rem); }
.review-meanings { color: var(--game-forest-deep); font-size: clamp(1.5rem, 4.5vw, 2rem); font-weight: 700; line-height: 1.4; }
.review-feedback-actions { justify-content: flex-end; }
</style>
