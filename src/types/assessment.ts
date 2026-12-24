import type { Accent, Word } from './textbook'

export type QuestionKind = 'en-zh' | 'zh-en' | 'listening' | 'spelling'
export type PracticeScope = { type: 'today' | 'mistakes' | 'personal' } | { type: 'unit'; unitId: string }
export type SkipReason = 'student-skipped' | 'audio-unavailable'
export type GenerationIssue = 'missing-data' | 'ambiguous' | 'insufficient-options'

export interface GenerationSummary {
  requested: number
  issues: Partial<Record<GenerationIssue, number>>
}

export interface AssessmentQuestion {
  id?: string
  wordId: string
  unitId?: string
  word: string
  meaning: string
  partOfSpeech?: string
  optionPartsOfSpeech?: Record<string, string>
  kind: QuestionKind
  prompt: string
  correctAnswer: string
  options: string[]
  audio?: { accent: Accent; sources?: Word['audios'] }
}

export interface AssessmentAnswer {
  id?: string
  questionId?: string
  value: string
  correct: boolean
  answeredAt: string
  skipReason?: SkipReason
}

export interface AssessmentSession {
  schemaVersion?: 2
  id: string
  userId: string
  textbookId?: string
  unitId?: string
  unitTitle?: string
  scopeType?: PracticeScope['type']
  unitTestTask?: true
  textbookTitle: string
  isDemo: boolean
  retryOf?: string
  createdAt: string
  updatedAt?: string
  completedAt?: string
  generation?: GenerationSummary
  questions: AssessmentQuestion[]
  answers: AssessmentAnswer[]
}

export interface PracticeWord {
  unitId: string
  word: Word
}

export interface Mistake {
  unitId: string
  wordId: string
  word: string
  meaning: string
  partOfSpeech?: string
  count: number
  lastWrongAt: string
  byKind: Partial<Record<QuestionKind, number>>
}
