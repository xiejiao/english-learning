import Dexie from 'dexie'
import { studyWordKey } from '../../services/learning/new-words'
import { spellingMastery } from '../../services/learning/mastery'
import { localReviewDay, priorityFor, reviewCardKey, reviewLogKey } from '../../services/review/review-queue'
import { newReviewMemory, reviewSettings, scheduleReview } from '../../services/review/review-scheduler'
import { normalizeSpelling } from '../../services/textbook/spelling'
import { questId, rewardDay } from '../../services/rewards/rules'
import type { WordProgress } from '../../types/learning'
import type { PersonalWordReference } from '../../types/personal-vocabulary'
import type { ReviewCard, ReviewGrade, ReviewLog, ReviewMaterial, ReviewResponse, ReviewSession } from '../../types/review'
import { db } from '../db'
import { dailyLearnedWords, rewardReview, rewardsForDay, rewardWriteTables } from './rewards'
import { readDailyReviewWork } from './daily-review'

type Vocabulary = ReadonlyMap<string, ReviewMaterial>
type LearnedWord = Pick<WordProgress, 'userId' | 'textbookId' | 'unitId' | 'wordId'>
const dimensions = ['meaning', 'spelling'] as const

// Call inside the same transaction as the first-learning write or the backfill.
export async function ensureReviewCards(word: LearnedWord, now: number) {
  const dimension = 'spelling'
  const id = reviewCardKey(word, dimension)
  if (await db.reviewCards.get(id)) return
  const memory = newReviewMemory(now)
  await db.reviewCards.add({ id, userId: word.userId, textbookId: word.textbookId, unitId: word.unitId, wordId: word.wordId,
    dimension, memory, dueAt: memory.due, updatedAt: now,
    schedulerVersion: reviewSettings.schedulerVersion })
}

async function backfill(userId: string, textbookId: string, now: number) {
  const key = `spellingReviewSeeded:${JSON.stringify([userId, textbookId])}`
  if (await db.settings.get(key)) return
  return db.transaction('rw', db.settings, db.wordProgress, db.reviewCards, async () => {
    if (await db.settings.get(key)) return
    const words = await db.wordProgress.where('[userId+textbookId]').equals([userId, textbookId])
      .filter((word) => !!word.firstLearnedAt).toArray()
    for (const word of words) await ensureReviewCards(word, now)
    await db.settings.add({ key, value: '1' })
  })
}

function currentRound(session: ReviewSession, spellingPlan: boolean, start: number) {
  return !session.interruptedAt && (!spellingPlan || (!!session.spellingPlan && session.createdAt >= start))
}

async function activeAcrossBooks(userId: string, textbookIds: string[], spellingPlan: boolean, start: number, interruptAt?: number) {
  let current: ReviewSession | undefined
  for (const id of textbookIds) {
    const active = await db.reviewSessions.where('[userId+textbookId+status]').equals([userId, id, 'active']).toArray()
    for (const session of active) {
      if (currentRound(session, spellingPlan, start)) current ??= session
      else if (interruptAt && !session.interruptedAt) await db.reviewSessions.update(session.id, { interruptedAt: interruptAt })
    }
  }
  return current
}

export async function readPersonalReviewCards(userId: string, references: PersonalWordReference[]) {
  const cards = await db.reviewCards.bulkGet(references.flatMap((reference) =>
    dimensions.map((dimension) => reviewCardKey({ userId, ...reference }, dimension))))
  return cards.filter((card): card is ReviewCard => !!card)
}

