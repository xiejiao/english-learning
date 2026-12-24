<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import TextbookPicker from '../../shared/components/TextbookPicker.vue'
import { useAssessmentStore } from '../../stores/assessment'
import { useFamilyStore } from '../../stores/family'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import QuestBoard from '../components/QuestBoard.vue'
import AssessmentTasks from '../components/AssessmentTasks.vue'
import ReviewQueueCard from '../components/ReviewQueueCard.vue'

const family = useFamilyStore()
const catalog = useTextbookStore()
const directory = useTextbookDirectoryStore()
const learning = useLearningStore()
const assessment = useAssessmentStore()
const incorrectCount = ref<number>()
const unit = computed(() => catalog.units.find((entry) => entry.id === learning.currentUnitId))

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
  <div class="learning-page">
    <div class="learning-overview">
      <aside class="learning-quests" aria-label="今日学习">
        <CatalogState>
          <QuestBoard />
          <ReviewQueueCard />
          <AssessmentTasks />
        </CatalogState>
      </aside>

      <div class="learning-tools">
        <section class="game-panel learning-unit">
          <div class="learning-tool-heading">
            <AppIcon name="layers" :size="19" />
            <h2>单元进度</h2>
            <span v-if="catalog.textbook?.isDemo" class="demo-tag">演示数据</span>
          </div>
          <TextbookPicker v-if="directory.directory" label="当前教材" :books="directory.directory.textbooks"
            :selected-id="catalog.textbook?.id" :disabled="catalog.status === 'loading'" @select="catalog.select" />
          <p v-if="catalog.switchError" class="learning-meta" role="alert">{{ catalog.switchError }}</p>
          <template v-if="catalog.status === 'ready'">
            <template v-if="unit">
              <div class="metric-row learning-unit-progress">
                <span>{{ unit.title }}</span><strong>{{ learning.countInUnit(unit) }} / {{ unit.words.length }}</strong>
              </div>
              <progress v-if="unit.words.length" class="game-progress" :value="learning.countInUnit(unit)" :max="unit.words.length"
                aria-label="当前单元学习进度"></progress>
            </template>
            <p v-else class="learning-meta">暂无单元。</p>
          </template>
          <div class="actions learning-tool-actions">
            <ActionLink class="button game-button" :to="{ name: 'student-units' }">查看单元</ActionLink>
            <RouterLink v-if="learning.latestCompleted" class="button game-button"
              :to="{ name: 'student-learning-result', params: { sessionId: learning.latestCompleted.id } }">查看上次结果</RouterLink>
          </div>
        </section>

        <section class="game-panel learning-stats">
          <div class="learning-tool-heading"><AppIcon name="book" :size="19" /><h2>学习统计</h2></div>
          <dl class="learning-stats-values">
            <div class="game-tile"><dt>已学</dt><dd>{{ learning.status === 'ready' ? learning.learnedCount : '—' }}</dd></div>
            <div class="game-tile"><dt>待考核</dt><dd>{{ learning.quest?.reviewWork?.pending ?? '—' }}</dd></div>
            <div class="game-tile"><dt>错词</dt><dd>{{ incorrectCount ?? '—' }}</dd></div>
          </dl>
          <p v-if="learning.status === 'ready'" class="learning-meta">已浏览 {{ learning.viewedCount }} 个词条</p>
          <div class="actions learning-tool-actions">
            <RouterLink class="button game-button" :to="{ name: 'student-personal-vocabulary' }">我的生词本</RouterLink>
            <RouterLink class="button game-button" :to="{ name: 'student-mistakes' }">查看错词</RouterLink>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.learning-overview, .learning-quests, .learning-tools {
  display: grid; gap: 12px; min-width: 0; align-content: start;
}
.learning-page { max-width: 980px; margin-inline: auto; }
.learning-unit, .learning-stats { display: grid; min-width: 0; align-content: start; gap: 8px; padding: 11px; }
.learning-tool-heading { display: flex; align-items: center; gap: 6px; color: var(--game-forest); }
.learning-tool-heading h2 { font-size: 1rem; }
.learning-unit :deep(.textbook-picker) { display: grid; gap: 3px; font-size: .82rem; color: var(--game-muted); }
.learning-unit :deep(.textbook-picker select) {
  width: 100%; min-height: 44px; padding-inline: 6px; border: 2px solid var(--game-stone-edge);
  border-radius: 0; background: var(--game-warm-white); color: var(--game-ink);
}
.learning-unit-progress :is(span, strong) { color: var(--game-ink); font-size: .85rem; }
.learning-unit-progress strong, .learning-stats-values dd { font-family: var(--game-number-font); }
.learning-tool-actions { gap: 5px; }
.learning-tool-actions .button { padding: 5px 7px; font-size: .83rem; }
.learning-stats-values { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; margin: 0; }
.learning-stats-values div { padding: 4px 1px; text-align: center; }
.learning-stats-values dt, .learning-meta { font-size: .8rem; color: var(--game-muted); }
.learning-stats-values dd { margin: 0; font-size: 1.15rem; font-weight: 750; overflow-wrap: anywhere; }
@media (min-width: 768px) {
  .learning-overview { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
}
</style>
