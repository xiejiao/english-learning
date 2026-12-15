<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { hasStudyRating, nextStudyPosition, overviewViewedCount, selectUnitOverview } from '../../services/learning/new-words'
import { createPronunciationPlayer } from '../../services/textbook/pronunciation'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import { normalizeSpelling } from '../../services/textbook/spelling'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import type { RecallMode, SelfRating, StudySession } from '../../types/learning'
import { PERSONAL_TITLE } from '../../types/personal-vocabulary'
import type { Accent } from '../../types/textbook'
import StudyBanner from '../components/StudyBanner.vue'
import StudyFeedback from '../components/StudyFeedback.vue'

const route = useRoute()
const router = useRouter()
const catalog = useTextbookStore()
const learning = useLearningStore()
const player = createPronunciationPlayer()
const requestedId = typeof route.params.unitId === 'string' ? route.params.unitId : ''
const overview = route.name === 'student-unit-overview'
const personal = route.name === 'student-personal-learn'
const requestedUnit = computed(() => catalog.units.find((entry) => entry.id === requestedId))
const canStart = computed(() => {
  if (personal) return learning.canLearnPersonal
  const unit = requestedUnit.value
  if (overview) return !!unit && selectUnitOverview(unit).length > 0
  return requestedId ? !!unit && learning.hasNewWords(unit) : !!learning.nextWord
})
const savedSession = shallowRef<StudySession>()
const session = computed(() => savedSession.value
  ?? (personal ? learning.personalActive : overview ? learning.overviewForUnit(requestedId)
    : requestedId ? learning.activeForUnit(requestedId) : learning.activeSession))
const item = computed(() => session.value?.items[session.value.position])
const word = computed(() => item.value?.word)
const meanings = computed(() => word.value?.meanings?.filter((meaning) => meaning?.zh?.trim()) ?? [])
const phrases = computed(() => word.value?.phrases?.filter((phrase) => phrase?.en?.trim()) ?? [])
const examples = computed(() => word.value?.examples?.filter((example) => example?.en?.trim()) ?? [])
const completedCount = computed(() => session.value?.items.filter(hasStudyRating).length ?? 0)
const progressCount = computed(() => overview && session.value ? overviewViewedCount(session.value) : completedCount.value)
const canFinish = computed(() => !!session.value?.items.length && progressCount.value === session.value.items.length)
const nextPosition = computed(() => session.value ? nextStudyPosition(session.value) : undefined)
const nextLabel = computed(() =>
  session.value && nextPosition.value !== undefined && nextPosition.value < session.value.position
    ? '回到待自评'
    : '下一个',
)
const recallMode = ref<RecallMode>('meaning')
const showDetails = ref(true)
const spelling = ref('')
const spellingRevealed = ref(false)
const spellingChecked = ref(false)
const spellingInput = ref<HTMLInputElement>()
const busy = ref(false)
const pendingAction = ref<'start' | 'finish'>()
const startedHere = ref(false)
const actionError = ref('')
const audioError = ref('')
const wordHeading = ref<HTMLElement>()
let advanceTimer: number | undefined
let disposed = false
const accents = [
  { id: 'uk', label: '英式' },
  { id: 'us', label: '美式' },
] satisfies { id: Accent; label: string }[]
const visibleAccents = computed(() => accents.filter(({ id }) => word.value?.phonetics?.[id] || word.value?.audios?.[id]))

