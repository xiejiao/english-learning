import type { RewardEntry } from '../../types/rewards'
import { badgeReceipt } from './badges'
import { monthlyCheckInBadge, streakCoins, streakMilestoneBadges } from './config'
import { studyStreak } from './rules'

// A future marker is display-only and does not grant any reward or change a day's status.
export interface CheckInCalendarMarker {
  id: string
  day: string
  label: string
  icon?: string
}

export interface EarnedCheckInMilestone extends CheckInCalendarMarker {
  coins?: number
  claimableCoins?: number
  threshold: number
}

export const freezeStartKey = (userId: string) => `checkInFreezeStart:${userId}`

export function shiftCheckInDay(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function shiftCheckInMonth(month: string, offset: number) {
  const date = new Date(month + '-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

export function checkInMonthDays(month: string) {
  const first = month + '-01'
  const lastDay = Number(shiftCheckInDay(shiftCheckInMonth(month, 1) + '-01', -1).slice(-2))
  return {
    leading: (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7,
    dates: Array.from({ length: lastDay }, (_, index) => month + '-' + String(index + 1).padStart(2, '0')),
  }
}

export function completedCheckInDays(entries: RewardEntry[], today: string) {
  return [...new Set(entries.filter(({ kind, day }) => kind === 'daily-goal' && day <= today)
    .map(({ day }) => day))].sort()
}

export function monthlyCheckInProgress(completedDays: readonly string[], month: string) {
  const days = completedDays.filter((day) => day.startsWith(month))
  return { ...monthlyCheckInBadge, id: `check-in-month:${month}`, count: days.length,
    unlockedDay: days.at(monthlyCheckInBadge.threshold - 1) }
}

export function checkInMilestones(entries: RewardEntry[], completedDays: readonly string[], today: string) {
  const firstAvailableDay = completedDays.at(-1) === today ? shiftCheckInDay(today, 1) : today
  const reached = new Map<number, string>()
  let previous: string | undefined
  let consecutive = 0
  for (const day of completedDays) {
    consecutive = previous && day === shiftCheckInDay(previous, 1) ? consecutive + 1 : 1
    if (!reached.has(consecutive)) reached.set(consecutive, day)
    previous = day
  }
  if (previous && previous < shiftCheckInDay(today, -1)) consecutive = 0

  const earned: EarnedCheckInMilestone[] = []
  const projected: CheckInCalendarMarker[] = []
  for (const { id, title, threshold, icon } of streakMilestoneBadges) {
    const receipt = badgeReceipt(entries, id)
    const earnedDay = receipt?.kind === 'streak' && receipt.day <= today ? receipt.day : reached.get(threshold)
    if (earnedDay) {
      earned.push({ id, day: earnedDay, label: title, icon, threshold, coins: receipt?.coins,
        claimableCoins: receipt ? undefined : streakCoins[threshold] })
    } else {
      const remaining = threshold - consecutive
      const coins = streakCoins[threshold]
      projected.push({
        id, day: shiftCheckInDay(firstAvailableDay, remaining - 1), icon: 'flag',
        label: `「${title}」还差连续达标 ${remaining} 天，解锁后可领 ${coins} 金币`,
      })
    }
  }

  const month = today.slice(0, 7)
  const monthly = monthlyCheckInProgress(completedDays, month)
  if (!monthly.unlockedDay) {
    const remaining = monthly.threshold - monthly.count
    const date = shiftCheckInDay(firstAvailableDay, remaining - 1)
    if (date.startsWith(month)) {
      projected.push({
        id: monthly.id, day: date, icon: 'flag', label: `「${monthly.title}」本月再达标 ${remaining} 天，解锁后可领 ${monthly.coins} 金币`,
      })
    }
  }
  return { earned, projected }
}

export function checkInStreak(entries: RewardEntry[], today: string, freezeStart?: string) {
  const completed = completedCheckInDays(entries, today)
  const frozen = new Set<string>()
  const usedMonths = new Set<string>()
  const last = completed.at(-1)
  const boundaries = last === today ? completed : [...completed, today]

  if (freezeStart) {
    for (let index = 1; index < boundaries.length; index++) {
      // A freeze can only protect the gap immediately after an existing streak.
      for (let day = shiftCheckInDay(boundaries[index - 1], 1); day < boundaries[index]; day = shiftCheckInDay(day, 1)) {
        const month = day.slice(0, 7)
        if (day < freezeStart || usedMonths.has(month)) break
        frozen.add(day)
        usedMonths.add(month)
      }
    }
  }

  return {
    streak: studyStreak(entries, today, frozen), frozen,
    remaining: freezeStart && freezeStart <= today && !usedMonths.has(today.slice(0, 7)) ? 1 : 0,
    trackedFrom: completed[0] && (!freezeStart || completed[0] < freezeStart) ? completed[0] : freezeStart,
  }
}
