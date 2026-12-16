<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { isDailyWordGoal } from '../../services/learning/new-words'
import { studyMinutes } from '../../services/rewards/config'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'

const learning = useLearningStore()
const catalog = useTextbookStore()
const assignedUnit = computed(() => catalog.units.find(({ id }) => id === learning.quest?.quest.preferredUnitId))
const heading = ref<HTMLElement>()
const editingGoal = ref(false)
const goalDraft = ref<number | ''>('')
const goalInput = ref<HTMLInputElement>()
const savingGoal = ref(false)
const goalError = ref('')
const canLearn = computed(() => learning.status === 'ready' && !!(learning.activeSession || learning.nextWord))
const reviewFirst = computed(() => learning.reviewFirst && !learning.activeSession)
const work = computed(() => learning.quest?.reviewWork)
const useReview = computed(() => reviewFirst.value || (!canLearn.value && !!work.value?.pending))
const reviewWait = computed(() => work.value?.nextAt ? new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(work.value.nextAt) : '')
const estimatedMinutes = computed(() => {
  if (learning.suggestedStudyMinutes) return learning.suggestedStudyMinutes
  const plan = learning.quest?.quest
  return plan?.spellingPlan ? Math.ceil(plan.words.length * 1.5 + plan.review.length * 0.5) : studyMinutes
})
const objectives = computed(() => {
  const plan = learning.quest
  if (!plan) return []
  const { words, review } = plan.quest
  const textbook = words.filter(({ personal }) => !personal)
  const units = [...new Set(textbook.map(({ title }) => title))].join('、')
  const personal = words.length - textbook.length
  return [
    ...(!plan.quest.spellingPlan ? [{ id: 'meaning', icon: 'book', title: '词义复习', subtitle: '', done: plan.progress.meaning, total: review.filter(({ dimension }) => dimension === 'meaning').length }] : []),
    { id: 'spelling', icon: 'target', title: plan.quest.spellingPlan ? '旧词考核' : '拼写复习', subtitle: '', done: plan.progress.spelling, total: review.filter(({ dimension }) => dimension === 'spelling').length },
    { id: 'textbook', icon: 'layers', title: '教材新词', subtitle: units, done: plan.progress.textbook, total: textbook.length },
    ...(personal ? [{ id: 'personal', icon: 'book', title: '个人生词', subtitle: '', done: plan.progress.personal, total: personal }] : []),
  ]
})
const newProgress = computed(() => ({
  current: (learning.quest?.progress.textbook ?? 0) + (learning.quest?.progress.personal ?? 0),
  total: learning.quest?.quest.words.length ?? 0,
}))

async function toggleGoalEditor() {
  editingGoal.value = !editingGoal.value
  goalDraft.value = learning.dailyGoal
  goalError.value = ''
  if (editingGoal.value) {
    await nextTick()
    goalInput.value?.focus()
  }
}

async function saveGoal() {
  const nextGoal = Number(goalDraft.value)
  if (savingGoal.value || !isDailyWordGoal(nextGoal)) return
  savingGoal.value = true
  goalError.value = ''
  try {
    await learning.setDailyGoal(nextGoal)
    editingGoal.value = false
  } catch {
    goalError.value = '每日目标保存失败，请重试。'
  } finally {
    savingGoal.value = false
  }
}

function focusHeading() { heading.value?.focus() }
defineExpose({ focusHeading })
</script>

