<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { shiftCheckInMonth, type CheckInCalendarMarker } from '../../services/rewards/check-in-calendar'
import AppIcon from '../../shared/components/AppIcon.vue'
import { watchCheckInMonth, type readCheckInMonth } from '../../storage/repositories/check-in-calendar'

const props = defineProps<{ studentId: string; today: string; futureMarkers?: readonly CheckInCalendarMarker[] }>()
type Calendar = Awaited<ReturnType<typeof readCheckInMonth>>
type CalendarDay = Calendar['days'][number]
const shownMonth = ref(props.today.slice(0, 7))
const selectedDay = ref(props.today)
const calendar = shallowRef<Calendar>()
const error = ref(false)
const retry = ref(0)
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const statuses: Record<CalendarDay['status'], string> = {
  complete: '已打卡', partial: '完成部分任务 · 未打卡', missed: '未打卡', frozen: '未打卡 · 已冻结',
  today: '今日未打卡', empty: '暂无任务记录', future: '未来日期',
}
const projectedByDay = computed(() => {
  const result = new Map<string, CheckInCalendarMarker[]>()
  for (const marker of [...(calendar.value?.projected ?? []), ...(props.futureMarkers ?? [])]) {
    if (marker.day < props.today) continue
    const group = result.get(marker.day) ?? []
    group.push(marker)
    result.set(marker.day, group)
  }
  return result
})
const projectedDates = computed(() => [...projectedByDay.value.keys()].sort())
const lastMonth = computed(() => projectedDates.value.at(-1)?.slice(0, 7) ?? props.today.slice(0, 7))
const nextAchievement = computed(() => calendar.value?.projected.reduce<CheckInCalendarMarker | undefined>(
  (next, marker) => !next || marker.day < next.day ? marker : next, undefined))
