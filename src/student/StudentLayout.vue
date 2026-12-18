<script setup lang="ts">
import ActionLink from '../shared/components/ActionLink.vue'
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../shared/components/AppIcon.vue'
import { localReviewDay } from '../services/review/review-queue'
import { useFamilyStore } from '../stores/family'
import { useLearningStore } from '../stores/learning'
import { useReviewStore } from '../stores/review'
import { useTextbookStore } from '../stores/textbook'
import CoinGainToast from './components/CoinGainToast.vue'
import './styles/game-theme.css'
import './styles/study-theme.css'
import './styles/dialog-theme.css'

const family = useFamilyStore()
const catalog = useTextbookStore()
const learning = useLearningStore()
const review = useReviewStore()
const route = useRoute()
let reviewTimer: number | undefined
const navigation = [
  { label: '家园', icon: 'home', name: 'student-home', to: { name: 'student-home' } },
  { label: '学习', icon: 'book', name: 'student-learning', to: { name: 'student-learning' } },
  { label: '单元', icon: 'layers', name: 'student-units', to: { name: 'student-units' } },
]
const activeTab = computed(() => route.name === 'student-home' || route.name === 'student-units' ? route.name : 'student-learning')

watch(() => family.activeId, () => void catalog.load(), { immediate: true })
watch([() => family.activeId, () => catalog.textbook?.id], () => void learning.load(), { immediate: true })
watch(() => review.scope, () => void review.refresh(), { immediate: true })
watch(() => route.fullPath, () => {
  if (route.name === 'student-home' || route.name === 'student-learning' || route.name === 'student-review') refreshToday()
})
watch([() => review.overview?.nextDueAt, () => learning.quest?.reviewWork?.nextAt], () => scheduleRefresh())

function scheduleRefresh(now = Date.now()) {
  window.clearTimeout(reviewTimer)
  const midnight = localReviewDay(now).end
  const next = [review.overview?.nextDueAt, learning.quest?.reviewWork?.nextAt]
    .reduce<number>((earliest, due) => due !== undefined && due > now ? Math.min(earliest, due) : earliest, midnight)
  reviewTimer = window.setTimeout(refreshToday, Math.max(0, next - now) + 20)
}

function refreshToday() {
  const now = Date.now()
  learning.refreshDay(now)
  void review.refresh(now)
  scheduleRefresh(now)
}

function syncVisiblePage() {
  if (!document.hidden) refreshToday()
}

onMounted(() => {
  document.addEventListener('visibilitychange', syncVisiblePage)
  window.addEventListener('focus', syncVisiblePage)
  scheduleRefresh()
})
onBeforeUnmount(() => {
  window.clearTimeout(reviewTimer)
  document.removeEventListener('visibilitychange', syncVisiblePage)
  window.removeEventListener('focus', syncVisiblePage)
})
</script>

<template>
  <div class="student-shell student-game">
    <header class="site-header game-header">
      <div class="container header-row">
        <RouterLink class="game-brand" :to="{ name: 'student-home' }">
          <span class="game-brand-mark" aria-hidden="true"></span>词汇课间
        </RouterLink>
        <nav class="student-nav game-nav" aria-label="学生端导航">
          <ActionLink v-for="item in navigation" :key="item.name" :to="item.to" :class="{ 'is-active': activeTab === item.name }">
            <AppIcon :name="item.icon" /> {{ item.label }}
          </ActionLink>
        </nav>
      </div>
    </header>
    <main class="container student-main"><RouterView :key="`${family.activeId ?? ''}:${route.path}`" /></main>
    <CoinGainToast :student-id="family.activeMember?.role === 'student' ? family.activeId : undefined" />
  </div>
</template>
