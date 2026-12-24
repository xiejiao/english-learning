import type { AssessmentSession } from '../../types/assessment'
import { unitAssessmentMinimum, unitTestPerformanceTiers, unitTestTaskCount, unitTestTaskPassPercent } from './config'

export function isFormalUnitTest(session: AssessmentSession) {
  return !!session.unitId && (session.scopeType ?? 'unit') === 'unit' && !!session.completedAt
    && !session.isDemo && !session.retryOf && session.questions.length > 0
    && session.answers.length === session.questions.length
    && session.answers.every((answer) => !answer.skipReason && typeof answer.correct === 'boolean')
}

export function isCompletedUnitPractice(session: AssessmentSession) {
  return !session.unitTestTask && isFormalUnitTest(session)
    && new Set(session.questions.map(({ wordId }) => wordId)).size >= unitAssessmentMinimum
}

export function unitTestTaskPassed(session: AssessmentSession) {
  const total = session.questions.length
  return !!session.unitTestTask && isFormalUnitTest(session)
    && total >= unitAssessmentMinimum && total <= unitTestTaskCount && total === session.generation?.requested
    && session.questions.every((question) => question.unitId === session.unitId && question.kind === 'spelling')
    && new Set(session.questions.map(({ wordId }) => wordId)).size === total
    && session.answers.filter(({ correct }) => correct).length * 100 >= total * unitTestTaskPassPercent
}

export function unitTestPerformance(session: AssessmentSession) {
  if (!isFormalUnitTest(session)) return undefined
  const total = session.answers.length
  const correct = session.answers.filter((answer) => answer.correct).length
  const tier = unitTestPerformanceTiers.find(({ threshold }) => correct * 100 >= total * threshold)
  return tier ? { correct, total, ...tier } : undefined
}
