import {
  PERSONAL_SCOPE, PERSONAL_TITLE, sourceLabels, type PersonalEntry, type PersonalMaterial,
  type PersonalSource, type PersonalWordDetails,
} from '../../types/personal-vocabulary'
import type { Textbook, Unit } from '../../types/textbook'
import { normalizeSpelling } from './spelling'

export type BookVocabulary = { textbook: Textbook; units: Unit[] }

export const normalizePersonalWord = normalizeSpelling
export const validPersonalWord = (word: string) => word.length <= 120
  && /^[a-z]+(?:[ '-][a-z]+)*$/i.test(normalizePersonalWord(word))

export const personalReference = (normalized: string) => ({
  textbookId: PERSONAL_SCOPE, unitId: PERSONAL_SCOPE, wordId: `personal:${normalized}`,
})

export function findTextbookWord(books: BookVocabulary[], normalized: string, preferredId?: string) {
  const ordered = [...books].sort((a, b) => Number(b.textbook.id === preferredId) - Number(a.textbook.id === preferredId))
  for (const { textbook, units } of ordered) {
    for (const unit of units) {
      const word = unit.words.find((item) => normalizePersonalWord(item.word) === normalized)
      if (word) return { textbookId: textbook.id, unitId: unit.id, wordId: word.id }
    }
  }
}

export function resolvePersonalEntry(entry: PersonalEntry, books: BookVocabulary[]): PersonalMaterial {
  const ref = entry.reference
  const book = books.find((candidate) => candidate.textbook.id === ref.textbookId)
  const unit = book?.units.find((candidate) => candidate.id === ref.unitId)
  const original = unit?.words.find((candidate) => candidate.id === ref.wordId)
  const details = entry.details
  return {
    entry, unit, textbookTitle: book?.textbook.title,
    word: {
      ...original, id: ref.wordId, word: original?.word ?? entry.word, sortOrder: original?.sortOrder ?? 0,
      meanings: [...(original?.meanings ?? []), ...details.meanings.filter((added) =>
        !original?.meanings.some((meaning) => meaning.zh === added.zh && meaning.partOfSpeech === added.partOfSpeech))],
      phonetics: { ...original?.phonetics, ...details.phonetics },
      audios: { ...original?.audios, ...details.audios },
      phrases: [...(original?.phrases ?? []), ...(details.phrases ?? [])],
      examples: [...(original?.examples ?? []), ...(details.examples ?? [])],
      source: original?.source ?? { type: 'personal-manual', reviewStatus: 'unverified' },
    },
  }
}

export function personalPracticeUnits(materials: PersonalMaterial[], textbookUnits: Unit[] = []) {
  const units = new Map(textbookUnits.map((unit) => [unit.id, { ...unit, words: [...unit.words] }]))
  for (const { entry, word, unit } of materials) {
    if (entry.archivedAt || (entry.reference.textbookId !== PERSONAL_SCOPE && !unit)) continue
    const id = entry.reference.unitId
    let target = units.get(id)
    if (!target) {
      target = { id, title: unit?.title ?? PERSONAL_TITLE, sortOrder: 0, wordFile: '', description: '', words: [] }
      units.set(id, target)
    }
    const index = target.words.findIndex((candidate) => candidate.id === word.id)
    if (index === -1) target.words.push(word)
    else target.words[index] = word
  }
  return [...units.values()]
}

type Row = Record<string, unknown>
const row = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string'
const text = (value: unknown): value is string => string(value) && !!value.trim()
const date = (value: unknown) => text(value) && Number.isFinite(Date.parse(value))
const optionalString = (value: unknown) => value === undefined || string(value)
const id = (value: unknown) => text(value) && /^[a-z0-9][a-z0-9_.-]*$/i.test(value)
const safeAudio = (value: unknown) => string(value)
  && (/^https?:\/\/[^\s]+$/i.test(value) || /^(?:\.\/|\/)?[\w-][\w/.-]*\.[a-z0-9]+$/i.test(value))
const accents = (value: unknown, check: (item: unknown) => boolean) => value === undefined
  || (row(value) && Object.entries(value).every(([key, item]) => (key === 'uk' || key === 'us') && (item === undefined || check(item))))
const rows = (value: unknown, check: (item: Row) => boolean) =>
  Array.isArray(value) && value.every((item: unknown) => row(item) && check(item))

export function validPersonalDetails(value: unknown): value is PersonalWordDetails {
  return row(value) && rows(value.meanings, (item) => text(item.zh) && optionalString(item.partOfSpeech))
    && accents(value.phonetics, text) && accents(value.audios, safeAudio)
    && (value.phrases === undefined || rows(value.phrases, (item) => text(item.en) && string(item.zh)))
    && (value.examples === undefined || rows(value.examples, (item) => text(item.en) && string(item.zh)))
}

export function validPersonalEntry(value: unknown): value is PersonalEntry {
  if (!row(value) || !text(value.userId) || !text(value.word) || !validPersonalWord(value.word)
    || (value.manuallyAdded !== undefined && typeof value.manuallyAdded !== 'boolean')
    || value.normalized !== normalizePersonalWord(value.word) || !row(value.reference)
    || !validPersonalDetails(value.details) || !date(value.addedAt)
    || (value.archivedAt !== undefined && !date(value.archivedAt))
    || !rows(value.sources, (item) => string(item.type) && Object.hasOwn(sourceLabels, item.type)
      && string(item.title) && string(item.sentence) && string(item.note))) return false
  const ref = value.reference
  return ref.textbookId === PERSONAL_SCOPE
    ? ref.unitId === PERSONAL_SCOPE && ref.wordId === personalReference(normalizePersonalWord(value.word)).wordId
    : id(ref.textbookId) && id(ref.unitId) && id(ref.wordId) && ref.unitId !== PERSONAL_SCOPE
}

export const personalFileFormat = 'junior-english-personal-vocabulary'
export type PersonalExportEntry = Omit<PersonalEntry, 'userId'>
export interface PersonalImportPreview {
  entries: PersonalExportEntry[]
  total: number
  issues: string[]
}

export function readPersonalFile(raw: string, books: BookVocabulary[]): PersonalImportPreview {
  const file: unknown = JSON.parse(raw)
  if (!row(file) || file.format !== personalFileFormat || file.schemaVersion !== 1 || !date(file.exportedAt)
    || !text(file.sourceStudentId) || !Array.isArray(file.entries)) throw new Error('生词本文件格式或版本不受支持。')
  const entries: PersonalExportEntry[] = []
  const issues: string[] = []
  const seen = new Set<string>()
  file.entries.forEach((item: unknown, index) => {
    const label = `第 ${index + 1} 条`
    const owned = row(item) ? { ...item, userId: file.sourceStudentId } : undefined
    if (!validPersonalEntry(owned)) {
      issues.push(`${label}的拼写、词条 ID、来源、时间或资料格式无效。`)
      return
    }
    const { word, normalized, reference, details, sources, addedAt, archivedAt } = owned
    const candidate: PersonalExportEntry = {
      word, normalized, addedAt, archivedAt,
      reference: { textbookId: reference.textbookId, unitId: reference.unitId, wordId: reference.wordId },
      details: {
        meanings: details.meanings.map(({ zh, partOfSpeech }) => ({ zh, partOfSpeech })),
        phonetics: details.phonetics && { uk: details.phonetics.uk, us: details.phonetics.us },
        audios: details.audios && { uk: details.audios.uk, us: details.audios.us },
        phrases: details.phrases?.map(({ en, zh }) => ({ en, zh })),
        examples: details.examples?.map(({ en, zh }) => ({ en, zh })),
      },
      sources: sources.map(({ type, title, sentence, note }) => ({ type, title, sentence, note })),
    }
    if (seen.has(normalized)) {
      issues.push(`${label}与文件中的其他词条重复（${word}）。`)
      return
    }
    if (reference.textbookId !== PERSONAL_SCOPE) {
      const linked = resolvePersonalEntry({ ...candidate, userId: '' }, books)
      const original = linked.unit?.words.find((entry) => entry.id === reference.wordId)
      if (!original || normalizePersonalWord(original.word) !== normalized) {
        issues.push(`${label}的教材引用与已安装的词库不匹配（${word}）。`)
        return
      }
    }
    const textbookWord = row(item) ? item.textbookWord : undefined
    if (textbookWord !== undefined && (!row(textbookWord) || textbookWord.id !== reference.wordId
      || !text(textbookWord.word) || normalizePersonalWord(textbookWord.word) !== normalized)) {
      issues.push(`${label}的教材资料与词条引用不一致（${word}）。`)
      return
    }
    seen.add(normalized)
    entries.push(candidate)
  })
  return { entries, issues, total: file.entries.length }
}

export function mergePersonalSources(existing: PersonalSource[], incoming: PersonalSource[]) {
  const sources = new Map(existing.map((item) => [JSON.stringify([item.type, item.title, item.sentence, item.note]), item]))
  for (const item of incoming) sources.set(JSON.stringify([item.type, item.title, item.sentence, item.note]), item)
  return [...sources.values()]
}
