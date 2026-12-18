<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { reviewSettings } from '../../services/review/review-scheduler'
import { useReviewStore } from '../../stores/review'
import { useLearningStore } from '../../stores/learning'
import DailyCheckInStatus from './DailyCheckInStatus.vue'

const props = defineProps<{ detailed?: boolean; roundResult?: boolean }>()
const router = useRouter()
const route = useRoute()
const review = useReviewStore()
const learning = useLearningStore()
const starting = ref(false)
const error = ref('')
const category = ref<number | ''>('')
const visibleQueue = computed(() => review.overview?.queue.filter((card) => category.value === '' || card.category === category.value) ?? [])
const work = computed(() => learning.quest?.reviewWork)
const complete = computed(() => !!learning.quest?.goalCompleted)
const ready = computed(() => work.value && !complete.value ? work.value.ready : review.overview?.ready ?? 0)
const pending = computed(() => work.value && !complete.value ? work.value.pending : review.overview?.pending ?? 0)
const canStart = computed(() => !!review.overview?.activeId || (ready.value > 0 && (!props.roundResult || !complete.value)))
const canLearn = computed(() => !!(learning.nextWord || learning.activeSession))
const startLabel = computed(() => {
  if (starting.value) return '正在准备…'
  if (review.overview?.activeId) return '继续考核'
  if (complete.value) return '额外复习'
  return props.roundResult ? '继续今日考核' : '开始考核'
})
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
const refresh = () => void review.refresh()

async function start() {
  if (starting.value) return
  starting.value = true
  error.value = ''
  try {
    if (!learning.quest) await learning.refreshQuest()
    const session = await review.start()
    if (session) await router.push({ name: 'student-review-session', params: { sessionId: session.id } }).catch(() => {})
    else {
      await review.refresh()
      await learning.refreshQuest()
    }
  } catch {
    error.value = '复习无法开始，请重试。'
  } finally {
    starting.value = false
  }
}
</script>