export async function readMemoryCards(userId: string, textbookIds: string[], vocabulary: Vocabulary, now: number) {
  await Promise.all(textbookIds.map((id) => backfill(userId, id, now)))
  return db.transaction('r', [db.reviewCards, db.reviewLogs, db.wordProgress, db.assessments], async () => {
    const [cards, logs, words, assessments] = await Promise.all([
      db.reviewCards.where('userId').equals(userId).filter((card) => card.dimension === 'spelling').toArray(),
      db.reviewLogs.where('userId').equals(userId).toArray(), db.wordProgress.where('userId').equals(userId).toArray(),
      db.assessments.where('userId').equals(userId).toArray(),
    ])
    const mastery = spellingMastery(assessments, logs, words)
    return cards.filter(({ textbookId }) => textbookIds.includes(textbookId)).flatMap((card) => {
      const material = vocabulary.get(studyWordKey(card.unitId, card.wordId))
      return material ? [{ ...material, id: card.id, textbookId: card.textbookId, unitId: card.unitId,
        dueAt: card.dueAt, ...mastery(card) }] : []
    }).sort((a, b) => a.dueAt - b.dueAt || a.word.localeCompare(b.word))
  })
}

function dueCards(userId: string, textbookId: string, vocabulary: Vocabulary, before: number, inclusive: boolean, spellingPlan: boolean) {
  return db.reviewCards.where('[userId+textbookId+dueAt]')
    .between([userId, textbookId, Dexie.minKey], [userId, textbookId, before], true, inclusive)
    .filter((card) => (!spellingPlan || card.dimension === 'spelling') && vocabulary.has(studyWordKey(card.unitId, card.wordId))).toArray()
}

function sortQueue(cards: ReviewCard[], start: number) {
  return cards.sort((a, b) => priorityFor(a, start) - priorityFor(b, start) || a.dueAt - b.dueAt || a.id.localeCompare(b.id))
}

export async function readReviewOverview(userId: string, textbookIds: string[], vocabulary: Vocabulary, now: number) {
  await Promise.all(textbookIds.map((id) => backfill(userId, id, now)))
  const day = localReviewDay(now)
  return db.transaction('r', db.reviewCards, db.reviewSessions, db.reviewLogs, db.dailyQuests, async () => {
    const quest = await db.dailyQuests.get(questId(userId, rewardDay(new Date(now))))
    const previous = new Date(day.start)
    previous.setDate(previous.getDate() - 1)
    const yesterday = await db.dailyQuests.get(questId(userId, rewardDay(previous)))
    const previousIds = new Set([...(yesterday?.review.map(({ cardId }) => cardId) ?? []),
      ...(yesterday?.words.map((word) => reviewCardKey({ userId, ...word }, 'spelling')) ?? [])])
    const spellingPlan = !quest || !!quest.spellingPlan
    const [groups, active] = await Promise.all([
      Promise.all(textbookIds.map(async (id) => {
        const [due, logs, next] = await Promise.all([
          dueCards(userId, id, vocabulary, day.end, false, spellingPlan),
          db.reviewLogs.where('[userId+textbookId+reviewedAt]')
            .between([userId, id, day.start], [userId, id, day.end], true, false).toArray(),
          db.reviewCards.where('[userId+textbookId+dueAt]')
            .between([userId, id, now], [userId, id, Dexie.maxKey], false, true)
            .filter((card) => (!spellingPlan || card.dimension === 'spelling') && vocabulary.has(studyWordKey(card.unitId, card.wordId))).first(),
        ])
        return { due, logs, next }
      })),
      activeAcrossBooks(userId, textbookIds, spellingPlan, day.start),
    ])
    const due = groups.flatMap((group) => group.due)
    const logs = groups.flatMap((group) => group.logs).sort((a, b) => b.reviewedAt - a.reviewedAt)
    const next = groups.flatMap((group) => group.next ? [group.next.dueAt] : []).sort((a, b) => a - b)[0]
    const first = due.filter((card) => card.memory.reps === 0).length
    const overdue = due.filter((card) => priorityFor(card, day.start) === 0).length
    const ready = due.filter((card) => card.dueAt <= now).length
    return {
      dayStart: day.start,
      activeId: active?.id,
      latestResultId: logs.find((log) => log.sessionId !== active?.id)?.sessionId,
      pending: due.length,
      meaning: due.filter((card) => card.dimension === 'meaning').length,
      spelling: due.filter((card) => card.dimension === 'spelling').length,
      completed: new Set(logs.filter((log) => !spellingPlan || log.dimension === 'spelling').map((log) => log.cardId)).size,
      overdue, first, today: due.length - first - overdue, ready,
      nextDueAt: next,
      queue: sortQueue(due, day.start).map((card) => ({
        id: card.id, dimension: card.dimension, dueAt: card.dueAt,
        category: priorityFor(card, day.start), word: vocabulary.get(studyWordKey(card.unitId, card.wordId))?.word,
        unfinishedYesterday: card.dueAt < day.start && previousIds.has(card.id),
      })),
    }
  })
}

