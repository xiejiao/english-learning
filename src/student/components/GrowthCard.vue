<script setup lang="ts">
import { computed, shallowRef, ref, watch } from 'vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { homeDialogues, sceneCharacters } from '../../services/home/scene'
import type { CheckInCalendarMarker } from '../../services/rewards/check-in-calendar'
import { claimGrowthBadge, readGrowth } from '../../storage/repositories/growth'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import CheckInCalendar from './CheckInCalendar.vue'
import GameDialog from './GameDialog.vue'
import GameItemPager from './GameItemPager.vue'
import GameItemSlot from './GameItemSlot.vue'
import HomeSprite from './HomeSprite.vue'

const props = defineProps<{
  studentId?: string
  goalCompleted?: boolean
  coins?: number
  day: string
  dialogAnchor?: HTMLElement
  futureMarkers?: readonly CheckInCalendarMarker[]
}>()
const directory = useTextbookDirectoryStore()
const data = shallowRef<Awaited<ReturnType<typeof readGrowth>>>()
const error = ref(false)
const celebration = ref(false)
const badgesOpen = ref(false)
const calendarOpen = ref(false)
const withKeeper = ref(false)
const claiming = ref('')
const claimError = ref('')
const claimableCount = computed(() => data.value?.badges.filter(({ unlocked, claimed }) => unlocked && !claimed).length ?? 0)
const displayedBadges = computed(() => [...(data.value?.badges ?? [])].sort((a, b) => Number(b.unlocked) - Number(a.unlocked)))
const keeper = sceneCharacters.find(({ role }) => role === 'badges')
let request = 0

async function load() {
  const version = ++request
  const student = props.studentId
  if (!student) return
  error.value = false
  try {
    const result = await readGrowth(student, await directory.loadBooks())
    if (student === props.studentId && result.leveledUp) celebration.value = true
    if (version !== request) return
    data.value = result
  } catch {
    if (version === request) error.value = true
  }
}

watch(() => props.studentId, () => {
  data.value = undefined
  badgesOpen.value = false
  calendarOpen.value = false
  celebration.value = false
  claiming.value = ''
  claimError.value = ''
  void load()
}, { immediate: true })
watch([() => props.day, () => props.goalCompleted], ([day, value], [previousDay, previousValue]) => {
  if (day !== previousDay || (value !== undefined && value !== previousValue)) void load()
})

function showBadges(fromKeeper = false) {
  if (!props.studentId) return
  withKeeper.value = fromKeeper
  claimError.value = ''
  badgesOpen.value = true
  void load()
}

async function claimBadge(id: string) {
  const student = props.studentId
  if (!student || claiming.value) return
  claiming.value = id
  claimError.value = ''
  try {
    await claimGrowthBadge(student, id)
    if (student === props.studentId && data.value) {
      // Any read started before the claim may still contain the unclaimed badge.
      request++
      data.value = { ...data.value, badges: data.value.badges.map((badge) => badge.id === id ? { ...badge, claimed: true } : badge) }
    }
  } catch (cause) {
    if (student === props.studentId) claimError.value = cause instanceof Error ? cause.message : '领取失败，请重试。'
  } finally {
    if (student === props.studentId) claiming.value = ''
  }
}

defineExpose({ showBadges })
</script>

