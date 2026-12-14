export type Accent = 'uk' | 'us'

export interface Textbook {
  id: string
  publisher: string
  title: string
  grade: string
  term: string
  edition: string
  isDemo: boolean
}

export type TextbookOption = Pick<Textbook, 'id' | 'grade' | 'title'>

export interface TextbookDirectory {
  schemaVersion: number
  defaultTextbookId: string
  textbooks: TextbookOption[]
}

export interface UnitIndex {
  id: string
  title: string
  description: string
  wordFile: string
  sortOrder: number
}

export interface Word {
  id: string
  word: string
  sortOrder: number
  kind?: 'expression'
  phonetics?: Partial<Record<Accent, string>>
  audios?: Partial<Record<Accent, string>>
  meanings: { partOfSpeech?: string; zh: string }[]
  phrases?: { en: string; zh: string }[]
  examples?: { en: string; zh: string }[]
  source: { type: string; reviewStatus: string; photo?: string }
}

export interface TextbookFile {
  schemaVersion: number
  textbook: Textbook
  units: UnitIndex[]
}

export interface UnitFile {
  schemaVersion: number
  unitId: string
  words: Word[]
}

export interface Unit extends UnitIndex {
  words: Word[]
}

export interface TextbookOverride {
  textbookId: string
  edition: string
  revision: number
  units: UnitFile[]
}
