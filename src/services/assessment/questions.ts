import type { AssessmentQuestion, GenerationIssue, PracticeWord, QuestionKind } from '../../types/assessment'
import type { Unit } from '../../types/textbook'
import { withPartOfSpeech } from '../textbook/part-of-speech'
import { normalizeSpelling } from '../textbook/spelling'

export const questionLabels: Record<QuestionKind, string> = {
  'en-zh': '英译中',
  'zh-en': '旧版中译英（选词）',
  listening: '听音辨词',
  spelling: '中译英（拼写）',
}

export const questionKinds: QuestionKind[] = ['en-zh', 'zh-en', 'listening', 'spelling']

export function asWrittenTranslation(question: AssessmentQuestion): AssessmentQuestion {
  return question.kind === 'spelling' ? question : {
    ...question, kind: 'spelling', prompt: question.meaning, correctAnswer: question.word, options: [],
    audio: undefined, optionPartsOfSpeech: undefined,
  }
}

export function assessmentAnswerLabel(question: AssessmentQuestion, value: string) {
  if (question.kind !== 'en-zh' && question.kind !== 'listening') return value
  const labels = question.optionPartsOfSpeech
  const partOfSpeech = (value === question.correctAnswer ? question.partOfSpeech : undefined)
    ?? (labels && Object.hasOwn(labels, value) ? labels[value] : undefined)
  return withPartOfSpeech(value, partOfSpeech)
}

export function withLegacyPartsOfSpeech(question: AssessmentQuestion, units: Unit[], unitId?: string): AssessmentQuestion {
  const unit = units.find(({ id }) => id === (question.unitId ?? unitId))
  const word = unit?.words.find(({ id, word }) => id === question.wordId && word.trim() === question.word)
  const partOfSpeech = word?.meanings.find(({ zh }) => zh.trim() === question.meaning)?.partOfSpeech
  if (question.kind !== 'en-zh' && question.kind !== 'listening') return { ...question, partOfSpeech }

  const labels = new Map<string, Set<string>>()
  for (const { words } of units) {
    for (const candidate of words) {
      const definition = candidate.meanings.find(({ zh }) => zh.trim())
      if (!definition) continue
      const value = question.kind === 'en-zh' ? definition.zh.trim() : candidate.word.trim()
      if (!question.options.includes(value)) continue
      const parts = labels.get(value) ?? new Set<string>()
      parts.add(definition.partOfSpeech?.trim() ?? '')
      labels.set(value, parts)
    }
  }
  const optionPartsOfSpeech = Object.fromEntries([...labels].flatMap(([value, parts]) => {
    const [part] = parts
    return parts.size === 1 && part ? [[value, part] as const] : []
  }))
  return { ...question, partOfSpeech, optionPartsOfSpeech }
}

function shuffle<T>(entries: T[]) {
  const result = [...entries]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    const entry = result[index]
    result[index] = result[other]
    result[other] = entry
  }
  return result
}

export function practiceWordKey(unitId: string, wordId: string) {
  return JSON.stringify([unitId, wordId])
}

export function countPracticeWords(words: PracticeWord[]) {
  return new Set(words.flatMap(({ unitId, word }) =>
    word.id && word.word?.trim() && word.meanings.some(({ zh }) => zh.trim()) ? [practiceWordKey(unitId, word.id)] : [])).size
}

export function generateQuestions(targets: PracticeWord[], requested: number) {
  const issues: Partial<Record<GenerationIssue, number>> = {}
  const questions: AssessmentQuestion[] = []
  const used = new Set<string>()
  for (const { unitId, word } of shuffle(targets)) {
    if (questions.length >= requested) break
    const text = word.word?.trim()
    const definition = word.meanings?.find(({ zh }) => zh.trim())
    if (!word.id || !text || !definition) {
      issues['missing-data'] = (issues['missing-data'] ?? 0) + 1
      continue
    }
    const key = practiceWordKey(unitId, word.id)
    if (used.has(key)) continue
    used.add(key)
    const meaning = definition.zh.trim()
    questions.push({
      wordId: word.id, unitId, word: text, meaning, partOfSpeech: definition.partOfSpeech,
      kind: 'spelling', prompt: meaning, correctAnswer: text, options: [],
    })
  }
  return { questions, generation: { requested, issues } }
}

export function gradeAnswer(question: AssessmentQuestion, value: string): boolean {
  if (question.kind === 'spelling') return normalizeSpelling(value) === normalizeSpelling(question.correctAnswer)
  return value === question.correctAnswer
}
