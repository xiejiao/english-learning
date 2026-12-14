import type { DailyQuest, RewardEntry, RewardKind } from '../../types/rewards'
import { levels } from './config'

export function rewardDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function rewardId(userId: string, kind: RewardKind, key: string[]) {
  return JSON.stringify([userId, kind, ...key])
}

export function questId(userId: string, day: string) {
  return JSON.stringify([userId, day])
}

export function achievementId(userId: string, id: string) {
  return JSON.stringify([userId, id])
}

export function rewardWordKey(word: { textbookId: string; unitId: string; wordId: string }) {
  return [word.textbookId, word.unitId, word.wordId]
}

export function questProgress(quest: DailyQuest, entries: RewardEntry[], learned: ReadonlySet<string>) {
  const reviewed = new Set(entries.filter(({ kind }) => kind === 'meaning-review' || kind === 'spelling-review').map(({ key }) => key[1]))
  const words = quest.words.filter((word) => learned.has(JSON.stringify(rewardWordKey(word))))
  const cards = quest.review.filter(({ cardId }) => reviewed.has(cardId))
  return {
    textbook: words.filter(({ personal }) => !personal).length,
    personal: words.filter(({ personal }) => personal).length,
    meaning: cards.filter(({ dimension }) => dimension === 'meaning').length,
    spelling: cards.filter(({ dimension }) => dimension === 'spelling').length,
    newComplete: words.length === quest.words.length,
    reviewComplete: cards.length === quest.review.length,
  }
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000

export function studyStreak(entries: RewardEntry[], today: string, frozenDays?: ReadonlySet<string>) {
  const days = [...new Set(entries.filter(({ kind, day }) => kind === 'daily-goal' && day <= today)
    .map(({ day }) => day))].sort()
  const tracked = frozenDays ? [...new Set([...days, ...frozenDays])].filter((day) => day <= today).sort() : days
  let length = 0
  let longest = 0
  let previous = Number.NEGATIVE_INFINITY
  const completed = new Set(days)
  for (const day of tracked) {
    const number = dayNumber(day)
    if (number !== previous + 1) length = 0
    if (completed.has(day)) length++
    longest = Math.max(longest, length)
    previous = number
  }
  return { current: dayNumber(today) - previous <= 1 ? length : 0, longest, lastDay: days.at(-1) }
}

export function xpLevel(exp: number) {
  const next = levels.findIndex(({ min }) => min > exp)
  const index = next === -1 ? levels.length - 1 : Math.max(0, next - 1)
  return { ...levels[index], next: levels[next]?.min }
}

export function rewardTotals(entries: RewardEntry[]) {
  return entries.reduce((total, entry) => {
    total.exp += entry.exp
    total.coins += entry.coins
    return total
  }, { exp: 0, coins: 0 })
}