export async function openReview(userId: string, textbookIds: string[], isDemo: boolean, vocabulary: Vocabulary, now: number) {
  await Promise.all(textbookIds.map((id) => backfill(userId, id, now)))
  return db.transaction('rw', [db.reviewSessions, ...rewardWriteTables], async () => {
    const day = rewardDay(new Date(now))
    const quest = await db.dailyQuests.get(questId(userId, day))
    if (!quest && !isDemo) return undefined
    const spellingPlan = !quest || !!quest.spellingPlan
    const { start } = localReviewDay(now)
    const active = await activeAcrossBooks(userId, textbookIds, spellingPlan, start, now)
    if (active) return active
    const due = (await Promise.all(textbookIds.map((id) => dueCards(userId, id, vocabulary, now, true, spellingPlan)))).flat()
    let available = due
    if (quest?.spellingPlan && !isDemo) {
      const [entries, progress] = await Promise.all([rewardsForDay(userId, day), db.wordProgress.where('userId').equals(userId).toArray()])
      const learned = await dailyLearnedWords(userId, day, entries, progress)
      const work = await readDailyReviewWork(quest, learned, now)
      const required = new Set(work.cardIds)
      available = due.filter(({ id }) => required.has(id))
      if (entries.some(({ kind }) => kind === 'daily-goal')) available = due
    }
    const items = sortQueue(available, start)
      .slice(0, reviewSettings.sessionLimit).flatMap((card) => {
        const material = vocabulary.get(studyWordKey(card.unitId, card.wordId))
        return material ? [{ ...material, cardId: card.id, textbookId: card.textbookId, unitId: card.unitId, wordId: card.wordId, dimension: card.dimension }] : []
      })
    if (!items.length) return undefined
    const session: ReviewSession = {
      id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      userId, textbookId: textbookIds[0], isDemo, spellingPlan, items, status: 'active', position: 0, createdAt: now,
    }
    await db.reviewSessions.add(session)
    return session
  })
}

export async function readReviewSession(userId: string, id: string) {
  const session = await db.reviewSessions.get(id)
  return session?.userId === userId ? session : undefined
}

export async function loadReviewRound(userId: string, id: string, now = Date.now()) {
  const session = await readReviewSession(userId, id)
  if (session?.status !== 'active') return session
  const quest = await db.dailyQuests.get(questId(userId, rewardDay(new Date(now))))
  return currentRound(session, !quest || !!quest.spellingPlan, localReviewDay(now).start)
    ? session : { ...session, interruptedAt: session.interruptedAt ?? now }
}

export function revealReviewAnswer(userId: string, id: string, position: number) {
  return db.transaction('rw', db.reviewSessions, async () => {
    const session = await readReviewSession(userId, id)
    if (session?.status !== 'active' || session.position !== position || session.items[position]?.dimension !== 'meaning') return session
    session.revealedPosition = position
    await db.reviewSessions.put(session)
    return session
  })
}

