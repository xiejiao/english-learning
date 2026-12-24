import { liveQuery } from 'dexie'
import { asWrittenTranslation } from '../../services/assessment/questions'
import { rewardId } from '../../services/rewards/rules'
import { unitTestTaskPassed } from '../../services/rewards/unit-test'
import type { AssessmentAnswer, AssessmentQuestion, AssessmentSession } from '../../types/assessment'
import { db } from '../db'
import { settleAssessmentTask } from './rewards'

export function addAssessment(session: AssessmentSession) {
  return db.assessments.add(session)
}

export function openUnitTestTask(session: AssessmentSession, unitId: string) {
  return db.transaction('rw', db.assessments, async () => {
    const rounds = (await listAssessments(session.userId, unitId)).filter((round) =>
      round.unitTestTask && round.textbookId === session.textbookId)
    const completed = rounds.find(unitTestTaskPassed)
    if (completed) return completed
    const active = rounds.find((round) => !round.completedAt)
    if (active) return active
    await addAssessment(session)
    return session
  })
}

export function watchAssessmentTasks(userId: string, textbookId: string, day: string) {
  return liveQuery(async () => {
    const [receipt, completed] = await Promise.all([
      db.rewardEntries.get(rewardId(userId, 'unit-practice-day', [day])),
      db.assessments.where('userId').equals(userId)
        .filter((session) => session.textbookId === textbookId && unitTestTaskPassed(session)).toArray(),
    ])
    return { practiced: !!receipt, passedUnits: new Set(completed.flatMap(({ unitId }) => unitId ? [unitId] : [])) }
  })
}

export async function readAssessment(userId: string, id: string) {
  const session = await db.assessments.get(id)
  return session?.userId === userId ? session : undefined
}

export async function listAssessments(userId: string, unitId?: string) {
  const sessions = unitId
    ? await db.assessments.where('[userId+unitId]').equals([userId, unitId]).toArray()
    : await db.assessments.where('userId').equals(userId).toArray()
  return sessions.sort((first, second) => second.createdAt.localeCompare(first.createdAt))
}

export function recordAnswer(
  userId: string,
  id: string,
  index: number,
  answerQuestion: (question: AssessmentQuestion) => AssessmentAnswer,
) {
  return db.transaction('rw', db.assessments, db.rewardEntries, async () => {
    const session = await readAssessment(userId, id)
    if (!session) return undefined
    const original = session.questions[index]
    if (!original || session.completedAt || session.answers.length !== index) return session

    const question = asWrittenTranslation(original)
    const details = answerQuestion(question)
    const questionId = question.id ?? `${session.id}:${index + 1}`
    const answer = { ...details, id: questionId, questionId }
    session.questions[index] = { ...question, id: questionId }
    session.answers.push(answer)
    session.updatedAt = answer.answeredAt
    if (session.answers.length === session.questions.length) session.completedAt = answer.answeredAt
    await db.assessments.put(session)
    if (session.completedAt) await settleAssessmentTask(session)
    return session
  })
}
