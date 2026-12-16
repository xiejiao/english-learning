import Dexie from 'dexie'
import {
  activeStudyFor, DAILY_NEW_WORD_GOAL, DEFAULT_PERSONAL_DAILY_LIMIT, firstStudyDay, hasStudiedWord, isDailyWordGoal, isPersonalDailyLimit, isSuggestedStudyMinutes, localStudyDay,
  nextStudyPosition, overviewViewedCount,
} from '../../services/learning/new-words'
import type { StudySession, StudySnapshot, StudyWord, WordProgress } from '../../types/learning'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import { db } from '../db'
import { ensureReviewCards } from './reviews'
import { rewardCompletedStudy, rewardWriteTables, settleDailyRewards } from './rewards'

function progressFor(userId: string, textbookId: string) {
  return db.wordProgress.where('[userId+textbookId]').equals([userId, textbookId]).toArray()
}

export async function readProgressForBooks(userId: string, textbookIds: string[]) {
  return (await Promise.all([...new Set(textbookIds)].map((id) => progressFor(userId, id)))).flat()
}

function sessionsFor(userId: string, textbookId: string, status: StudySession['status']) {
  return db.studySessions.where('[userId+textbookId+status]').equals([userId, textbookId, status])
}

function dailyGoalKey(userId: string) {
  return `dailyWordGoal:${userId}`
}

export async function readDailyWordGoal(userId: string) {
  const value = Number((await db.settings.get(dailyGoalKey(userId)))?.value)
  return isDailyWordGoal(value) ? value : DAILY_NEW_WORD_GOAL
}

export async function saveDailyWordGoal(userId: string, goal: number) {
  if (!isDailyWordGoal(goal)) throw new Error('每日新词目标必须是正整数')
  await db.settings.put({ key: dailyGoalKey(userId), value: String(goal) })
}

export async function readPersonalDailyLimit(userId: string) {
  const value = Number((await db.settings.get(`personalDailyLimit:${userId}`))?.value)
  return isPersonalDailyLimit(value) ? value : DEFAULT_PERSONAL_DAILY_LIMIT
}

export async function savePersonalDailyLimit(userId: string, value: number) {
  if (!isPersonalDailyLimit(value)) throw new Error('每日个人生词上限必须是非负整数。')
  await db.settings.put({ key: `personalDailyLimit:${userId}`, value: String(value) })
}

export async function readSuggestedStudyMinutes(userId: string) {
  const minutes = Number((await db.settings.get(`suggestedStudyMinutes:${userId}`))?.value)
  return isSuggestedStudyMinutes(minutes) ? minutes : undefined
}

export function readStudySnapshot(userId: string, textbookId: string, personalItems: StudyWord[] = []): Promise<StudySnapshot> {
  return db.transaction('r', db.wordProgress, db.studySessions, db.settings, async () => {
    const [progress, sessions, latestCompleted, dailyGoal, personalProgress, personalActive, suggestedStudyMinutes] = await Promise.all([
      progressFor(userId, textbookId),
      sessionsFor(userId, textbookId, 'active').toArray(),
      db.studySessions.where('[userId+textbookId+completedAt]')
        .between([userId, textbookId, Dexie.minKey], [userId, textbookId, Dexie.maxKey], true, true).last(),
      readDailyWordGoal(userId),
      readPersonalProgress(userId, personalItems),
      sessionsFor(userId, PERSONAL_SCOPE, 'active').first(),
      readSuggestedStudyMinutes(userId),
    ])
    return {
      progress, dailyGoal, latestCompleted, personalProgress, personalActive, suggestedStudyMinutes,
      active: sessions.find((session) => session.mode !== 'overview' && !session.dailyAssignment),
      activeAssignments: sessions.filter((session) => !!session.dailyAssignment),
      activeOverviews: sessions.filter((session) => session.mode === 'overview'),
    }
  })
}

export async function readStudySession(userId: string, sessionId: string) {
  const session = await db.studySessions.get(sessionId)
  return session?.userId === userId ? session : undefined
}

export async function readPersonalProgress(userId: string, items: StudyWord[]) {
  const keys = items.map<[string, string, string, string]>((item) => [userId, item.textbookId ?? '', item.unitId, item.word.id])
  const progress = await db.wordProgress.bulkGet(keys)
  return progress.filter((entry): entry is WordProgress => !!entry)
}

