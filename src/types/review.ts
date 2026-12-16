import type { Card } from 'ts-fsrs'
import type { RecallMode } from './learning'
import type { Word } from './textbook'

export type ReviewDimension = RecallMode
export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy'

export interface ReviewMemory extends Omit<Card, 'due' | 'last_review'> {
  due: number
  last_review?: number
}

export interface ReviewCard {
  id: string
  userId: string
  textbookId: string
  unitId: string
  wordId: string
  dimension: ReviewDimension
  memory: ReviewMemory
  dueAt: number
  schedulerVersion: string
  updatedAt: number
}

export interface ReviewMaterial extends Pick<Word, 'audios' | 'phonetics'> {
  word: string
  meanings: { zh: string; partOfSpeech?: string }[]
}

export interface ReviewItem extends ReviewMaterial {
  textbookId?: string
  cardId: string
  wordId: string
  unitId: string
  dimension: ReviewDimension
}

export interface ReviewSession {
  id: string
  userId: string
  textbookId: string
  isDemo: boolean
  status: 'active' | 'completed'
  spellingPlan?: boolean
  interruptedAt?: number
  createdAt: number
  completedAt?: number
  position: number
  revealedPosition?: number
  items: ReviewItem[]
}

export interface ReviewLog {
  id: string
  sessionId: string
  position: number
  cardId: string
  userId: string
  textbookId: string
  unitId: string
  wordId: string
  dimension: ReviewDimension
  grade: ReviewGrade
  source: 'self-recall' | 'objective-spelling'
  reviewedAt: number
  submitted?: string
  correct?: boolean
  schedulerVersion: string
  before: ReviewMemory
  after: ReviewMemory
}

export type ReviewResponse =
  | { dimension: 'meaning'; grade: ReviewGrade }
  | { dimension: 'spelling'; spelling: string; forgot?: boolean }