<template>
  <section class="card assessment-start review-overview" :class="{ 'game-panel home-review': !props.detailed }" aria-label="今日考核">
    <h2 v-if="!props.roundResult" class="review-title">
      <AppIcon v-if="!props.detailed" name="clock" :size="18" />
      今日考核
    </h2>
    <div v-if="review.status === 'error'" class="state" role="alert">
      <p>暂时无法读取复习计划。</p>
      <button class="button secondary" :class="{ 'game-button': !props.detailed }" type="button" @click="refresh">重新读取</button>
    </div>
    <p v-else-if="!review.overview" class="muted" role="status">正在读取复习计划…</p>
    <template v-else>
      <template v-if="props.detailed">
        <div v-if="learning.questError" class="state" role="alert">
          <p>暂时无法确认今日是否已打卡。</p>
          <button class="button secondary" type="button" @click="learning.refreshQuest">重新读取</button>
        </div>
        <p v-else-if="props.roundResult && !learning.quest" class="muted" role="status">正在确认今日剩余任务…</p>
        <DailyCheckInStatus v-else />
      </template>
      <div v-if="!props.roundResult || canStart || canLearn" class="actions">
        <ActionLink v-if="!props.detailed" class="button game-button" :to="{ name: 'student-review' }">
          {{ review.overview.activeId ? '继续考核' : '查看今日考核' }}
        </ActionLink>
        <button v-else-if="canStart" class="button primary" type="button"
          :disabled="starting" :aria-busy="starting || undefined" @click="start">
          {{ startLabel }}
        </button>
        <ActionLink v-if="canLearn" class="button secondary" :to="{ name: 'student-learn', params: { unitId: '' } }">学习新词</ActionLink>
        <ActionLink v-if="props.detailed && !props.roundResult" class="button secondary" :to="{ name: 'student-memory-cards' }">我的记忆词卡</ActionLink>
        <RouterLink v-if="props.detailed && !props.roundResult && review.overview.latestResultId && route.params.sessionId !== review.overview.latestResultId"
          class="button secondary" :to="{ name: 'student-review-result', params: { sessionId: review.overview.latestResultId } }">
          查看上轮结果
        </RouterLink>
      </div>
      <p v-if="error" class="assessment-error" role="alert">{{ error }}</p>
      <dl v-if="!props.roundResult" class="stat-grid review-counts">
        <div :class="{ 'game-tile': !props.detailed }"><dt>{{ complete ? '额外待考' : '今日待考' }}</dt><dd>{{ pending }}</dd></div>
        <div v-if="work" :class="{ 'game-tile': !props.detailed }"><dt>新词首考</dt><dd>{{ work.initialNew }}</dd></div>
        <div v-if="work" :class="{ 'game-tile': !props.detailed }"><dt>待巩固</dt><dd>{{ work.followUp }}</dd></div>
        <div v-if="!work && review.overview.meaning" :class="{ 'game-tile': !props.detailed }"><dt>词义</dt><dd>{{ review.overview.meaning }}</dd></div>
        <div :class="{ 'game-tile': !props.detailed }"><dt>{{ props.detailed ? '今日已完成' : '今日完成' }}</dt><dd>{{ review.overview.completed }}</dd></div>
      </dl>
      <template v-if="props.detailed && !props.roundResult">
        <p class="muted">逾期 {{ review.overview.overdue }} · 今日到期 {{ review.overview.today }} · 首次复习 {{ review.overview.first }}</p>
        <p v-if="ready > reviewSettings.sessionLimit" class="muted">每轮最多考核 {{ reviewSettings.sessionLimit }} 个词。</p>
        <p v-if="!work && review.overview.pending > review.overview.ready && review.overview.nextDueAt" class="muted">
          有卡片将在今天稍后到期，最早 {{ dateTime.format(review.overview.nextDueAt) }}。
        </p>
        <p v-if="!review.overview.pending && !pending" class="muted">
          今天暂无待复习卡片。{{ review.overview.nextDueAt ? `下次到期 ${dateTime.format(review.overview.nextDueAt)}。` : '学过新词后，这里会出现首次复习任务。' }}
        </p>
        <details v-if="review.overview.pending" class="review-queue-list">
          <summary>查看待复习列表</summary>
          <label for="review-queue-category">到期类别</label>
          <select id="review-queue-category" v-model="category">
            <option value="">全部</option>
            <option :value="0">逾期</option>
            <option :value="1">今日到期</option>
            <option :value="2">首次复习</option>
          </select>
          <ul v-if="visibleQueue.length" class="assessment-list">
            <li v-for="card in visibleQueue" :key="card.id" class="assessment-history-row">
              <strong lang="en">{{ card.word }}</strong>
              <span class="muted">{{ card.unfinishedYesterday ? '昨天未做完' : card.category === 2 ? '首次考核' : dateTime.format(card.dueAt) }}</span>
            </li>
          </ul>
          <p v-else class="muted">此类暂无待复习卡片。</p>
        </details>
      </template>
    </template>
  </section>
</template>

<style scoped>
.review-counts { grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0; }
.home-review { padding: 9px; gap: 8px; }
.home-review .review-title { display: flex; align-items: center; gap: 5px; color: var(--game-forest); font-size: 1rem; }
.home-review .review-counts { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
.home-review .review-counts div { padding: 4px 1px; }
.home-review .review-counts :is(dt, dd) { color: var(--game-ink); }
.home-review .review-counts dt { font-size: .72rem; }
.home-review .review-counts dd { font: 750 1.1rem var(--game-number-font); overflow-wrap: anywhere; }
.home-review .actions .button { width: 100%; font-size: .85rem; }
.review-queue-list summary { padding-block: 10px; cursor: pointer; font-weight: 700; }
.review-queue-list select { min-height: 44px; margin-inline-start: 8px; margin-block: 6px; }
</style>