function wordKey({ userId, textbookId }: StudySession, item: StudyWord): [string, string, string, string] {
  return [userId, item.textbookId ?? textbookId, item.unitId, item.word.id]
}

function viewedRecord(session: StudySession, item: StudyWord, now: string): WordProgress {
  return {
    userId: session.userId,
    textbookId: item.textbookId ?? session.textbookId,
    unitId: item.unitId,
    wordId: item.word.id,
    firstViewedAt: now,
    learningCount: 0,
    state: 'viewed',
  }
}

async function markViewed(session: StudySession, now: string) {
  const item = session.items[session.position]
  if (item && !(await db.wordProgress.get(wordKey(session, item)))) {
    await db.wordProgress.add(viewedRecord(session, item, now))
  }
}

export function openStudySession(
  userId: string,
  textbookId: string,
  mode: NonNullable<StudySession['mode']>,
  unitId: string | undefined,
  dailyAssignment: StudySession['dailyAssignment'],
  create: (progress: WordProgress[]) => StudySession | undefined | Promise<StudySession | undefined>,
) {
  return db.transaction('rw', db.studySessions, db.wordProgress, async () => {
    const sessions = await sessionsFor(userId, textbookId, 'active').toArray()
    const active = activeStudyFor(sessions, mode, unitId, dailyAssignment)
    if (active) return active

    const session = await create(await progressFor(userId, textbookId))
    if (!session) return undefined

    await db.studySessions.add(session)
    await markViewed(session, session.createdAt)
    return session
  })
}

export function moveStudySession(userId: string, id: string, position: number, offset: -1 | 1) {
  return db.transaction('rw', db.studySessions, db.wordProgress, async () => {
    const session = await readStudySession(userId, id)
    if (session?.status !== 'active' || session.position !== position) return session

    const target = offset === 1 ? nextStudyPosition(session) : position - 1
    if (target === undefined || !session.items[target]) return session

    session.position = target
    if (session.mode === 'overview') session.furthestPosition = Math.max(session.furthestPosition ?? position, target)
    await markViewed(session, new Date().toISOString())
    await db.studySessions.put(session)
    return session
  })
}

export function completeStudyWord(userId: string, id: string, position: number) {
  return db.transaction('rw', rewardWriteTables, async () => {
    const session = await readStudySession(userId, id)
    if (session?.status !== 'active' || session.mode === 'overview' || session.position !== position) return session
    const item = session.items[position]
    if (!item) return session

    const date = new Date()
    const now = date.toISOString()
    const existing = await db.wordProgress.get(wordKey(session, item)) ?? viewedRecord(session, item, now)
    if (!hasStudiedWord(item)) {
      item.studiedAt = now
      const progress: WordProgress = {
        ...existing,
        firstLearnedAt: existing.firstLearnedAt ?? now,
        firstLearnedDay: firstStudyDay(existing) ?? localStudyDay(date),
        firstLearnedFromPersonal: existing.firstLearnedAt ? existing.firstLearnedFromPersonal : item.personal,
        lastLearnedAt: now,
        learningCount: existing.learningCount + 1,
        state: existing.state === 'practice-completed' ? existing.state : 'learned',
      }
      await db.wordProgress.put(progress)
      if (!existing.firstLearnedAt) {
        item.firstLearned = true
        await ensureReviewCards(progress, date.getTime())
      }
    }
    const next = nextStudyPosition(session)
    if (next === undefined && session.items.every(hasStudiedWord)) {
      session.status = 'completed'
      session.completedAt = now
    } else if (next !== undefined) {
      session.position = next
      await markViewed(session, now)
    }
    await db.studySessions.put(session)
    if (session.status === 'completed') await rewardCompletedStudy(session)
    else if (item.firstLearned && !session.isDemo) await settleDailyRewards(userId, date.getTime())
    return session
  })
}

export function finishStudySession(userId: string, id: string) {
  return db.transaction('rw', rewardWriteTables, async () => {
    const session = await readStudySession(userId, id)
    if (session?.status !== 'active' || !session.items.length) return session
    const canFinish = session.mode === 'overview'
      ? overviewViewedCount(session) === session.items.length
      : session.items.every(hasStudiedWord)
    if (!canFinish) return session

    session.status = 'completed'
    session.completedAt = new Date().toISOString()
    await db.studySessions.put(session)
    await rewardCompletedStudy(session)
    return session
  })
}