const spellingMode = computed(() => recallMode.value === 'spelling')
const studySource = computed(() => {
  if (item.value?.personal) {
    return item.value.unitTitle === PERSONAL_TITLE ? PERSONAL_TITLE : PERSONAL_TITLE + ' · ' + item.value.unitTitle
  }
  return [catalog.textbook?.title, item.value?.unitTitle ?? requestedUnit.value?.title].filter(Boolean).join(' · ')
})
const currentRating = computed(() => item.value?.ratings?.[recallMode.value])
const rememberedLabel = computed(() => {
  const current = item.value
  const history = overview && current ? learning.progressForWord(current.unitId, current.word.id) : undefined
  const ratings = { ...history?.lastRatings, ...current?.ratings }
  const meaning = ratings.meaning === 'remembered'
  const spelling = ratings.spelling === 'remembered'
  if (meaning && spelling) return '词义和拼写都记得'
  if (meaning) return '词义已记得'
  if (spelling) return '拼写已记得'
  if (!ratings.meaning && !ratings.spelling && (current?.rating ?? history?.lastRating) === 'remembered') {
    return '旧版综合自评：记得'
  }
  return ''
})
const wordHidden = computed(() => spellingMode.value && !spellingRevealed.value)
const spellingMatches = computed(() => normalizeSpelling(spelling.value) === normalizeSpelling(word.value?.word ?? ''))
const spellingConfirmed = computed(() => spellingMode.value && spellingChecked.value && spellingRevealed.value && !!spelling.value.trim()
  && spellingMatches.value && currentRating.value === 'remembered' && !busy.value && !actionError.value)

function resetRecall() {
  cancelAutoAdvance()
  player.stop()
  audioError.value = ''
  spelling.value = ''
  spellingRevealed.value = false
  spellingChecked.value = false
}

watch([() => session.value?.id, () => session.value?.position], resetRecall)
watch([spellingInput, () => session.value?.id, () => session.value?.position], ([input]) => {
  if (input && !input.readOnly) input.focus()
}, { flush: 'post' })

onBeforeUnmount(() => {
  disposed = true
  cancelAutoAdvance()
  player.stop()
})

function cancelAutoAdvance() {
  window.clearTimeout(advanceTimer)
  advanceTimer = undefined
}

function play(accent: Accent) {
  if (!word.value || wordHidden.value) return
  audioError.value = ''
  player.play(word.value, accent, (message) => { audioError.value = message })
}

function toggleDetails() {
  showDetails.value = !showDetails.value
}

function chooseRecallMode(mode: RecallMode) {
  if (recallMode.value === mode) return
  recallMode.value = mode
  resetRecall()
}

async function checkSpelling() {
  if (spellingRevealed.value || busy.value || !spelling.value.trim()) return
  spellingChecked.value = true
  spellingRevealed.value = true
  if (spellingMatches.value) {
    void rate('remembered', false)
    return
  }
  await nextTick()
  wordHeading.value?.focus()
}

async function toggleEnglish() {
  if (busy.value) return
  if (wordHidden.value) {
    spellingRevealed.value = true
    return
  }
  resetRecall()
  await nextTick()
  spellingInput.value?.focus()
}

async function save(action: () => Promise<StudySession | undefined>, kind?: 'start' | 'finish') {
  if (busy.value) return
  busy.value = true
  pendingAction.value = kind
  actionError.value = ''
  const path = route.path
  const previous = session.value
  try {
    const next = await action()
    if (disposed || route.path !== path) return
    if (!next) {
      actionError.value = '这次没有可继续的学习记录，请重新查看学习进度。'
      return
    }
    savedSession.value = next
    if (next.status === 'completed') {
      await router.replace({ name: 'student-learning-result', params: { sessionId: next.id } }).catch(() => {})
    } else if (previous?.id !== next.id || previous.position !== next.position) {
      await nextTick()
      if (!spellingInput.value || spellingInput.value.readOnly) wordHeading.value?.focus()
    }
    return next
  } catch {
    actionError.value = '学习进度保存失败，请重试。'
  } finally {
    pendingAction.value = undefined
    busy.value = false
  }
}

function start() {
  void save(async () => {
    const next = await learning.start(requestedId || undefined, personal ? 'personal' : overview ? 'overview' : 'new')
    startedHere.value = !!next && next.items.every((entry) => !hasStudyRating(entry)) && next.position === 0
    return next
  }, 'start')
}

function move(offset: -1 | 1) {
  cancelAutoAdvance()
  const current = session.value
  if (current) void save(() => learning.move(current.id, current.position, offset))
}

