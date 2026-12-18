<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { badgeReward } from '../../services/rewards/badges'
import { coinEntryLabels } from '../../services/rewards/coin-labels'
import { rewardTotals } from '../../services/rewards/rules'
import { onCoinCredit, watchCoinEntries } from '../../storage/repositories/rewards'
import type { RewardEntry, RewardKind } from '../../types/rewards'

const props = defineProps<{ studentId?: string }>()
const target = shallowRef<HTMLElement>()
const current = shallowRef<{ id: string; amount: number; balance: number; label: string }>()
const queue: NonNullable<typeof current.value>[] = []
const sameTimeOrder: Partial<Record<RewardKind, number>> = {
  'daily-review': 1, 'daily-goal': 2, streak: 3, 'unit-test': 1, 'unit-test-performance': 2,
}
let timer: number | undefined
let observer: MutationObserver | undefined

function placeToast() {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('.student-game dialog[open]')
  target.value = dialogs[dialogs.length - 1] ?? document.body
}

onMounted(() => {
  placeToast()
  observer = new MutationObserver(() => { if (current.value) placeToast() })
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] })
})
onBeforeUnmount(() => observer?.disconnect())

function showNext() {
  current.value = queue.shift()
  if (current.value) {
    placeToast()
    timer = window.setTimeout(showNext, 2200)
  }
}

function enqueue(entries: RewardEntry[], fresh: RewardEntry[], receive: (entry: RewardEntry, balance: number) => void) {
  let balance = rewardTotals(entries).coins - rewardTotals(fresh).coins
  fresh.sort((a, b) => a.at - b.at || (sameTimeOrder[a.kind] ?? 0) - (sameTimeOrder[b.kind] ?? 0)
    || a.id.localeCompare(b.id))
  for (const entry of fresh) {
    balance += entry.coins
    receive(entry, balance)
  }
}

watch(() => props.studentId, (student, _, onCleanup) => {
  if (!student) return
  const announced = new Set<string>()
  function receive(entry: RewardEntry, balance: number) {
    if (entry.coins <= 0 || announced.has(entry.id)) return
    announced.add(entry.id)
    const badge = entry.kind === 'badge-claim' ? badgeReward(entry.key[0]) : undefined
    queue.push({ id: entry.id, amount: entry.coins, balance, label: badge?.title ?? coinEntryLabels[entry.kind] })
    if (!current.value) showNext()
  }
  const stopCredits = onCoinCredit(student, receive)
  let seen: Set<string> | undefined
  const subscription = watchCoinEntries(student).subscribe({
    next(entries) {
      const previous = seen
      seen = new Set(entries.map(({ id }) => id))
      // Opening the app or replacing a ledger starts a fresh baseline.
      if (!previous || [...previous].some((id) => !seen?.has(id))) return
      enqueue(entries, entries.filter(({ id }) => !previous.has(id)), receive)
    },
    error() { seen = undefined },
  })
  onCleanup(() => {
    stopCredits()
    subscription.unsubscribe()
    window.clearTimeout(timer)
    queue.length = 0
    current.value = undefined
  })
}, { immediate: true })
</script>

<template>
  <Teleport v-if="target" :to="target">
    <div class="coin-toast" role="status" aria-live="polite" aria-atomic="true">
      <div v-if="current" :key="current.id" class="coin-toast-card">
        <span class="coin-toast-token" aria-hidden="true"></span>
        <div class="coin-toast-text">
          <span>{{ current.label }}</span>
          <strong>+{{ current.amount }} 金币</strong>
          <span>当前余额 {{ current.balance }} 金币</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.coin-toast {
  position: fixed; inset: 0; z-index: 1100;
  display: grid; place-items: center; padding-inline: 12px; pointer-events: none;
}
.coin-toast-card {
  display: flex; align-items: center; gap: 12px; max-inline-size: 100%;
  padding: 9px 15px; border: 2px solid #b88742; border-radius: 9px;
  color: #fff4d9; background: #392f22; box-shadow: 0 3px #211a11, 0 8px 22px rgb(30 24 16 / .3);
}
.coin-toast-text { display: grid; gap: 1px; font-size: .78rem; }
.coin-toast-text strong { color: #ffe087; font-size: 1.28rem; font-variant-numeric: tabular-nums; }
.coin-toast-token {
  flex: none; width: 34px; height: 34px; background: #ffd76a;
  box-shadow: inset 4px 4px #ffecad, inset -4px -4px #b87729;
  clip-path: polygon(25% 0, 75% 0, 75% 13%, 88% 13%, 88% 25%, 100% 25%, 100% 75%, 88% 75%, 88% 88%, 75% 88%, 75% 100%, 25% 100%, 25% 88%, 12% 88%, 12% 75%, 0 75%, 0 25%, 12% 25%, 12% 13%, 25% 13%);
}
@media (prefers-reduced-motion: no-preference) {
  .coin-toast-card { animation: coin-toast-arrive 2.2s both; }
  .coin-toast-token { animation: coin-toast-turn .55s ease-out; }
  @keyframes coin-toast-arrive {
    0% { opacity: 0; transform: scale(.88); }
    12%, 88% { opacity: 1; transform: scale(1); }
    100% { opacity: 0; transform: scale(.96); }
  }
  @keyframes coin-toast-turn {
    0% { transform: rotateY(70deg) translateY(-8px); }
    100% { transform: rotateY(360deg) translateY(0); }
  }
}
</style>