const selected = computed(() => calendar.value?.days.find(({ day }) => day === selectedDay.value))
const selectedMarkers = computed(() => projectedByDay.value.get(selectedDay.value) ?? [])
const dateLabel = (day: string) => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`

watch(() => props.today, (today, previous) => {
  if (shownMonth.value === previous.slice(0, 7)) {
    shownMonth.value = today.slice(0, 7)
    if (selectedDay.value === previous || !selectedDay.value.startsWith(shownMonth.value)) selectedDay.value = today
  }
})

watch([() => props.studentId, shownMonth, () => props.today, retry], ([id, month, today], _, onCleanup) => {
  calendar.value = undefined
  error.value = false
  const subscription = watchCheckInMonth(id, month, today).subscribe({
    next(value) { calendar.value = value },
    error() { error.value = true },
  })
  onCleanup(() => subscription.unsubscribe())
}, { immediate: true })

function moveMonth(offset: number) {
  const month = shiftCheckInMonth(shownMonth.value, offset)
  if (month > lastMonth.value) return
  shownMonth.value = month
  const currentMonth = props.today.slice(0, 7)
  selectedDay.value = month === currentMonth ? props.today
    : (month > currentMonth ? projectedDates.value.find((day) => day.startsWith(month)) : undefined) ?? month + '-01'
}

function selectDay(day?: string) {
  if (!day) return
  shownMonth.value = day.slice(0, 7)
  selectedDay.value = day
}

function statusText(entry: CalendarDay) {
  return entry.day === props.today && entry.status === 'partial' ? '今日未打卡 · 任务进行中' : statuses[entry.status]
}

function displayScore(score: CalendarDay['practice']) {
  if (!score) return '未测'
  return score.percent === undefined ? '无有效作答' : `${score.correct}/${score.submitted} · ${score.percent}%`
}

function dayLabel(entry: CalendarDay) {
  const parts = [dateLabel(entry.day), statusText(entry)]
  if (entry.milestone) parts.push(`已达成「${entry.milestone.label}」`)
  if (entry.milestone?.coins) parts.push(`获得 ${entry.milestone.coins} 金币`)
  if (entry.milestone?.claimableCoins) parts.push(`${entry.milestone.claimableCoins} 金币待领取`)
  if (entry.monthlyBadge) parts.push('已解锁月度勤学勋章')
  if (projectedByDay.value.has(entry.day)) parts.push('有预计可达成的成就')
  return parts.join('，')
}
</script>

<template>
  <div class="check-in-calendar">
    <div class="calendar-nav">
      <button type="button" class="calendar-arrow" aria-label="上个月" @click="moveMonth(-1)"><AppIcon name="chevron-left" :size="20" /></button>
      <strong aria-live="polite">{{ shownMonth.slice(0, 4) }} 年 {{ Number(shownMonth.slice(5)) }} 月</strong>
      <button type="button" class="calendar-arrow" aria-label="下个月" :disabled="shownMonth >= lastMonth" @click="moveMonth(1)">
        <AppIcon name="chevron-right" :size="20" />
      </button>
    </div>

    <div v-if="error" class="game-speech is-error" role="alert">
      <p>任务日历读取失败。</p>
      <button class="button game-button" type="button" @click="retry++">重新读取</button>
    </div>
    <p v-else-if="!calendar" role="status">正在读取任务日历…</p>
    <template v-else>
      <div class="calendar-stats">
        <strong><AppIcon name="flame" :size="17" /> 连续 {{ calendar.streak.current }} 天</strong>
        <span><AppIcon name="snowflake" :size="17" /> 冻结卡 {{ calendar.remaining }}/1</span>
      </div>
      <div class="calendar-goals">
        <p><AppIcon :name="calendar.monthly.icon" :size="16" />
          <strong>{{ calendar.monthly.title }}</strong>
          <span>{{ Math.min(calendar.monthly.count, calendar.monthly.threshold) }}/{{ calendar.monthly.threshold }} 天</span>
          <span v-if="calendar.monthly.unlockedDay">已解锁</span>
        </p>
        <button v-if="nextAchievement" type="button" class="calendar-next-goal" @click="selectDay(nextAchievement?.day)">
          <AppIcon name="flag" :size="16" /> {{ nextAchievement.label }}
        </button>
      </div>

      <div class="calendar-weekdays" aria-hidden="true"><span v-for="day in weekdays" :key="day">{{ day }}</span></div>
      <div class="calendar-grid" :aria-label="shownMonth + '任务日历'">
        <span v-for="offset in calendar.leading" :key="'blank-' + offset" aria-hidden="true"></span>
        <div v-for="entry in calendar.days" :key="entry.day" class="calendar-cell"
          :class="{ 'is-golden': entry.golden, 'gold-start': entry.golden && !calendar.days[Number(entry.day.slice(8)) - 2]?.golden,
            'gold-end': entry.goldenEnd }">
          <button class="calendar-date" type="button" :data-status="entry.status"
            :disabled="entry.status === 'future' && !projectedByDay.has(entry.day)" :aria-current="entry.day === today ? 'date' : undefined"
            :aria-pressed="entry.day === selectedDay"
            :aria-label="dayLabel(entry)" @click="selectDay(entry.day)">
            <span>{{ Number(entry.day.slice(8)) }}</span>
            <span class="date-markers">
              <small v-if="entry.milestone?.coins">+{{ entry.milestone.coins }}</small>
              <AppIcon v-else-if="entry.milestone" :name="entry.milestone.icon ?? 'spark'" :size="13" />
              <AppIcon v-if="entry.monthlyBadge" :name="calendar.monthly.icon" :size="13" />
              <AppIcon v-if="entry.status === 'frozen'" name="snowflake" :size="13" />
              <AppIcon v-if="projectedByDay.has(entry.day)" :name="projectedByDay.get(entry.day)?.[0]?.icon ?? 'flag'" :size="13" />
            </span>
          </button>
        </div>
      </div>

      <ul class="calendar-legend" aria-label="打卡状态图例">
        <li><i data-status="complete"></i>已打卡</li><li><i data-status="partial"></i>未做完</li>
        <li><i data-status="missed"></i>漏打卡</li><li><i data-status="frozen"></i>冻结</li>
        <li><i class="legend-gold"></i>首个连续 7 天</li>
        <li v-if="projectedDates.length"><AppIcon name="flag" :size="13" />预计成就</li>
      </ul>

      <section v-if="selected" class="calendar-details" aria-live="polite">
        <header><strong>{{ dateLabel(selected.day) }} · {{ statusText(selected) }}</strong>
          <span v-if="selected.milestone?.coins" class="calendar-bonus">+{{ selected.milestone.coins }} 金币</span></header>
        <ul v-if="selected.milestone || selected.monthlyBadge || selectedMarkers.length" class="calendar-projections">
          <li v-if="selected.milestone"><AppIcon :name="selected.milestone.icon ?? 'spark'" :size="16" />
            达成「{{ selected.milestone.label }}」 · 连续 {{ selected.milestone.threshold }} 天
            <span v-if="selected.milestone.claimableCoins">· {{ selected.milestone.claimableCoins }} 金币待领取</span>
          </li>
          <li v-if="selected.monthlyBadge"><AppIcon :name="calendar.monthly.icon" :size="16" /> 解锁「{{ calendar.monthly.title }}」勋章
            <span v-if="selected.monthlyBadge.claimableCoins">· {{ selected.monthlyBadge.claimableCoins }} 金币待领取</span>
            <span v-else-if="selected.monthlyBadge.coins">· 已领 {{ selected.monthlyBadge.coins }} 金币</span>
          </li>
          <li v-for="marker in selectedMarkers" :key="marker.id">
            <AppIcon :name="marker.icon ?? 'flag'" :size="16" /> {{ marker.label }}
          </li>
        </ul>
        <template v-if="selected.status !== 'future'">
          <dl class="calendar-metrics">
            <div><dt>新词</dt><dd>{{ selected.tasks?.totals.newWords ? `${selected.tasks.newWords}/${selected.tasks.totals.newWords}` : '未安排' }}</dd></div>
            <div><dt>词义复习</dt><dd>{{ selected.tasks?.totals.meaning ? `${selected.tasks.meaning}/${selected.tasks.totals.meaning}` : '未安排' }}</dd></div>
            <div><dt>拼写复习</dt><dd>{{ selected.tasks?.totals.spelling ? `${selected.tasks.spelling}/${selected.tasks.totals.spelling}` : '未安排' }}</dd></div>
            <div><dt>新词练习</dt><dd>{{ displayScore(selected.practice) }}</dd></div>
            <div><dt>单元自测</dt><dd :title="selected.test?.unitTitle">{{ displayScore(selected.test) }}</dd></div>
          </dl>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.check-in-calendar {
  --check-complete: #f6ae55;
  --check-partial: #ffe0b6;
  --check-missed: #e4e3dd;
  --check-frozen: #cfe8fa;
  --check-gold: #ffd26b;
  display: grid; min-width: 0; gap: 7px;
}
.calendar-nav { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; text-align: center; }
.calendar-arrow {
  display: grid; place-items: center; min-height: 44px; padding: 0;
  color: var(--game-forest); border: 0; background: transparent;
}
.calendar-arrow:disabled { opacity: .35; }
.calendar-stats, .calendar-legend, .calendar-details header { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 9px; }
.calendar-stats > *, .calendar-legend li, .calendar-projections li { display: flex; align-items: center; gap: 4px; }
.calendar-stats { font-size: .88rem; }
.calendar-goals { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 3px 10px; font-size: .78rem; }
.calendar-goals p, .calendar-next-goal { display: flex; align-items: center; gap: 4px; }
.calendar-next-goal { border: 0; background: transparent; padding: 3px 0; color: var(--game-forest); text-align: start; }
.calendar-next-goal:hover { text-decoration: underline; }
.calendar-weekdays, .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; }
.calendar-weekdays { color: var(--game-muted); font-size: .8rem; }
.calendar-cell { display: grid; place-items: center; min-width: 0; }
.calendar-cell.is-golden { background: var(--check-gold); }
.calendar-cell.gold-start, .calendar-cell.is-golden:nth-child(7n + 1) { border-start-start-radius: 8px; border-end-start-radius: 8px; }
.calendar-cell.gold-end, .calendar-cell.is-golden:nth-child(7n) { border-start-end-radius: 8px; border-end-end-radius: 8px; }
.calendar-date {
  display: flex; justify-content: center; align-items: center; flex-direction: column;
  inline-size: calc(100% - 4px); min-width: 0; min-height: 40px; padding: 1px 0;
  border: 2px solid transparent; border-radius: 7px; color: var(--game-ink); background: transparent;
  font: 750 .9rem var(--game-number-font); line-height: 1.05;
}
.calendar-date small { font-size: .68rem; }
.date-markers { display: flex; align-items: center; gap: 1px; color: #78470c; }
[data-status="complete"] { background-color: var(--check-complete); }
[data-status="partial"] { background-color: var(--check-partial); }
[data-status="missed"] { background-color: var(--check-missed); color: #43413c; }
[data-status="frozen"] { background-color: var(--check-frozen); color: #1f4768; }
.calendar-cell.is-golden .calendar-date { background: transparent; }
.calendar-date[aria-current="date"] { outline: 1px dashed var(--game-forest); outline-offset: -2px; }
.calendar-date[aria-pressed="true"] { border-color: var(--game-forest); }
.calendar-date:focus-visible, .calendar-arrow:focus-visible { outline: 2px solid var(--game-forest); outline-offset: -2px; }
.calendar-date:disabled { color: var(--game-muted); }
.calendar-legend, .calendar-projections { list-style: none; margin: 0; padding: 0; font-size: .75rem; }
.calendar-legend { justify-content: flex-start; }
.calendar-legend i { display: block; width: 9px; height: 9px; border-radius: 3px; }
.legend-gold { background-color: var(--check-gold); }
.calendar-details { display: grid; gap: 4px; padding: 7px; border: 1px solid var(--game-stone-edge); background: var(--game-warm-white); }
.calendar-details header, .calendar-bonus { font-size: .83rem; }
.calendar-bonus { color: #78470c; font-weight: 750; }
.calendar-metrics { display: flex; flex-wrap: wrap; gap: 3px 11px; margin: 0; font-size: .78rem; }
.calendar-metrics div { display: flex; align-items: baseline; gap: 3px; }
.calendar-metrics dt { color: var(--game-muted); }
.calendar-metrics dd { margin: 0; font-weight: 700; }
</style>
