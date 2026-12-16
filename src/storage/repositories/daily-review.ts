import { localReviewDay, reviewCardKey } from '../../services/review/review-queue'
import { rewardWordKey } from '../../services/rewards/rules'
import type { DailyQuest } from '../../types/rewards'
import { db } from '../db'

export async function readDailyReviewWork(quest: DailyQuest, learned: ReadonlySet<string>, now: number) {
  const initialIds = new Set(quest.review.map(({ cardId }) => cardId))
  const newIds = new Set(quest.words.filter((word) => learned.has(JSON.stringify(rewardWordKey(word))))
    .map((word) => reviewCardKey({ userId: quest.userId, ...word }, 'spelling')))
  const ids = [...new Set([...initialIds, ...newIds])]
  const { start, end } = localReviewDay(new Date(`${quest.day}T00:00:00`).getTime())
  const cards = await db.reviewCards.bulkGet(ids)
  const pending = cards.flatMap((card) => card && (card.memory.last_review === undefined
    || card.memory.last_review < start || card.dueAt < end) ? [card] : [])
  const first = pending.filter((card) => (card.memory.last_review ?? 0) < start)
  return {
    pending: pending.length,
    ready: pending.filter(({ dueAt }) => dueAt <= now).length,
    initialOldReady: first.filter(({ id, dueAt }) => initialIds.has(id) && dueAt <= now).length,
    initialNew: first.filter(({ id }) => newIds.has(id)).length,
    followUp: pending.length - first.length,
    nextAt: pending.reduce<number | undefined>((next, { dueAt }) =>
      dueAt > now && (next === undefined || dueAt < next) ? dueAt : next, undefined),
    cardIds: pending.map(({ id }) => id),
  }
}
