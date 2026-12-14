<script setup lang="ts">
import { ref, watch } from 'vue'
import { homeItem } from '../../services/home/catalog'
import { badgeReward } from '../../services/rewards/badges'
import { coinEntryLabels } from '../../services/rewards/coin-labels'
import { watchCoinLedger, type readCoinLedger } from '../../storage/repositories/rewards'
import GameItemPager from './GameItemPager.vue'

const props = defineProps<{ studentId: string; day: string }>()
const ledger = ref<Awaited<ReturnType<typeof readCoinLedger>>>()
const error = ref(false)
const retry = ref(0)
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })

watch([() => props.studentId, () => props.day, retry], ([id], _, onCleanup) => {
  ledger.value = undefined
  error.value = false
  const subscription = watchCoinLedger(id).subscribe({
    next(value) { ledger.value = value },
    error() { error.value = true },
  })
  onCleanup(() => subscription.unsubscribe())
}, { immediate: true })

function description(entry: Awaited<ReturnType<typeof readCoinLedger>>['entries'][number]) {
  if (entry.kind === 'home-purchase' || entry.kind === 'home-refund' || entry.kind === 'home-upgrade') return homeItem(entry.evidenceId)?.label ?? entry.evidenceId
  if (entry.kind === 'streak') return `连续 ${entry.key[0]} 天达标`
  if (entry.kind === 'badge-claim') return badgeReward(entry.key[0])?.title ?? entry.key[0]
  if (entry.kind === 'unit-test' || entry.kind === 'unit-test-performance') {
    const test = entry.unitTitle || entry.key[0]
    return entry.performance ? `${test} · ${entry.performance.correct} / ${entry.performance.total} 题答对（${entry.performance.threshold}% 档）` : test
  }
  return ''
}
</script>

<template>
  <div v-if="error" class="game-speech is-error" role="alert">
    <p>金币流水读取失败。</p>
    <button class="button game-button" type="button" @click="retry++">重新读取</button>
  </div>
  <p v-else-if="!ledger" class="game-speech" role="status">正在读取金币流水…</p>
  <template v-else>
    <dl class="coin-ledger-metrics">
      <div class="game-tile"><dt>当前余额</dt><dd>{{ ledger.balance }}</dd></div>
      <div class="game-tile"><dt>今日获得</dt><dd>+{{ ledger.receivedToday }}</dd></div>
      <div class="game-tile"><dt>今日消费</dt><dd>{{ ledger.spentToday }}</dd></div>
    </dl>
    <p v-if="!ledger.entries.length" class="game-speech">还没有金币收支记录。</p>
    <GameItemPager v-else :count="ledger.entries.length" v-slot="{ start, end }">
      <ul class="coin-ledger-list" aria-label="金币收支记录">
        <li v-for="entry in ledger.entries.slice(start, end)" :key="entry.id">
          <div>
            <strong>{{ coinEntryLabels[entry.kind] }}</strong>
            <p v-if="description(entry)">{{ description(entry) }}</p>
            <p class="muted">{{ dateTime.format(entry.at) }}</p>
          </div>
          <strong :class="entry.coins > 0 ? 'coin-in' : 'coin-out'">{{ entry.coins > 0 ? '+' : '' }}{{ entry.coins }}</strong>
        </li>
      </ul>
    </GameItemPager>
  </template>
</template>

<style scoped>
.coin-ledger-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; margin: 0; text-align: center; }
.coin-ledger-metrics div { padding: 4px; }
.coin-ledger-metrics dt, .coin-ledger-list p { font-size: .8rem; }
.coin-ledger-metrics dd, .coin-ledger-list :is(.coin-in, .coin-out) { margin: 0; font-family: var(--game-number-font); font-weight: 750; }
.coin-ledger-list { list-style: none; display: grid; gap: 5px; margin: 0; padding: 0; }
.coin-ledger-list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 6px 8px; border-bottom: 1px solid var(--game-stone-edge); }
.coin-in { color: var(--game-grass); }
.coin-out { color: var(--game-warning); }
</style>
