import type { AssessmentSession } from '../../types/assessment'
import { unitTestPerformanceTiers } from './config'

export function isFormalUnitTest(session: AssessmentSession) {
  return !!session.unitId && (session.scopeType ?? 'unit') === 'unit' && !!session.completedAt
    && !session.isDemo && !session.retryOf && session.questions.length > 0
    && session.answers.length === session.questions.length
    && session.answers.every((answer) => !answer.skipReason && typeof answer.correct === 'boolean')
}

export function unitTestPerformance(session: AssessmentSession) {
  if (!isFormalUnitTest(session)) return undefined
  const total = session.answers.length
  const correct = session.answers.filter((answer) => answer.correct).length
  const tier = unitTestPerformanceTiers.find(({ threshold }) => correct * 100 >= total * threshold)
  return tier ? { correct, total, ...tier } : undefined
}
