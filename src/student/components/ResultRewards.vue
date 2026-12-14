<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { readResultRewards, type ResultRewardScope } from '../../storage/repositories/rewards'

const props = defineProps<{ userId: string; scope: ResultRewardScope; evidenceIds: string[] }>()
const totals = ref<Awaited<ReturnType<typeof readResultRewards>>>()
const error = ref(false)
const retry = ref(0)

watch([() => props.userId, () => props.scope, () => props.evidenceIds, retry], async ([userId, scope, ids], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  totals.value = undefined
  error.value = false
  if (!ids.length) return
  try {
    const saved = await readResultRewards(userId, scope, ids)
    if (current) totals.value = saved
  } catch {
    if (current) error.value = true
  }
}, { immediate: true })
</script>

<template>
  <div v-if="totals && (totals.exp || totals.coins)" class="study-rewards" role="status">
    <strong><AppIcon name="spark" :size="18" /> 本轮已获得</strong>
    <span v-if="totals.exp">+{{ totals.exp }} EXP</span>
    <span v-if="totals.coins">+{{ totals.coins }} 金币</span>
    <p v-if="totals.unitBaseCoins || totals.unitPerformance" class="reward-breakdown">
      单元测试基础 +{{ totals.unitBaseCoins }} 金币<span v-if="totals.unitPerformance"> · 表现 +{{ totals.unitPerformance.coins }} 金币
        <template v-if="totals.unitPerformance.performance">（{{ totals.unitPerformance.performance.correct }} / {{ totals.unitPerformance.performance.total }} 题答对）</template>
      </span>
    </p>
  </div>
  <div v-else-if="error" class="state" role="alert">
    <p>暂时无法读取本轮奖励。</p>
    <button type="button" class="button secondary" @click="retry++">重新读取奖励</button>
  </div>
</template>

<style scoped>
.reward-breakdown { flex-basis: 100%; font-size: .85rem; }
</style>
