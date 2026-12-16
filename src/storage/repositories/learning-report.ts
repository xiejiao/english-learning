import { db } from '../db'

export function readLearningReport(userId: string) {
  const tables = [db.wordProgress, db.studySessions, db.assessments, db.reviewCards, db.reviewLogs,
    db.reviewSessions, db.personalVocabulary, db.rewardEntries, db.dailyQuests]
  return db.transaction('r', tables, async () => {
    const [progress, studies, assessments, cards, logs, personal, rewards, quests] = await Promise.all([
      db.wordProgress.where('userId').equals(userId).toArray(),
      db.studySessions.where('userId').equals(userId).toArray(),
      db.assessments.where('userId').equals(userId).toArray(),
      db.reviewCards.where('userId').equals(userId).toArray(),
      db.reviewLogs.where('userId').equals(userId).toArray(),
      db.personalVocabulary.where('userId').equals(userId).toArray(),
      db.rewardEntries.where('userId').equals(userId).toArray(),
      db.dailyQuests.where('userId').equals(userId).toArray(),
    ])
    const sessions = await db.reviewSessions.bulkGet([...new Set(logs.map(({ sessionId }) => sessionId))])
    const realSessions = new Set(sessions.flatMap((session) => session && session.userId === userId && !session.isDemo ? [session.id] : []))
    return { progress, studies, assessments, cards, logs: logs.filter(({ sessionId }) => realSessions.has(sessionId)), personal, rewards,
      questBooks: new Map(quests.map(({ id, textbookId }) => [id, textbookId])), quests }
  })
}

export type LearningReportHistory = Awaited<ReturnType<typeof readLearningReport>>
