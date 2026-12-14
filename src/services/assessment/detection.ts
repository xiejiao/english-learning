import { listAssessments } from '../../storage/repositories/assessments'
import type { AssessmentSession } from '../../types/assessment'
import type { Unit } from '../../types/textbook'
import { practiceWordKey } from './questions'

export const detectionKinds = ['en-zh', 'spelling', 'zh-en'] as const
type DetectionKind = typeof detectionKinds[number]

interface DetectionAnswer {
  correct: boolean
  answeredAt: string
}

type WordDetection = Partial<Record<DetectionKind, DetectionAnswer>>

function collectDetections(sessions: AssessmentSession[], units: Unit[]) {
  const keys = new Set(units.flatMap((unit) => unit.words.map((word) => practiceWordKey(unit.id, word.id))))
  const latest = new Map<string, WordDetection>()

  for (const session of sessions) {
    session.answers.forEach((answer, index) => {
      const question = session.questions[index]
      if (!question || answer.skipReason || question.kind === 'listening') return

      const unitId = question.unitId ?? session.unitId
      if (!unitId) return
      const key = practiceWordKey(unitId, question.wordId)
      if (!keys.has(key)) return

      const results = latest.get(key) ?? {}
      const previous = results[question.kind]
      if (!previous || answer.answeredAt > previous.answeredAt) {
        results[question.kind] = { correct: answer.correct, answeredAt: answer.answeredAt }
        latest.set(key, results)
      }
    })
  }

  return units.map((unit) => ({
    id: unit.id,
    title: unit.title,
    words: unit.words.map((word) => ({
      id: word.id,
      word: word.word,
      partsOfSpeech: [...new Set(word.meanings.map(({ partOfSpeech }) => partOfSpeech?.trim()).filter(Boolean))].join(' / '),
      results: latest.get(practiceWordKey(unit.id, word.id)) ?? {},
    })),
  }))
}

export type DetectionUnit = ReturnType<typeof collectDetections>[number]

export async function listDetections(userId: string, units: Unit[]) {
  return collectDetections(await listAssessments(userId), units)
}
