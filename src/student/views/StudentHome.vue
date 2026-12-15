<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import MemberAvatar from '../../shared/components/MemberAvatar.vue'
import TextbookPicker from '../../shared/components/TextbookPicker.vue'
import { useAssessmentStore } from '../../stores/assessment'
import { useFamilyStore } from '../../stores/family'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import GrowthCard from '../components/GrowthCard.vue'
import HomeWorld from '../components/HomeWorld.vue'
import QuestBoard from '../components/QuestBoard.vue'
import ReviewQueueCard from '../components/ReviewQueueCard.vue'

const family = useFamilyStore()
const catalog = useTextbookStore()
const directory = useTextbookDirectoryStore()
const learning = useLearningStore()
const assessment = useAssessmentStore()
const incorrectCount = ref<number>()
const unit = computed(() => catalog.units.find((entry) => entry.id === learning.currentUnitId))
const taskStarted = computed(() => {
  const progress = learning.quest?.progress
  return !!(progress?.textbook || progress?.personal || progress?.meaning || progress?.spelling)
})
const coins = ref<number>()
const growth = ref<InstanceType<typeof GrowthCard>>()
const world = ref<InstanceType<typeof HomeWorld>>()
const questBoard = ref<InstanceType<typeof QuestBoard>>()

watch([() => catalog.status, () => catalog.textbook?.id, () => family.activeId], async ([status], _, onCleanup) => {
  incorrectCount.value = undefined
  if (status !== 'ready') return
  let active = true
  onCleanup(() => { active = false })
  try {
    const mistakes = await assessment.mistakes()
    if (active) incorrectCount.value = mistakes.length
  } catch {
    if (active) incorrectCount.value = undefined
  }
}, { immediate: true })
</script>

<template>
  <div class="home-page">
    <GrowthCard ref="growth" :student-id="family.activeId" :goal-completed="learning.quest?.goalCompleted" :coins="coins" :day="learning.today"
      :dialog-anchor="world?.dialogAnchor">
      <template #identity>
        <div v-if="family.activeMember" class="home-identity">
          <MemberAvatar :member="family.activeMember" />
          <h1>{{ family.activeMember.name }}</h1>
        </div>
      </template>
    </GrowthCard>

    <div class="home-grid">
      <HomeWorld v-if="family.activeId" :key="family.activeId" ref="world" class="home-stage" :student-id="family.activeId"
        :task-started="taskStarted" :goal-completed="!!learning.quest?.goalCompleted" :day="learning.today"
        @balance="coins = $event" @tasks="questBoard?.focusHeading()" @badges="growth?.showBadges($event)" />

      <aside class="home-quests" aria-label="今日学习">
        <CatalogState>
          <QuestBoard ref="questBoard" />
          <ReviewQueueCard />
        </CatalogState>
      </aside>

      <div class="home-tools">
        <section class="game-panel home-unit">
          <div class="home-tool-heading">
            <AppIcon name="layers" :size="19" />
            <h2>单元进度</h2>
            <span v-if="catalog.textbook?.isDemo" class="demo-tag">演示数据</span>
          </div>
          <TextbookPicker v-if="directory.directory" label="当前教材" :books="directory.directory.textbooks"
            :selected-id="catalog.textbook?.id" :disabled="catalog.status === 'loading'" @select="catalog.select" />
          <p v-if="catalog.switchError" class="home-meta" role="alert">{{ catalog.switchError }}</p>
          <template v-if="catalog.status === 'ready'">
            <template v-if="unit">
              <div class="metric-row home-unit-progress">
                <span>{{ unit.title }}</span><strong>{{ learning.countInUnit(unit) }} / {{ unit.words.length }}</strong>
              </div>
              <progress v-if="unit.words.length" class="game-progress" :value="learning.countInUnit(unit)" :max="unit.words.length"
                aria-label="当前单元学习进度"></progress>
            </template>
            <p v-else class="home-meta">暂无单元。</p>
          </template>
          <div class="actions home-tool-actions">
            <ActionLink class="button game-button" :to="{ name: 'student-units' }">查看单元</ActionLink>
            <RouterLink v-if="learning.latestCompleted" class="button game-button"
              :to="{ name: 'student-learning-result', params: { sessionId: learning.latestCompleted.id } }">查看上次结果</RouterLink>
          </div>
        </section>

        <section class="game-panel home-stats">
          <div class="home-tool-heading"><AppIcon name="book" :size="19" /><h2>学习统计</h2></div>
          <dl class="home-stats-values">
            <div class="game-tile"><dt>已学</dt><dd>{{ learning.status === 'ready' ? learning.learnedCount : '—' }}</dd></div>
            <div class="game-tile"><dt>待练习</dt><dd>{{ learning.status === 'ready' ? learning.pendingCount : '—' }}</dd></div>
            <div class="game-tile"><dt>错词</dt><dd>{{ incorrectCount ?? '—' }}</dd></div>
          </dl>
          <p v-if="learning.status === 'ready'" class="home-meta">已浏览 {{ learning.viewedCount }} 个词条</p>
          <div class="actions home-tool-actions">
            <RouterLink class="button game-button" :to="{ name: 'student-personal-vocabulary' }">我的生词本</RouterLink>
            <RouterLink class="button game-button" :to="{ name: 'student-mistakes' }">查看错词</RouterLink>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.home-page, .home-grid, .home-quests, .home-tools { display: grid; gap: 12px; min-width: 0; align-content: start; }