export function submitReview(userId: string, id: string, position: number, response: ReviewResponse, now: number) {
  return db.transaction('rw', [db.reviewSessions, ...rewardWriteTables], async () => {
    const session = await readReviewSession(userId, id)
    if (!session) return undefined
    const logId = reviewLogKey(id, position)
    const saved = await db.reviewLogs.get(logId)
    if (saved?.userId === userId) return { session, log: saved }
    if (session.status !== 'active' || session.interruptedAt || session.position !== position) return undefined
    const { start, end } = localReviewDay(now)
    const quest = await db.dailyQuests.get(questId(userId, rewardDay(new Date(now))))
    if ((!quest || quest.spellingPlan) && !currentRound(session, true, start)) return undefined
    const item = session.items[position]
    if (!item || item.dimension !== response.dimension) return undefined
    if (response.dimension === 'meaning' && session.revealedPosition !== position) return undefined
    if (response.dimension === 'spelling' && !response.forgot && !response.spelling.trim()) return undefined

    const card = await db.reviewCards.get(item.cardId)
    const textbookId = item.textbookId ?? session.textbookId
    if (!card || card.id !== reviewCardKey({ ...item, userId, textbookId }, item.dimension)
      || card.userId !== userId || card.textbookId !== textbookId || card.dueAt > now) return undefined
    if (card.schedulerVersion !== reviewSettings.schedulerVersion) throw new Error('复习卡的调度版本不兼容')
    const submitted = response.dimension === 'spelling' ? response.spelling.trim() : undefined
    const correct = response.dimension === 'spelling'
      ? !response.forgot && normalizeSpelling(response.spelling) === normalizeSpelling(item.word) : undefined
    const grade: ReviewGrade = response.dimension === 'meaning' ? response.grade : correct ? 'good' : 'again'
    const memory = scheduleReview(card.memory, grade, now)
    if (session.spellingPlan && response.dimension === 'spelling' && correct === false) {
      const failedBefore = await db.reviewLogs.where('[userId+textbookId+reviewedAt]')
        .between([userId, textbookId, start], [userId, textbookId, end], true, false)
        .filter((log) => log.cardId === card.id && log.correct === false).first()
      if (failedBefore) memory.due = Math.max(memory.due, end)
    }
    const log: ReviewLog = {
      id: logId, sessionId: id, position, cardId: card.id, userId, textbookId: card.textbookId,
      unitId: card.unitId, wordId: card.wordId, dimension: card.dimension, grade, reviewedAt: now,
      source: response.dimension === 'meaning' ? 'self-recall' : 'objective-spelling',
      submitted, correct, before: card.memory, after: memory, schedulerVersion: card.schedulerVersion,
    }
    session.position++
    delete session.revealedPosition
    if (session.position === session.items.length) {
      session.status = 'completed'
      session.completedAt = now
    }
    await db.reviewCards.put({ ...card, memory, dueAt: memory.due, updatedAt: now })
    await db.reviewLogs.add(log)
    await db.reviewSessions.put(session)
    await rewardReview(log, session.isDemo)
    return { session, log }
  })
}

export function readReviewResult(userId: string, id: string) {
  return db.transaction('r', [db.reviewSessions, db.reviewLogs, db.reviewCards, db.assessments, db.wordProgress], async () => {
    const session = await readReviewSession(userId, id)
    if (!session) return undefined
    const logs = await db.reviewLogs.where('sessionId').equals(id).filter((log) => log.userId === userId).sortBy('position')
    const newlyStable: string[] = []
    if (session.spellingPlan && !session.isDemo && session.completedAt) {
      const at = session.completedAt
      const [allLogs, words, assessments, cards] = await Promise.all([
        db.reviewLogs.where('userId').equals(userId).filter((log) => log.reviewedAt <= at).toArray(),
        db.wordProgress.where('userId').equals(userId).toArray(),
        db.assessments.where('userId').equals(userId).toArray(),
        db.reviewCards.bulkGet(logs.map(({ cardId }) => cardId)),
      ])
      const mastery = spellingMastery(assessments.map((round) => ({ ...round,
        answers: round.answers.filter(({ answeredAt }) => Date.parse(answeredAt) <= at),
      })), allLogs, words)
      for (const [index, log] of logs.entries()) {
        const card = cards[index]
        if (!card || !log.correct) continue
        const result = mastery({ ...card, memory: log.after })
        if (result.status === 'stable' && result.outcomes[0]?.at === log.reviewedAt && !result.outcomes[2]?.correct) {
          newlyStable.push(session.items[log.position].word)
        }
      }
    }
    return { session, logs, newlyStable }
  })
}
