<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { hasStudiedWord, nextStudyPosition, overviewViewedCount, selectUnitOverview } from '../../services/learning/new-words'
import { createPronunciationPlayer } from '../../services/textbook/pronunciation'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import type { StudySession } from '../../types/learning'
import StudyBanner from '../components/StudyBanner.vue'

const route = useRoute()
const router = useRouter()
const catalog = useTextbookStore()
const learning = useLearningStore()
const player = createPronunciationPlayer()
const unitId = typeof route.params.unitId === 'string' ? route.params.unitId : ''
const overview = route.name === 'student-unit-overview'
const personal = route.name === 'student-personal-learn'
const unit = computed(() => catalog.units.find(({ id }) => id === unitId))
const canStart = computed(() => personal ? learning.canLearnPersonal : overview ? !!unit.value && !!selectUnitOverview(unit.value).length
  : unitId ? !!unit.value && learning.hasNewWords(unit.value) : !!learning.nextWord)
const saved = shallowRef<StudySession>()
const session = computed(() => saved.value ?? (personal ? learning.personalActive : overview ? learning.overviewForUnit(unitId)
  : unitId ? learning.activeForUnit(unitId) : learning.activeSession))
const item = computed(() => session.value?.items[session.value.position])
const word = computed(() => item.value?.word)
const progress = computed(() => session.value ? overview ? overviewViewedCount(session.value)
  : session.value.items.filter(hasStudiedWord).length : 0)
const last = computed(() => !!session.value && nextStudyPosition(session.value) === undefined)
const busy = ref(false)
const error = ref('')
const audioError = ref('')
const title = computed(() => overview ? '整单元浏览' : personal ? '学习生词' : unit.value?.title ?? '今日新词')
let disposed = false

function play() {
  const target = word.value
  if (!target) return
  audioError.value = ''
  const accent = target.audios?.uk || (!target.audios?.us && target.phonetics?.uk) ? 'uk' : 'us'
  player.play(target, accent, (message) => { if (word.value === target) audioError.value = message })
}

watch([() => session.value?.id, () => session.value?.position], () => {
  player.stop()
  audioError.value = ''
  if (session.value?.status === 'active') play()
}, { immediate: true, flush: 'post' })
onBeforeUnmount(() => { disposed = true; player.stop() })

async function run(action: () => Promise<StudySession | undefined>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const next = await action()
    if (disposed) return
    if (!next) {
      error.value = '暂时无法学习这组词，请重试。'
      return
    }
    saved.value = next
    if (next.status === 'completed') {
      player.stop()
      await router.replace({ name: 'student-learning-result', params: { sessionId: next.id } }).catch(() => {})
    }
  } catch {
    error.value = '学习进度暂时无法保存，请重试。'
  } finally {
    busy.value = false
  }
}

function nextWord() {
  const current = session.value
  if (!current) return
  if (!overview) void run(() => learning.completeWord(current.id, current.position))
  else if (last.value) void run(() => learning.finish(current.id))
  else void run(() => learning.move(current.id, current.position, 1))
}
</script>

<template>
  <div class="study-flow learn-page">
    <CatalogState>
      <StudyBanner :title="title" icon="book" :subtitle="item?.unitTitle ?? catalog.textbook?.title" :demo="session?.isDemo ?? catalog.textbook?.isDemo"
        :progress="session ? { label: overview ? '已浏览' : '已学习', position: session.position + 1, value: progress, max: session.items.length } : undefined" />
      <template v-if="session?.status === 'active' && item && word">
        <article class="card word-card learning-card">
          <h2 lang="en">{{ word.word }}</h2>
          <div class="learning-audio">
            <span v-if="word.phonetics?.uk || word.phonetics?.us">{{ word.phonetics?.uk ?? word.phonetics?.us }}</span>
            <button class="button secondary" type="button" aria-label="播放发音" @click="play"><AppIcon name="audio" /></button>
          </div>
          <p v-if="audioError" class="muted" role="status">{{ audioError }}</p>
          <ul v-if="word.meanings.some(({ zh }) => zh.trim())" class="meanings">
            <li v-for="(meaning, index) in word.meanings.filter(({ zh }) => zh.trim())" :key="index">
              {{ withPartOfSpeech(meaning.zh, meaning.partOfSpeech) }}
            </li>
          </ul>
          <p v-else class="muted">暂无中文释义。</p>
        </article>
        <div class="actions learning-actions">
          <button class="button secondary" type="button" :disabled="busy || session.position === 0"
            @click="run(() => learning.move(session!.id, session!.position, -1))">上一张</button>
          <button class="button primary" type="button" :disabled="busy" :aria-busy="busy || undefined" @click="nextWord">
            {{ busy ? '正在保存…' : last ? (overview ? '完成浏览' : '完成学习') : '下一张' }}
          </button>
        </div>
      </template>
      <section v-else-if="session?.status === 'completed'" class="card state">
        <ActionLink class="button primary" :to="{ name: 'student-learning-result', params: { sessionId: session.id } }">查看学习结果</ActionLink>
      </section>
      <section v-else class="card state">
        <template v-if="learning.status === 'error' || learning.questError || learning.reviewLoadError">
          <p role="alert">暂时无法读取学习进度。</p>
          <button class="button secondary" type="button" @click="learning.load(); learning.refreshQuest()">重新读取</button>
        </template>
        <p v-else-if="learning.status !== 'ready' || (!unitId && !personal && (!learning.reviewReady || !learning.quest))" role="status">正在读取学习安排…</p>
        <template v-else-if="canStart">
          <button class="button primary" type="button" :disabled="busy" :aria-busy="busy || undefined"
            @click="run(() => learning.start(unitId || undefined, personal ? 'personal' : overview ? 'overview' : 'new'))">
            {{ busy ? '正在准备…' : overview ? '开始浏览' : '开始学习' }}
          </button>
        </template>
        <template v-else-if="!unitId && !personal && (learning.reviewFirst || learning.quest?.reviewWork?.pending)">
          <p>今日还有考核任务。</p>
          <ActionLink class="button primary" :to="{ name: 'student-review' }">查看今日考核</ActionLink>
        </template>
        <p v-else>{{ unitId && !unit ? '找不到这个单元。' : '目前没有可安排的新词。' }}</p>
      </section>
      <p v-if="error" class="assessment-error" role="alert">{{ error }}</p>
    </CatalogState>
  </div>
</template>

<style scoped>
.learning-card { text-align: center; padding: clamp(18px, 5vw, 40px); }
.learning-card h2 { font-size: clamp(2rem, 9vw, 3.5rem); overflow-wrap: anywhere; }
.learning-card .meanings { display: grid; justify-content: center; gap: 6px; margin: 16px 0 0; padding: 0; list-style: none; font-size: clamp(1.4rem, 5vw, 2rem); color: var(--game-forest-deep); }
.learning-audio, .learning-actions { display: flex; align-items: center; justify-content: center; gap: 8px; }
.learning-actions { justify-content: space-between; }
</style>
