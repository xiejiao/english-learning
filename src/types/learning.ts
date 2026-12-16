import type { Word } from './textbook'

export type SelfRating = 'remembered' | 'forgotten'
export type RecallMode = 'meaning' | 'spelling'
export type RecallRatings = Partial<Record<RecallMode, SelfRating>>
export type StudyMode = 'new' | 'overview' | 'personal'
export type WordLearningState = 'viewed' | 'learned' | 'pending-practice' | 'practice-completed'

export interface StudyWord {
  firstLearned?: boolean
  studiedAt?: string
  textbookId?: string
  personal?: boolean
  unitId: string
  unitTitle: string
  word: Word
  ratings?: RecallRatings
  // Older sessions stored one rating without a recall mode.
  rating?: SelfRating
}

export interface WordProgress {
  userId: string
  textbookId: string
  unitId: string
  wordId: string
  firstViewedAt: string
  firstLearnedAt?: string
  firstLearnedDay?: string
  firstLearnedFromPersonal?: boolean
  lastLearnedAt?: string
  learningCount: number
  state: WordLearningState
  lastRatings?: RecallRatings
  // Older progress stored one rating without a recall mode.
  lastRating?: SelfRating
}

export interface StudySession {
  id: string
  userId: string
  textbookId: string
  isDemo: boolean
  unitId?: string
  dailyAssignment?: { day: string; unitId: string; planKey: string }
  mode?: StudyMode
  createdAt: string
  completedAt?: string
  status: 'active' | 'completed'
  position: number
  furthestPosition?: number
  items: StudyWord[]
}

export interface StudySnapshot {
  suggestedStudyMinutes?: number
  progress: WordProgress[]
  dailyGoal: number
  personalProgress: WordProgress[]
  personalActive?: StudySession
  active?: StudySession
  activeAssignments: StudySession[]
  activeOverviews: StudySession[]
  latestCompleted?: StudySession
}
