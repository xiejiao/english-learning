import type { Unit, Word } from './textbook'

export const PERSONAL_SCOPE = 'personal-vocabulary'
export const PERSONAL_TITLE = '我的生词本'

export const sourceLabels = { reading: '英语阅读', teacher: '老师补充', other: '其他' } as const
export type PersonalSourceType = keyof typeof sourceLabels

export interface PersonalSource {
  type: PersonalSourceType
  title: string
  sentence: string
  note: string
}

export interface PersonalWordReference {
  textbookId: string
  unitId: string
  wordId: string
}

export type PersonalWordDetails = Pick<Word, 'meanings' | 'phonetics' | 'audios' | 'phrases' | 'examples'>

export interface PersonalEntry {
  manuallyAdded?: boolean
  userId: string
  normalized: string
  word: string
  reference: PersonalWordReference
  details: PersonalWordDetails
  sources: PersonalSource[]
  addedAt: string
  archivedAt?: string
}

export interface PersonalMaterial {
  entry: PersonalEntry
  word: Word
  textbookTitle?: string
  unit?: Unit
}

export type PersonalImportStrategy = 'new' | 'merge'