async function rate(rating: SelfRating, autoAdvance = true) {
  const current = session.value
  if (!current || busy.value) return
  cancelAutoAdvance()
  const mode = recallMode.value
  const rated = await save(() => learning.rate(current.id, current.position, mode, rating))
  if (!autoAdvance || !rated || disposed || rated.status !== 'active' || rated.id !== current.id
    || rated.position !== current.position || rated.items[rated.position]?.ratings?.[mode] !== rating
    || nextStudyPosition(rated) === undefined) return

  advanceTimer = window.setTimeout(() => {
    if (session.value?.id === rated.id && session.value.position === rated.position) move(1)
  }, 1000)
}

function finish() {
  cancelAutoAdvance()
  const current = session.value
  if (current && canFinish.value) void save(() => learning.finish(current.id), 'finish')
}

function ratingText(rating?: SelfRating) {
  if (rating === 'remembered') return '记得'
  if (rating === 'forgotten') return '没记住'
  return '未评'
}
</script>

<template>
  <div class="learn-page study-flow">
    <RouterLink v-if="personal || requestedId" class="back-link" :to="{ name: personal ? 'student-personal-vocabulary' : 'student-units' }">
      <AppIcon name="back" :size="17" /> {{ personal ? '返回生词本' : '返回单元' }}
    </RouterLink>
    <CatalogState>
      <template v-if="session?.status === 'active' && item && word">
        <StudyBanner icon="book" :demo="session.isDemo" :subtitle="studySource"
          :title="personal ? '学习生词' : overview ? '整单元浏览' : startedHere ? (session.unitId ? '学习本单元' : '今日新词') : '继续学习'"
          :progress="{ label: (spellingMode ? '回忆拼写' : '回忆词义') + ' · ' + (overview ? '已浏览 ' : '已自评 ') + progressCount,
            position: session.position + 1, value: progressCount, max: session.items.length }">
          <p v-if="requestedId && item.unitId !== requestedId">这组新词还没学完，完成后可再学习所选单元。</p>
        </StudyBanner>

        <div class="actions recall-modes" role="group" aria-label="自我回忆方式">
          <button type="button" class="button secondary" :aria-pressed="!spellingMode" :disabled="busy" @click="chooseRecallMode('meaning')">
            <AppIcon name="book" :size="17" /> 回忆词义
          </button>
          <button type="button" class="button secondary" :aria-pressed="spellingMode" :disabled="busy" @click="chooseRecallMode('spelling')">
            <AppIcon name="target" :size="17" /> 回忆拼写
          </button>
        </div>
        <article class="card study-card study-book">
          <div class="word-front">
            <div class="word-heading-row" :class="{ 'has-word-toggle': spellingMode }">
              <h2 id="learn-word-title" ref="wordHeading" tabindex="-1" class="word-title" :class="{ 'word-hidden': wordHidden }" :lang="wordHidden ? undefined : 'en'">
                {{ wordHidden ? '英文已隐藏' : word.word }}
              </h2>
              <button v-if="spellingMode" class="word-visibility-toggle" type="button" :disabled="busy"
                :aria-label="wordHidden ? '显示英文' : '隐藏英文'" :title="wordHidden ? '显示英文' : '隐藏英文'"
                :aria-expanded="!wordHidden" aria-controls="learn-word-title" @click="toggleEnglish">
                <AppIcon :name="wordHidden ? 'eye-off' : 'eye'" :size="21" />
              </button>
              <span class="word-remembered-mark" role="status" :title="rememberedLabel || undefined">
                <AppIcon v-if="rememberedLabel" name="check" :size="17" />
                <span class="word-remembered-text">{{ rememberedLabel }}</span>
              </span>
            </div>
            <button type="button" class="word-page-arrow word-page-arrow--previous" aria-label="上一个" title="上一个"
              :disabled="busy || session.position === 0" @click="move(-1)">
              <AppIcon name="chevron-left" :size="22" />
            </button>
            <div v-if="!wordHidden" class="pronunciations">
              <button v-for="accent in visibleAccents" :key="accent.id" class="button pron-button" type="button" @click="play(accent.id)">
                <AppIcon name="audio" :size="18" />
                <span>{{ accent.label }}<span v-if="word.phonetics?.[accent.id]" class="phonetic"> {{ word.phonetics[accent.id] }}</span></span>
              </button>
              <button v-if="!visibleAccents.length" class="button pron-button" type="button" @click="play('us')">
                <AppIcon name="audio" :size="18" /> 播放发音
              </button>
            </div>
            <button type="button" class="word-page-arrow word-page-arrow--next" :aria-label="nextLabel" :title="nextLabel"
              :disabled="busy || nextPosition === undefined" @click="move(1)">
              <AppIcon name="chevron-right" :size="22" />
            </button>
            <p class="audio-status" role="status">{{ audioError }}</p>
          </div>
          <div class="word-details">
            <div class="word-meaning-row">
              <button v-if="!spellingMode" class="word-visibility-toggle" type="button" :aria-expanded="showDetails"
                :aria-label="showDetails ? '隐藏释义' : '显示释义'" :title="showDetails ? '隐藏释义' : '显示释义'"
                aria-controls="word-details" @click="toggleDetails">
                <AppIcon :name="showDetails ? 'eye' : 'eye-off'" :size="21" />
              </button>
              <div v-show="spellingMode || showDetails" id="word-details">
                <ul v-if="meanings.length" class="meanings">
                  <li v-for="(meaning, i) in meanings" :key="i">
                    <span v-if="!meaning.partOfSpeech && word.kind === 'expression'">短语</span>
                    {{ withPartOfSpeech(meaning.zh, meaning.partOfSpeech) }}
                  </li>
                </ul>
                <p v-else class="muted">这个词条暂无释义。</p>
                <section v-if="!wordHidden && phrases.length" class="usage">
                  <h3>常见词组</h3>
                  <ul><li v-for="(phrase, i) in phrases" :key="i"><strong lang="en">{{ phrase.en }}</strong> <span class="study-translation">{{ phrase.zh }}</span></li></ul>
                </section>
                <section v-if="!wordHidden && examples.length" class="usage">
                  <h3>例句</h3>
                  <div v-for="(example, i) in examples" :key="i" class="example">
                    <p lang="en">{{ example.en }}</p>
                    <p v-if="example.zh" class="muted study-translation">{{ example.zh }}</p>
                  </div>
                </section>
              </div>
            </div>
            <StudyFeedback v-if="spellingConfirmed" tone="success" title="拼写正确，已记为「记得」。" />
            <form v-else-if="spellingMode" class="assessment-spelling recall-spelling" @submit.prevent="checkSpelling">
              <label for="recall-spelling">看释义，试着拼出英文</label>
              <input
                id="recall-spelling"
                ref="spellingInput"
                v-model="spelling"
                lang="en"
                :readonly="spellingRevealed"
                autocomplete="off"
                autocapitalize="off"
                autocorrect="off"
                :spellcheck="false"
              />
              <p v-if="spellingRevealed" class="muted" role="status">
                {{ !spellingChecked ? '已显示正确拼写。' : spellingMatches ? '拼写一致。' : '拼写有出入，可以对照上方的英文。' }}
              </p>
              <div v-if="wordHidden" class="actions">
                <button type="submit" class="button secondary" :disabled="busy || !spelling.trim()">核对拼写</button>
              </div>
            </form>
          </div>
        </article>
        <section class="learn-rating-panel" :aria-label="spellingMode ? '拼写自评' : '词义自评'">
          <dl class="study-ratings" aria-live="polite">
            <div><dt>词义</dt><dd>{{ ratingText(item.ratings?.meaning) }}</dd></div>
            <div><dt>拼写</dt><dd>{{ ratingText(item.ratings?.spelling) }}</dd></div>
          </dl>
          <p v-if="item.rating" class="muted">旧版综合自评：{{ ratingText(item.rating) }}</p>
          <div v-if="!spellingConfirmed" class="study-recall-actions">
            <button type="button" class="button secondary recall-remember" :aria-pressed="currentRating === 'remembered'"
              :disabled="busy" @click="rate('remembered')">
              <AppIcon name="check" :size="16" /> 记得
            </button>
            <button type="button" class="button secondary recall-forget" :aria-pressed="currentRating === 'forgotten'"
              :disabled="busy" @click="rate('forgotten')"><AppIcon name="book" :size="16" /> 没记住</button>
          </div>
        </section>
        <div v-if="canFinish" class="learn-actions">
          <button type="button" class="button primary" :disabled="busy" :aria-busy="pendingAction === 'finish' || undefined" @click="finish">
            {{ pendingAction === 'finish' ? '正在保存…' : overview ? '完成浏览' : '完成本组' }}
          </button>
        </div>
      </template>
      <section v-else-if="session?.status === 'completed'" class="card state">
        <p>{{ overview ? '本单元浏览完成。' : '这组新词已学完。' }}</p>
        <RouterLink class="button primary" :to="{ name: 'student-learning-result', params: { sessionId: session.id } }">查看学习结果</RouterLink>
      </section>
      <section v-else-if="learning.status === 'error'" class="card state" role="alert">
        <p>暂时无法读取学习进度。</p>
        <button class="button secondary" type="button" @click="learning.load">重新读取</button>
      </section>
      <div v-else-if="learning.status !== 'ready'" class="card state" role="status">正在读取学习进度…</div>
      <template v-else>
        <StudyBanner icon="book" :title="personal ? '学习生词' : requestedUnit?.title ?? '今日新词'"
          :subtitle="personal ? PERSONAL_TITLE : catalog.textbook?.title" :demo="catalog.textbook?.isDemo" />
        <section class="card state">
          <p v-if="requestedId && !requestedUnit">找不到这个单元，请返回单元列表重新选择。</p>
          <p v-else-if="personal">{{ canStart ? '学习尚未自评且已有中文释义的生词。' : '暂无可学习的新生词。' }}</p>
          <p v-else-if="canStart && overview" class="muted">按教材顺序浏览本单元全部词条，可以直接翻卡，也可以选择自评。</p>
          <p v-else-if="canStart" class="muted">{{ requestedId ? '按本单元教材顺序学习。' : '优先安排当前教材单元，再按每日上限加入个人生词。' }}</p>
          <p v-else-if="!requestedId && learning.reviewLoadError">
            暂时无法确认到期任务，请到<RouterLink :to="{ name: 'student-review' }">今日复习</RouterLink>重新读取。
          </p>
          <p v-else-if="!requestedId && learning.reviewFirst">
            有到期词汇，请先<RouterLink :to="{ name: 'student-review' }">完成复习</RouterLink>。
          </p>
          <p v-else-if="!requestedId && !learning.reviewReady">正在确认到期复习任务。</p>
          <div v-else-if="!requestedId && learning.questError" role="alert">
            <p>今日计划读取失败。</p>
            <button class="button secondary" type="button" @click="learning.refreshQuest">重新读取</button>
          </div>
          <p v-else-if="!requestedId && !learning.quest" role="status">正在安排今日任务…</p>
          <p v-else>{{ overview ? '本单元暂无可浏览的词条。' : requestedUnit ? '这个单元暂无新词可学。' : '今日暂无可安排的新词。' }}</p>
          <div class="actions">
            <button v-if="canStart" class="button primary" type="button" :disabled="busy" :aria-busy="pendingAction === 'start' || undefined" @click="start">
              {{ pendingAction === 'start' ? '正在准备…' : overview ? '开始整单元浏览' : '开始新一组' }}
            </button>
            <RouterLink v-if="!personal" class="button secondary" :to="{ name: 'student-units' }">选择单元</RouterLink>
            <RouterLink v-if="!personal && learning.latestCompleted" class="button secondary"
              :to="{ name: 'student-learning-result', params: { sessionId: learning.latestCompleted.id } }">
              查看上次结果
            </RouterLink>
          </div>
        </section>
      </template>
      <p v-if="actionError" class="assessment-error study-error" role="alert">{{ actionError }}</p>
    </CatalogState>
  </div>
</template>
