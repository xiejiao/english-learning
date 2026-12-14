<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
const settings = ref<HTMLDetailsElement>()
let reviewTimer: number | undefined
const navigation = [
  { label: '家园', icon: 'home', name: 'student-home', to: { name: 'student-home' } },
  { label: '学习', icon: 'book', name: 'student-learn', to: { name: 'student-learn', params: { unitId: '' } } },
  { label: '单元', icon: 'layers', name: 'student-units', to: { name: 'student-units' } },
]

watch(() => family.activeId, () => void catalog.load(), { immediate: true })
watch([() => family.activeId, () => catalog.textbook?.id], () => void learning.load(), { immediate: true })
watch(() => review.scope, () => void review.refresh(), { immediate: true })
watch(() => route.fullPath, () => {
  closeSettings()
  if (route.name === 'student-home' || route.name === 'student-review') refreshToday()
})
watch(() => review.overview?.nextDueAt, () => scheduleRefresh())

function scheduleRefresh(now = Date.now()) {
  window.clearTimeout(reviewTimer)
  const midnight = localReviewDay(now).end
  const nextDue = review.overview?.nextDueAt
  const next = nextDue !== undefined && nextDue > now ? Math.min(nextDue, midnight) : midnight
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

function closeSettings() {
  if (settings.value) settings.value.open = false
}

function closeSettingsOutside(target: EventTarget | null) {
  if (!(target instanceof Node) || !settings.value?.contains(target)) closeSettings()
}

function onOutsidePointer(event: PointerEvent) {
  closeSettingsOutside(event.target)
}

function onSettingsEscape(event: KeyboardEvent) {
  if (!settings.value?.open) return
  event.preventDefault()
  event.stopPropagation()
  closeSettings()
  settings.value.querySelector('summary')?.focus()
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer)
  document.addEventListener('visibilitychange', syncVisiblePage)
  window.addEventListener('focus', syncVisiblePage)
  scheduleRefresh()
})
onBeforeUnmount(() => {
  window.clearTimeout(reviewTimer)
  document.removeEventListener('pointerdown', onOutsidePointer)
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
          <RouterLink v-for="item in navigation" :key="item.name" :to="item.to" :class="{ 'is-active': route.name === item.name }">
            <AppIcon :name="item.icon" /> {{ item.label }}
          </RouterLink>
        </nav>
        <details v-if="family.activeMember" ref="settings" class="student-settings"
          @keydown.esc="onSettingsEscape" @focusout="closeSettingsOutside($event.relatedTarget)">
          <summary class="student-settings-toggle" aria-label="设置" title="设置">
            <AppIcon name="settings" :size="21" />
          </summary>
          <RouterLink class="student-settings-dropdown" :to="{ name: 'family' }" @click="closeSettings">切换成员</RouterLink>
        </details>
      </div>
    </header>
    <main class="container student-main"><RouterView :key="`${family.activeId ?? ''}:${route.path}`" /></main>
    <CoinGainToast :student-id="family.activeMember?.role === 'student' ? family.activeId : undefined" />
  </div>
</template>
