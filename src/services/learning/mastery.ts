import { State } from 'ts-fsrs'
import { masteryDays } from '../rewards/config'
import { rewardDay } from '../rewards/rules'
import type { AssessmentSession, QuestionKind } from '../../types/assessment'
import type { ReviewCard, ReviewDimension, ReviewLog } from '../../types/review'
import { studyWordKey } from './new-words'

export function objectiveDimension(kind: QuestionKind): ReviewDimension | undefined {
  if (kind === 'en-zh') return 'meaning'
  if (kind === 'spelling') return 'spelling'
}

export function masteredWords(assessments: AssessmentSession[], logs: ReviewLog[], cards: ReviewCard[]) {
  const evidence = new Map<string, Map<string, { at: number; correct: boolean }>>()
  function record(unitId: string, wordId: string, dimension: ReviewDimension, at: number, correct: boolean) {
    const id = JSON.stringify([unitId, wordId, dimension])
    const day = rewardDay(new Date(at))
    const days = evidence.get(id) ?? new Map()
    const first = days.get(day)
    if (!first || at < first.at) days.set(day, { at, correct })
    evidence.set(id, days)
  }
  for (const session of assessments) {
    if (session.isDemo || session.retryOf) continue
    session.answers.forEach((answer, index) => {
      const question = session.questions[index]
      const unitId = question?.unitId ?? session.unitId
      if (!unitId || !question || answer.skipReason) return
      const dimension = objectiveDimension(question.kind)
      if (dimension) record(unitId, question.wordId, dimension, Date.parse(answer.answeredAt), answer.correct)
    })
  }
  for (const log of logs) {
    if (log.source === 'objective-spelling' && log.correct !== undefined) {
      record(log.unitId, log.wordId, 'spelling', log.reviewedAt, log.correct)
    }
  }
  const mastered = { meaning: new Set<string>(), spelling: new Set<string>() }
  for (const card of cards) {
    if (card.memory.state !== State.Review) continue
    const days = evidence.get(JSON.stringify([card.unitId, card.wordId, card.dimension]))
    const outcomes = [...(days?.values() ?? [])].sort((a, b) => b.at - a.at)
    if (outcomes[0]?.correct && outcomes.filter(({ correct }) => correct).length >= masteryDays) {
      mastered[card.dimension].add(studyWordKey(card.unitId, card.wordId))
    }
  }
  return { ...mastered, both: new Set([...mastered.meaning].filter((key) => mastered.spelling.has(key))) }
}
