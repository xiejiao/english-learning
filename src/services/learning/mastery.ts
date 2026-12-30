import { State } from 'ts-fsrs'
import { masteryDays } from '../rewards/config'
import { rewardDay, rewardWordKey } from '../rewards/rules'
import type { AssessmentSession, QuestionKind } from '../../types/assessment'
import type { ReviewCard, ReviewDimension, ReviewLog } from '../../types/review'
import { firstStudyDay, studyWordKey } from './new-words'
import type { WordProgress } from '../../types/learning'

export function objectiveDimension(kind: QuestionKind): ReviewDimension | undefined {
  if (kind === 'en-zh') return 'meaning'
  if (kind === 'spelling') return 'spelling'
}

export function countCrossDaySpelling(logs: ReviewLog[], words: WordProgress[], reviewSessionIds: ReadonlySet<string>) {
  const firstDays = new Map(words.map((word) => [JSON.stringify(rewardWordKey(word)), firstStudyDay(word)]))
  const recalled = new Set<string>()
  for (const log of logs) {
    if (log.dimension !== 'spelling' || log.source !== 'objective-spelling'
      || log.correct !== true || !reviewSessionIds.has(log.sessionId)) continue
    const key = JSON.stringify(rewardWordKey(log))
    const firstDay = firstDays.get(key)
    if (firstDay && rewardDay(new Date(log.reviewedAt)) > firstDay) recalled.add(key)
  }
  return recalled.size
}

function masteryEvidence(assessments: AssessmentSession[], logs: ReviewLog[]) {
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
  return evidence
}

export function masteredWords(assessments: AssessmentSession[], logs: ReviewLog[], cards: ReviewCard[], words: WordProgress[]) {
  const evidence = masteryEvidence(assessments, logs)
  const spelling = spellingMastery(assessments, logs, words, evidence)
  const mastered = { meaning: new Set<string>(), spelling: new Set<string>() }
  for (const card of cards) {
    if (card.dimension === 'spelling') {
      if (spelling(card).status === 'stable') mastered.spelling.add(studyWordKey(card.unitId, card.wordId))
      continue
    }
    if (card.memory.state !== State.Review) continue
    const days = evidence.get(JSON.stringify([card.unitId, card.wordId, card.dimension]))
    const outcomes = [...(days?.values() ?? [])].sort((a, b) => b.at - a.at)
    if (outcomes[0]?.correct && outcomes.filter(({ correct }) => correct).length >= masteryDays) {
      mastered[card.dimension].add(studyWordKey(card.unitId, card.wordId))
    }
  }
  return { ...mastered, both: new Set([...mastered.meaning].filter((key) => mastered.spelling.has(key))) }
}

export function spellingMastery(assessments: AssessmentSession[], logs: ReviewLog[], words: WordProgress[],
  evidence = masteryEvidence(assessments, logs)) {
  const firstDays = new Map(words.map((word) => [studyWordKey(word.unitId, word.wordId), firstStudyDay(word)]))
  return (card: ReviewCard) => {
    const first = firstDays.get(studyWordKey(card.unitId, card.wordId))
    const outcomes = [...(evidence.get(JSON.stringify([card.unitId, card.wordId, 'spelling'])) ?? [])]
      .filter(([day]) => !first || day > first).sort(([a], [b]) => b.localeCompare(a))
    const successes = outcomes.slice(0, masteryDays).findIndex(([, outcome]) => !outcome.correct)
    const count = successes === -1 ? Math.min(outcomes.length, masteryDays) : successes
    const status = card.memory.reps === 0 ? 'waiting' : count === masteryDays && card.memory.state === State.Review ? 'stable'
      : count > 0 ? 'close' : 'practice'
    return { status, count, outcomes: outcomes.slice(0, 4).map(([day, outcome]) => ({ day, ...outcome })) } as const
  }
}