<template>
  <section class="game-hud" aria-label="成长状态">
    <slot name="identity" />
    <div v-if="error" class="hud-message" role="alert">
      <p>成长记录读取失败。</p>
      <button class="button game-button" type="button" @click="load">重新读取</button>
    </div>
    <p v-else-if="!data" class="hud-message" role="status">正在读取成长记录…</p>
    <template v-else>
      <div class="hud-level">
        <div class="hud-level-title"><strong>Lv. {{ data.level.level }}</strong><span>{{ data.level.title }}</span></div>
        <progress v-if="data.level.next" class="game-progress" :value="data.exp" :max="data.level.next" aria-label="累计经验"></progress>
        <p class="hud-exp">{{ data.exp }}{{ data.level.next ? ' / ' + data.level.next : '' }} EXP</p>
      </div>
      <dl class="hud-resources">
        <div class="hud-slot">
          <dt><span class="hud-coin" aria-hidden="true"></span>金币</dt>
          <dd>{{ coins ?? data.coins }}</dd>
        </div>
        <div class="hud-slot hud-slot-calendar">
          <dt><button type="button" class="hud-calendar-button" aria-label="连续学习，查看任务日历"
            aria-haspopup="dialog" :aria-expanded="calendarOpen" @click="calendarOpen = true">
            <AppIcon name="flame" :size="14" /> 连续学习
          </button></dt>
          <dd>{{ data.streak.current }}<small> 天</small></dd>
        </div>
      </dl>
      <button type="button" class="button game-button growth-badges" aria-haspopup="dialog" :aria-expanded="badgesOpen"
        @click="showBadges()">
        <AppIcon name="spark" :size="16" /> 勋章 {{ data.badges.filter(({ unlocked }) => unlocked).length }}/{{ data.badges.length }}
        <span v-if="claimableCount" class="badge-claim-count">{{ claimableCount }} 待领</span>
      </button>
      <p v-if="celebration" class="growth-celebration" role="status">
        <AppIcon name="spark" :size="18" /> 升级啦！你达到了 Lv. {{ data.level.level }}。
      </p>
    </template>
    <GameDialog :open="calendarOpen" :anchor="dialogAnchor" title="任务日历" @dismiss="calendarOpen = false">
      <template #portrait><AppIcon name="clock" :size="23" /></template>
      <CheckInCalendar v-if="calendarOpen && studentId" :student-id="studentId" :today="day" :future-markers="futureMarkers" />
    </GameDialog>
    <GameDialog :open="badgesOpen" :anchor="dialogAnchor" :title="withKeeper ? homeDialogues.keeper.speaker : '我的勋章'"
      :busy="!!claiming"
      @dismiss="badgesOpen = false">
      <template #portrait>
        <HomeSprite v-if="withKeeper && keeper" :asset-id="keeper.assetId" :frame="keeper" />
        <AppIcon v-else name="spark" :size="23" />
      </template>
      <div v-if="error" class="game-speech is-error" role="alert">
        <p>成长记录读取失败。</p>
        <button class="button game-button" type="button" @click="load">重新读取</button>
      </div>
      <p v-else-if="!data" class="game-speech" role="status">正在读取勋章…</p>
      <template v-else>
        <p v-if="withKeeper" class="game-speech">{{ homeDialogues.keeper.greeting }}</p>
        <p>最长连续学习 {{ data.streak.longest }} 天<span v-if="data.streak.lastDay"> · 最近达标 {{ data.streak.lastDay }}</span></p>
        <p v-if="claimError" class="game-speech is-error" role="alert">{{ claimError }}</p>
        <GameItemPager v-if="badgesOpen" :count="displayedBadges.length" v-slot="{ start, end }">
          <ul class="game-item-grid growth-badge-list">
            <li v-for="badge in displayedBadges.slice(start, end)" :key="badge.id" :class="{ 'badge-unlocked': badge.unlocked }">
              <GameItemSlot :label="badge.title" :icon="badge.icon" :quantity="badge.claimed ? '已领' : badge.unlocked ? '可领取' : '待解锁'">
                <p class="muted">{{ badge.description }}</p>
                <p v-if="badge.crossDayProgress && (!badge.unlocked || badge.crossDayProgress.current === badge.crossDayProgress.total)" class="muted">
                  已跨天答对 {{ badge.crossDayProgress.current }}/{{ badge.crossDayProgress.total }} 个词
                </p>
                <button v-if="badge.unlocked && !badge.claimed" type="button" class="badge-claim button game-button"
                  :disabled="!!claiming" :aria-label="`${badge.title}，领取 ${badge.coins} 金币`" @click="claimBadge(badge.id)">
                  {{ claiming === badge.id ? '领取中…' : `领取 +${badge.coins} 金币` }}
                </button>
                <p v-else-if="!badge.unlocked" class="muted">解锁可领 {{ badge.coins }} 金币</p>
                <p v-else class="muted">金币已到账</p>
              </GameItemSlot>
            </li>
          </ul>
        </GameItemPager>
      </template>
    </GameDialog>
  </section>