.home-page { gap: 14px; }
.home-grid { grid-template-areas: 'world' 'quests' 'tools'; align-items: start; }
.home-stage { grid-area: world; }
.home-quests { grid-area: quests; }
.home-tools { grid-area: tools; }
.home-identity { grid-area: identity; display: flex; align-items: center; min-width: 0; gap: 7px; }
.home-identity :deep(.avatar) {
  width: 35px;
  height: 35px;
  border: 2px solid var(--game-leaf);
  border-radius: 1px;
  background: var(--game-forest-deep);
  color: var(--game-gold);
  box-shadow: inset 0 -3px var(--game-edge);
}
.home-identity h1 { font-size: clamp(1.05rem, 3vw, 1.3rem); }
.home-unit, .home-stats { display: grid; min-width: 0; align-content: start; gap: 8px; padding: 11px; }
.home-tool-heading { display: flex; align-items: center; gap: 6px; color: var(--game-forest); }
.home-tool-heading h2 { font-size: 1rem; }
.home-unit :deep(.textbook-picker) { display: grid; gap: 3px; font-size: .82rem; color: var(--game-muted); }
.home-unit :deep(.textbook-picker select) {
  width: 100%; min-height: 44px; padding-inline: 6px; border: 2px solid var(--game-stone-edge);
  border-radius: 0; background: var(--game-warm-white); color: var(--game-ink);
}
.home-unit-progress :is(span, strong) { color: var(--game-ink); font-size: .85rem; }
.home-unit-progress strong, .home-stats-values dd { font-family: var(--game-number-font); }
.home-tool-actions { gap: 5px; }
.home-tool-actions .button { padding: 5px 7px; font-size: .83rem; }
.home-stats-values { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; margin: 0; }
.home-stats-values div { padding: 4px 1px; text-align: center; }
.home-stats-values dt, .home-meta { font-size: .8rem; color: var(--game-muted); }
.home-stats-values dd { margin: 0; font-size: 1.15rem; font-weight: 750; overflow-wrap: anywhere; }
@media (min-width: 600px) {
  .home-tools { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 860px) {
  .home-grid {
    grid-template-columns: minmax(0, 1.95fr) minmax(275px, 1fr);
    grid-template-areas: 'world quests' 'tools quests';
    grid-template-rows: auto 1fr;
    gap: 14px 16px;
  }
}
</style>
