<script setup lang="ts">
import { computed } from 'vue'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import { assessmentSetupRoute } from '../../services/assessment/session'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'

const catalog = useTextbookStore()
const learning = useLearningStore()
const bookSummary = computed(() => catalog.status === 'ready' && catalog.textbook
  ? `${catalog.textbook.title} · ${catalog.units.length} 个单元`
  : undefined)
const units = computed(() => catalog.units.map((unit) => ({
  unit,
  current: learning.currentUnitId === unit.id,
  learned: learning.status === 'ready' ? learning.countInUnit(unit) : undefined,
})))
</script>

<template>
  <div class="study-flow unit-catalog-page">
    <h1 v-if="bookSummary" class="unit-book-summary">{{ bookSummary }}</h1>
    <CatalogState>
      <div v-if="units.length" class="unit-list">
        <article v-for="{ unit, learned, current } in units" :key="unit.id" class="game-panel unit-entry" :class="{ 'is-current': current }">
          <header class="unit-entry-heading">
            <AppIcon name="book" :size="19" />
            <h2>{{ unit.title }}</h2>
            <span v-if="current" class="unit-current-tag">当前单元</span>
          </header>
          <div class="unit-entry-body">
            <p v-if="unit.description" class="muted">{{ unit.description }}</p>
            <div class="unit-entry-progress">
              <div>
                <span>{{ unit.words.length }} 个词条</span>
                <span v-if="learned !== undefined">已学 <strong>{{ learned }} / {{ unit.words.length }}</strong></span>
              </div>
              <progress v-if="unit.words.length && learned !== undefined" class="game-progress"
                :value="learned" :max="unit.words.length" :aria-label="`${unit.title}学习进度`"></progress>
            </div>
            <div v-if="unit.words.length" class="unit-entry-actions">
              <ActionLink class="button primary" :to="{ name: 'student-learn', params: { unitId: unit.id } }">
                {{ learning.activeForUnit(unit.id)?.items.some((item) => item.unitId === unit.id) ? '继续学习' : '学习本单元' }}
              </ActionLink>
              <ActionLink class="button secondary" :to="{ name: 'student-unit-overview', params: { unitId: unit.id } }">
                {{ learning.overviewForUnit(unit.id) ? '继续整单元浏览' : '整单元浏览' }}
              </ActionLink>
              <ActionLink class="button secondary" :to="{ name: 'student-assessment', params: { unitId: unit.id } }">
                单元自测
              </ActionLink>
              <ActionLink v-if="!catalog.textbook?.isDemo && learned === unit.words.length" class="button secondary"
                :to="assessmentSetupRoute({ type: 'unit', unitId: unit.id }, true)">
                单元测试任务
              </ActionLink>
            </div>
            <p v-else class="muted">暂无可学习的单词。</p>
          </div>
        </article>
      </div>
      <p v-else class="card state">教材暂时没有单元。</p>
    </CatalogState>
  </div>
</template>

<style scoped>
.study-flow.unit-catalog-page { max-width: 980px; }
.unit-book-summary { padding-inline: 4px; font-size: 1rem; }
.unit-list { display: grid; gap: 12px; grid-template-columns: minmax(0, 1fr); }
.unit-entry { display: grid; grid-template-rows: auto 1fr; }
.unit-entry-heading {
  display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 7px;
  padding: 8px 10px; border-bottom: 2px solid var(--game-edge);
  color: var(--game-warm-white); background: var(--game-wood); box-shadow: inset 0 2px var(--game-wood-light);
}
.unit-entry-heading h2 { font-size: clamp(1rem, 3.1vw, 1.18rem); }
.unit-entry-heading svg { color: var(--game-gold); }
.unit-entry.is-current .unit-entry-heading { background: var(--game-forest); box-shadow: inset 0 2px var(--game-grass); }
.unit-current-tag {
  padding: 2px 6px; border: 1px solid var(--game-leaf); background: var(--game-leaf-light);
  color: var(--game-forest-deep); font-size: .76rem; font-weight: 750; white-space: nowrap;
}
.unit-entry-body { display: flex; flex-direction: column; gap: 10px; padding: 10px; }
.unit-entry-progress { display: grid; gap: 4px; }
.unit-entry-progress div {
  display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px;
  color: var(--game-muted); font-size: .85rem;
}
.unit-entry-progress strong { font-family: var(--game-number-font); color: var(--game-forest); }
.unit-entry-actions { display: grid; margin-top: auto; gap: 6px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.unit-entry-actions .button { padding-inline: 5px; font-size: .88rem; }
.unit-entry-actions .primary { grid-column: 1 / -1; }

@media (min-width: 768px) {
  .unit-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .unit-entry-actions { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .unit-entry-actions .primary { grid-column: auto; }
}
</style>
