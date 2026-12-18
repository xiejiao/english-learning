<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MemberAvatar from '../../shared/components/MemberAvatar.vue'
import { useFamilyStore } from '../../stores/family'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'
import GrowthCard from '../components/GrowthCard.vue'
import HomeWorld from '../components/HomeWorld.vue'

const router = useRouter()
const family = useFamilyStore()
const learning = useLearningStore()
const catalog = useTextbookStore()
const taskStarted = computed(() => {
  const progress = learning.quest?.progress
  return !!(progress?.textbook || progress?.personal || progress?.meaning || progress?.spelling)
})
const coins = ref<number>()
const growth = ref<InstanceType<typeof GrowthCard>>()
const world = ref<InstanceType<typeof HomeWorld>>()

function showLearning() {
  void router.push({ name: 'student-learning' })
}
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

    <HomeWorld v-if="family.activeId" :key="family.activeId" ref="world" :student-id="family.activeId" :textbook-id="catalog.textbook?.id"
      :task-started="taskStarted" :goal-completed="!!learning.quest?.goalCompleted" :day="learning.today"
      @balance="coins = $event" @tasks="showLearning" @badges="growth?.showBadges($event)" />
  </div>
</template>

<style scoped>
.home-page { display: grid; gap: 14px; min-width: 0; align-content: start; }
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
</style>
