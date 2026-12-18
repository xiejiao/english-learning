<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from '../../shared/components/AppIcon.vue'
import ReviewQueueCard from '../components/ReviewQueueCard.vue'
import StudyBanner from '../components/StudyBanner.vue'
import ResultRewards from '../components/ResultRewards.vue'
import { rewardDay } from '../../services/rewards/rules'
import { useLearningStore } from '../../stores/learning'
import { useReviewStore } from '../../stores/review'
import { useTextbookStore } from '../../stores/textbook'

const route = useRoute()
const review = useReviewStore()
const learning = useLearningStore()
const catalog = useTextbookStore()
const data = ref<Awaited<ReturnType<typeof review.result>>>()
const loading = ref(true)
const error = ref(false)
const todayResult = computed(() => {
  const session = data.value?.session
  return !!session && !session.isDemo
    && rewardDay(new Date(session.completedAt ?? session.interruptedAt ?? session.createdAt)) === learning.today
})
const evidenceIds = computed(() => data.value?.logs.map(({ id }) => id) ?? [])
const counts = computed(() => {
  const logs = data.value?.logs ?? []
  return {
    total: logs.length,
    meaning: logs.filter((log) => log.dimension === 'meaning').length,
    spelling: logs.filter((log) => log.dimension === 'spelling').length,
    again: logs.filter((log) => log.grade === 'again' || log.grade === 'hard').length,
  }
})
async function load() {
  loading.value = true
  error.value = false
  try {
    data.value = await review.result(String(route.params.sessionId))
    if (todayResult.value) {
      await review.refresh()
      await learning.refreshQuest()
    }
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="{ name: 'student-review' }"><AppIcon name="back" :size="17" /> 返回今日考核</RouterLink>
    <StudyBanner icon="spark" title="本轮考核结果" :demo="data?.session.isDemo" />
    <p v-if="loading" class="card state" role="status">正在读取复习结果…</p>
    <div v-else-if="error" class="card state" role="alert">
      <p>复习结果读取失败。</p>
      <button class="button secondary" type="button" @click="load">重新读取</button>
    </div>
    <p v-else-if="!data" class="card state">当前成员找不到这轮复习。</p>
    <div v-else-if="data.session.status === 'active' && !data.session.interruptedAt" class="card state">
      <p>这轮复习还没完成。</p>
      <RouterLink class="button primary" :to="{ name: 'student-review-session', params: { sessionId: data.session.id } }">继续复习</RouterLink>
    </div>
    <template v-else>
      <ReviewQueueCard v-if="todayResult && catalog.status === 'ready'" detailed round-result />
      <section class="card score-card study-settlement">
        <p v-if="data.newlyStable.length" class="game-speech" role="status">
          今天点亮了 {{ data.newlyStable.length }} 个单词 · <strong lang="en">{{ data.newlyStable.join('、') }}</strong>
        </p>
        <ResultRewards scope="review" :user-id="data.session.userId" :evidence-ids="evidenceIds" />
        <dl class="stat-grid study-result-grid">
          <div><dt>完成卡片</dt><dd>{{ counts.total }}</dd></div>
          <div><dt>词义</dt><dd>{{ counts.meaning }}</dd></div>
          <div><dt>拼写</dt><dd>{{ counts.spelling }}</dd></div>
          <div><dt>本轮回忆困难</dt><dd>{{ counts.again }}</dd></div>
        </dl>
        <div class="actions"><RouterLink class="button secondary" :to="{ name: 'student-home' }">返回首页</RouterLink></div>
      </section>
      <ReviewQueueCard v-if="!todayResult && catalog.status === 'ready'" class="assessment-history" detailed />
    </template>
  </div>
</template>