</template>

<style scoped>
.game-hud {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: 'identity resources' 'level badges';
  align-items: center;
  min-width: 0;
  gap: 8px 10px;
  padding: 8px;
  color: var(--game-warm-white);
  background: var(--game-forest);
  border: 2px solid var(--game-edge);
  box-shadow: var(--game-shadow), inset 0 2px var(--game-grass);
}
.hud-message, .growth-celebration { grid-column: 1 / -1; font-size: .87rem; }
.hud-level { grid-area: level; display: grid; min-width: 0; gap: 3px; }
.hud-level-title { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 7px; font-size: .85rem; }
.hud-level-title strong { font-family: var(--game-number-font); color: var(--game-gold); }
.game-hud .game-progress {
  --game-track: var(--game-forest-deep);
  --game-track-edge: var(--game-stone-edge);
  --game-fill: var(--game-leaf);
  --game-fill-mark: var(--game-grass);
  height: 10px;
}
.hud-exp { font: 700 .72rem var(--game-number-font); }
.hud-resources { grid-area: resources; display: flex; flex-wrap: wrap; justify-content: flex-end; margin: 0; gap: 4px; }
.hud-slot { border: 2px solid var(--game-edge); padding: 1px 5px; background: var(--game-forest-deep); }
.hud-slot dt { display: flex; align-items: center; gap: 3px; font-size: .69rem; white-space: nowrap; }
.hud-slot dt svg, .hud-slot dd { color: var(--game-gold); }
.hud-slot dd { margin: 0; text-align: center; font: 800 .92rem var(--game-number-font); overflow-wrap: anywhere; }
.hud-slot-calendar { position: relative; }
.hud-calendar-button {
  display: flex; align-items: center; gap: 3px; border: 0;
  padding: 0; background: transparent; color: inherit; font: inherit;
}
.hud-calendar-button::after { position: absolute; inset: 0; content: ''; }
.hud-slot-calendar:has(.hud-calendar-button:focus-visible) { outline: 2px solid var(--game-gold); }
.hud-slot-calendar:has(.hud-calendar-button:hover) { border-color: var(--game-gold); }
.hud-coin {
  display: block; width: 12px; height: 12px; background: var(--game-gold);
  box-shadow: inset -3px -2px var(--game-gold-dark);
  clip-path: polygon(26% 0, 75% 0, 75% 19%, 100% 19%, 100% 78%, 75% 78%, 75% 100%, 26% 100%, 26% 78%, 0 78%, 0 19%, 26% 19%);
}
.growth-celebration { display: flex; align-items: center; gap: 5px; color: var(--game-gold); font-weight: 700; }
.growth-badges { grid-area: badges; justify-self: end; font-size: .83rem; padding: 5px 7px; }
.growth-badges:focus-visible { outline-color: var(--game-gold); }
.badge-claim-count {
  padding: 1px 4px; background: var(--game-gold); color: var(--game-forest-deep);
  font-size: .7rem; white-space: nowrap;
}
.growth-badge-list li { position: relative; }
.growth-badge-list .badge-claim { max-width: 100%; padding-inline: 8px; font-size: .83rem; }
.badge-claim::after { position: absolute; inset: 0; content: ''; }
.growth-badge-list li:has(.badge-claim:focus-visible) { outline: 2px solid var(--game-forest); }
.growth-badge-list .badge-unlocked :deep(.game-item-art) {
  background: var(--game-gold); border-color: var(--game-gold-dark); color: var(--game-wood-dark);
}
@media (min-width: 768px) {
  .game-hud {
    grid-template-columns: minmax(105px, 1fr) minmax(150px, 1.65fr) auto auto;
    grid-template-areas: 'identity level resources badges';
    gap: 12px 18px;
    padding: 10px 14px;
  }
  .hud-slot { min-width: 74px; padding: 3px 7px; }
  .hud-slot dt { justify-content: center; }
}
@media (prefers-reduced-motion: no-preference) {
  .growth-celebration { animation: growth-reveal .3s ease-out; }
  @keyframes growth-reveal { from { opacity: 0; transform: translateY(5px); } }
}
</style>