<template>
  <section class="quest-board" aria-labelledby="quest-heading">
    <header class="quest-board-heading">
      <AppIcon name="target" :size="21" />
      <h2 id="quest-heading" ref="heading" tabindex="-1">今日任务</h2>
      <span v-if="estimatedMinutes" class="quest-time" title="估算的实际学习用时"><AppIcon name="clock" :size="14" /> 约 {{ estimatedMinutes }} 分钟</span>
    </header>
    <div class="quest-paper">
      <div class="actions quest-actions">
        <ActionLink v-if="useReview || canLearn" class="button game-button primary"
          :to="useReview ? { name: 'student-review' } : { name: 'student-learn', params: { unitId: '' } }">
          <AppIcon name="player" :size="16" />
          {{ useReview ? '查看今日考核' : learning.activeSession ? '继续学习' : '开始今日学习' }}
        </ActionLink>
        <ActionLink class="button game-button" :to="{ name: 'student-memory-cards' }">我的记忆词卡</ActionLink>
      </div>

      <ul v-if="objectives.length" class="quest-objectives">
        <li v-for="item in objectives" :key="item.id" :class="{ 'quest-done': item.total > 0 && item.done >= item.total }">
          <span class="game-tile quest-icon"><AppIcon :name="item.total > 0 && item.done >= item.total ? 'check' : item.icon" :size="17" /></span>
          <div><strong>{{ item.title }}</strong><small v-if="item.subtitle">{{ item.subtitle }}</small></div>
          <span v-if="item.total || (item.id !== 'meaning' && item.id !== 'spelling')"
            class="quest-count" :aria-label="'已完成 ' + item.done + '，共 ' + item.total">{{ item.done }}/{{ item.total }}</span>
          <span v-else class="quest-count">未纳入</span>
        </li>
      </ul>
      <p v-if="assignedUnit" class="quest-note">家长指定 · {{ assignedUnit.title }}</p>

      <div v-if="learning.status === 'ready'" class="quest-progress">
        <div class="quest-progress-title">
          <span>新词进度</span>
          <strong v-if="learning.quest">{{ newProgress.current }}/{{ newProgress.total }}</strong>
          <button class="quest-adjust" type="button" :aria-expanded="editingGoal" aria-controls="daily-word-goal-form"
            :disabled="savingGoal" @click="toggleGoalEditor">调整</button>
        </div>
        <progress v-if="newProgress.total" class="game-progress" :value="newProgress.current" :max="newProgress.total"
          aria-label="今日首次学习进度"></progress>
      </div>

      <form v-show="editingGoal" id="daily-word-goal-form" class="quest-goal-form" @submit.prevent="saveGoal">
        <label for="daily-word-goal">下一份每日计划的默认新词数量</label>
        <div class="actions">
          <input id="daily-word-goal" ref="goalInput" v-model.number="goalDraft" type="number" inputmode="numeric" min="1" step="1"
            required :disabled="savingGoal" />
          <button type="submit" class="button game-button" :disabled="savingGoal || !isDailyWordGoal(Number(goalDraft))">
            {{ savingGoal ? '保存中…' : '保存目标' }}
          </button>
        </div>
        <p v-if="goalError" class="quest-error" role="alert">{{ goalError }}</p>
      </form>

      <p v-if="learning.quest?.goalCompleted" class="quest-success" role="status"><AppIcon name="check" :size="18" /> 今日目标已达成</p>
      <p v-else-if="learning.quest?.quest.pressure === 'high'" class="quest-note">今天优先处理到期旧词，新词名额已减少。</p>
      <p v-else-if="learning.quest?.quest.pressure === 'very-high'" class="quest-note">复习量较大，今日优先完成复习。</p>
      <p v-if="work?.initialNew || work?.followUp" class="quest-note" role="status">
        <span v-if="work.initialNew">新词待首考 {{ work.initialNew }} 个。 </span>
        <span v-if="work.followUp">今日待巩固 {{ work.followUp }} 个。</span>
        <span v-if="work.nextAt && !work.ready">最早 {{ reviewWait }} 可做。</span>
      </p>
      <div v-if="learning.status === 'error'" class="quest-note" role="alert">
        <p>暂时无法读取学习进度。</p>
        <button type="button" class="button game-button" @click="learning.load">重新读取</button>
      </div>
      <p v-else-if="learning.status !== 'ready'" class="quest-note" role="status">正在读取学习进度…</p>
      <p v-else-if="learning.reviewLoadError && !learning.activeSession" class="quest-note">请在今日复习面板中重新读取到期任务。</p>
      <p v-else-if="!learning.reviewReady && !learning.activeSession" class="quest-note" role="status">正在确认到期复习任务。</p>
      <div v-else-if="learning.questError && !learning.activeSession" class="quest-note" role="alert">
        <p>今日计划读取失败。</p>
        <button type="button" class="button game-button" @click="learning.refreshQuest">重新读取</button>
      </div>
      <p v-else-if="!learning.quest && !learning.activeSession" class="quest-note" role="status">正在安排今日任务…</p>
      <p v-else-if="!canLearn && !useReview && !learning.quest?.goalCompleted" class="quest-note">今日暂无可安排的新词。</p>
    </div>
  </section>
</template>

<style scoped>
.quest-board {
  min-width: 0;
  background: var(--game-wood-dark);
  border: 2px solid var(--game-edge);
  padding: 0 6px 6px;
  box-shadow: var(--game-shadow);
}
.quest-board-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  margin-inline: -6px;
  padding: 6px 10px;
  background: repeating-linear-gradient(0deg, var(--game-wood) 0 19px, var(--game-wood-light) 19px 20px);
  color: var(--game-warm-white);
  border-block: 2px solid var(--game-wood-light);
}
.quest-board-heading h2 { font-size: 1.08rem; }
.quest-board-heading h2:focus-visible { outline-color: var(--game-gold); }
.quest-time { display: inline-flex; align-items: center; gap: 3px; margin-inline-start: auto; font-size: .8rem; }
.quest-paper {
  display: grid;
  gap: 10px;
  min-width: 0;
  margin-top: 4px;
  padding: 12px;
  border: 2px solid var(--game-edge);
  background: var(--game-parchment);
  color: var(--game-ink);
}
.quest-actions { gap: 5px; }
.quest-actions .button { flex: 1 1 max-content; padding: 6px 8px; font-size: .87rem; }
.quest-objectives { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
.quest-objectives li {
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) auto;
  align-items: center;
  gap: 7px;
  min-height: 43px;
  padding-block: 5px;
  border-bottom: 1px dashed var(--game-stone-edge);
}
.quest-icon { display: grid; place-items: center; align-self: start; aspect-ratio: 1; color: var(--game-muted); }
.quest-done .quest-icon { background: var(--game-leaf-light); color: var(--game-forest); }
.quest-objectives strong { font-size: .9rem; }
.quest-objectives small { display: block; color: var(--game-muted); overflow-wrap: anywhere; }
.quest-count, .quest-progress strong { font: 700 .9rem var(--game-number-font); }
.quest-progress { display: grid; gap: 4px; }
.quest-progress-title { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; font-size: .88rem; }
.quest-progress-title strong { margin-inline-start: auto; }
.quest-adjust {
  min-width: 44px;
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--game-grass);
  font-weight: 700;
  text-decoration: underline;
}
.quest-goal-form { display: grid; gap: 6px; font-size: .9rem; }
.quest-goal-form input {
  width: 90px;
  min-height: 44px;
  padding-inline: 6px;
  border: 2px solid var(--game-stone-edge);
  border-radius: 0;
  color: var(--game-ink);
  background: var(--game-warm-white);
}
.quest-note { color: var(--game-muted); font-size: .88rem; }
.quest-note .button { margin-top: 5px; }
.quest-error { color: var(--game-warning); }
.quest-success { display: flex; align-items: center; gap: 5px; color: var(--game-forest); font-weight: 700; }
</style>
