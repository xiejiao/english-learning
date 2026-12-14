import type { PersonalEntry } from '../../types/personal-vocabulary'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import type { TextbookFile, TextbookOverride, UnitFile, Word } from '../../types/textbook'
import { normalizePersonalWord, validPersonalDetails, type BookVocabulary } from './personal-vocabulary'

type Row = Record<string, unknown>
const row = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const id = (value: unknown): value is string => text(value) && /^[a-z0-9][a-z0-9_.-]*$/i.test(value)
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const spelling = (value: unknown): value is string => text(value) && /^[\p{Script=Latin}\d\s’'.,:;!?/()&…–—-]+$/u.test(value) && /[a-z]/i.test(value)
const unique = (values: string[]) => new Set(values).size === values.length
const wordIdentity = (value: string) => normalizePersonalWord(value)
const fileFormat = 'junior-english-textbook'

export interface VocabularyIssue {
  level: 'error' | 'warning'
  location: string
  message: string
}

export interface TextbookImportPreview {
  additions: number
  updates: number
  skipped: number
  issues: VocabularyIssue[]
  changes: UnitFile[]
  addedWords: { unitId: string; wordId: string; word: string }[]
  usesSelectedEdition: boolean
}

function audioReference(value: string) {
  if (/^https?:\/\//i.test(value)) {
    try { return !!new URL(value).hostname } catch { return false }
  }
  return /^(?:\.\/|\/)?[\w-][\w/.-]*\.[a-z0-9]+$/i.test(value) && !value.split('/').includes('..')
}

function validWord(value: unknown): value is Word {
  return row(value) && id(value.id) && spelling(value.word) && integer(value.sortOrder)
    && (value.kind === undefined || value.kind === 'expression')
    && row(value.source) && text(value.source.type) && text(value.source.reviewStatus)
    && (value.source.photo === undefined || typeof value.source.photo === 'string')
    && validPersonalDetails(value)
    && Object.values(value.audios ?? {}).every((audio) => audio === undefined || audioReference(audio))
}

function copyWord(word: Word): Word {
  const { id, word: written, sortOrder, kind, meanings, phonetics, audios, phrases, examples, source } = word
  return { id, word: written, sortOrder, kind, meanings: meanings.map(({ zh, partOfSpeech }) => ({ zh, partOfSpeech })),
    phonetics: phonetics && { uk: phonetics.uk, us: phonetics.us }, audios: audios && { uk: audios.uk, us: audios.us },
    phrases: phrases?.map(({ en, zh }) => ({ en, zh })), examples: examples?.map(({ en, zh }) => ({ en, zh })),
    source: { type: source.type, reviewStatus: source.reviewStatus, photo: source.photo } }
}

function isUnitFile(value: unknown): value is UnitFile {
  return row(value) && value.schemaVersion === 1 && id(value.unitId) && Array.isArray(value.words) && value.words.every(validWord)
}

export function validTextbookOverride(value: unknown): value is TextbookOverride {
  if (!row(value) || !id(value.textbookId) || !text(value.edition) || !integer(value.revision) || value.revision <= 0
    || !Array.isArray(value.units) || !value.units.length) return false
  const units: unknown[] = value.units
  return units.every(isUnitFile) && unique(units.map(({ unitId }) => unitId))
    && unique(units.flatMap(({ words }) => words.map(({ id }) => id)))
    && units.every(({ words }) => unique(words.map(({ word }) => wordIdentity(word))))
}

export function exportTextbook(book: BookVocabulary, unitId?: string) {
  const units = unitId ? book.units.filter((unit) => unit.id === unitId) : book.units
  const catalog: TextbookFile = { schemaVersion: 1, textbook: book.textbook,
    units: units.map(({ words: _, ...unit }) => unit) }
  return { format: fileFormat, schemaVersion: 1, catalog,
    units: units.map((unit): UnitFile => ({ schemaVersion: 1, unitId: unit.id, words: unit.words })) }
}

export function previewTextbookImport(raw: string, book: BookVocabulary, updateExisting: boolean,
  nativePersonalWords: ReadonlySet<string>): TextbookImportPreview {
  const preview: TextbookImportPreview = { additions: 0, updates: 0, skipped: 0, issues: [], changes: [], addedWords: [], usesSelectedEdition: false }
  const error = (location: string, message: string) => preview.issues.push({ level: 'error', location, message })
  const file: unknown = JSON.parse(raw)
  let incoming: unknown[]
  let declaredUnits: unknown[] | undefined
  if (row(file) && file.format === fileFormat && file.schemaVersion === 1 && row(file.catalog)
    && file.catalog.schemaVersion === 1 && row(file.catalog.textbook) && Array.isArray(file.catalog.units) && Array.isArray(file.units)) {
    if (file.catalog.textbook.id !== book.textbook.id || file.catalog.textbook.edition !== book.textbook.edition) {
      error('文件', '教材 ID 或版次与当前选择不一致。')
      return preview
    }
    declaredUnits = file.catalog.units
    incoming = file.units
  } else if (row(file) && file.schemaVersion === 1 && id(file.unitId) && Array.isArray(file.words)) {
    incoming = [file]
    preview.usesSelectedEdition = true
  } else {
    error('文件', '请使用 schemaVersion 为 1 的教材包或原始单元 JSON。')
    return preview
  }
  if (!incoming.length) error('文件', '文件中没有单元。')
  const seenIds = new Set<string>()
  const seenUnits = new Set<string>()
  const savedIds = new Map(book.units.flatMap((unit) => unit.words.flatMap((word) => word?.id ? [[word.id, unit.id] as const] : [])))
  for (const [position, candidate] of incoming.entries()) {
    const location = `第 ${position + 1} 个单元`
    if (!row(candidate) || candidate.schemaVersion !== 1 || !id(candidate.unitId) || !Array.isArray(candidate.words)) {
      error(location, '单元格式或 schema 版本无效。')
      continue
    }
    const unit = book.units.find(({ id }) => id === candidate.unitId)
    if (!unit || seenUnits.has(unit.id) || (declaredUnits && !declaredUnits.some((entry) => row(entry) && entry.id === unit.id && entry.wordFile === unit.wordFile))) {
      error(location, '单元未登记、重复，或文件名与现有教材目录不一致。')
      continue
    }
    seenUnits.add(unit.id)
    const seenSpellings = new Set<string>()
    const existing = new Map(unit.words.flatMap((word) => word?.id ? [[word.id, word] as const] : []))
    const existingSpellings = new Set(unit.words.flatMap((word) => text(word?.word) ? [wordIdentity(word.word)] : []))
    const changes: Word[] = []
    for (const [index, input] of candidate.words.entries()) {
      const label = `${unit.title} · 第 ${index + 1} 条${row(input) && text(input.word) ? ` · ${input.word}` : ''}`
      if (!validWord(input)) { error(label, '词条 ID、拼写、释义、音频或来源格式无效。'); continue }
      const normalized = wordIdentity(input.word)
      const prior = existing.get(input.id)
      if (seenIds.has(input.id) || seenSpellings.has(normalized) || (savedIds.has(input.id) && savedIds.get(input.id) !== unit.id)) {
        error(label, '词条 ID 重复、已用于其他单元，或单元内拼写重复。')
        continue
      }
      seenIds.add(input.id)
      seenSpellings.add(normalized)
      if (prior) {
        if (!text(prior.word) || wordIdentity(prior.word) !== normalized) { error(label, '该 ID 已关联另一拼写。'); continue }
        if (updateExisting && prior.meanings?.length && !input.meanings.length) {
          error(label, '更新时须保留至少一条释义，以便已有学习记录继续复习。')
          continue
        }
        const next = { ...copyWord(input), word: prior.word, sortOrder: prior.sortOrder }
        if (!updateExisting || (validWord(prior) && JSON.stringify(copyWord(prior)) === JSON.stringify(next))) preview.skipped++
        else { changes.push(next); preview.updates++ }
      } else if (existingSpellings.has(normalized)) error(label, '该拼写已有词条，请沿用原有 ID。')
      else if (nativePersonalWords.has(normalized)) {
        preview.skipped++
        preview.issues.push({ level: 'warning', location: label, message: '家庭中已有同拼写的独立生词，已跳过，以保留其学习记录。' })
      } else {
        changes.push(copyWord(input))
        preview.addedWords.push({ unitId: unit.id, wordId: input.id, word: input.word })
        preview.additions++
      }
    }
    if (changes.length) preview.changes.push({ schemaVersion: 1, unitId: unit.id, words: changes })
  }
  if (declaredUnits && (declaredUnits.length !== seenUnits.size || !declaredUnits.every((entry) => row(entry) && id(entry.id) && seenUnits.has(entry.id))
    || !unique(declaredUnits.flatMap((entry) => row(entry) && id(entry.id) ? [entry.id] : [])))) error('文件', '教材目录与单元文件不一致。')
  return preview
}

export function applyTextbookOverride(book: BookVocabulary, override?: TextbookOverride): BookVocabulary {
  if (!override || override.textbookId !== book.textbook.id || override.edition !== book.textbook.edition) return book
  const byUnit = new Map(override.units.map((unit) => [unit.unitId, unit.words]))
  const knownIds = new Map(book.units.flatMap((unit) => unit.words.flatMap((word) => word?.id ? [[word.id, unit.id] as const] : [])))
  return { ...book, units: book.units.map((unit) => {
    const edits = byUnit.get(unit.id)
    if (!edits) return unit
    const original = new Map(unit.words.flatMap((word) => word?.id ? [[word.id, word] as const] : []))
    const spellings = new Set(unit.words.flatMap((word) => text(word?.word) ? [wordIdentity(word.word)] : []))
    const applicable = edits.filter((word) => {
      const prior = original.get(word.id)
      if (prior) return text(prior.word) && wordIdentity(prior.word) === wordIdentity(word.word) && (!prior.meanings?.length || !!word.meanings.length)
      return !knownIds.has(word.id) && !spellings.has(wordIdentity(word.word))
    })
    const byId = new Map(applicable.map((word) => [word.id, word]))
    const words = unit.words.map((word) => {
      const edit = byId.get(word?.id)
      return edit ? { ...edit, word: word.word, sortOrder: word.sortOrder } : word
    })
    words.push(...applicable.filter(({ id }) => !original.has(id)))
    return { ...unit, words: words.sort((a, b) => (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0)) }
  }) }
}

export function findBrokenPersonalLinks(book: BookVocabulary, entries: PersonalEntry[], knownBookIds: string[]) {
  const known = new Set(knownBookIds)
  const byUnit = new Map(book.units.map((unit) => [unit.id, new Map(unit.words.flatMap((word) => text(word?.word) ? [[word.id, word.word] as const] : []))]))
  return entries.filter(({ reference, normalized }) => {
    if (reference.textbookId === PERSONAL_SCOPE) return false
    if (!known.has(reference.textbookId)) return true
    if (reference.textbookId !== book.textbook.id) return false
    const linked = byUnit.get(reference.unitId)?.get(reference.wordId)
    return !linked || wordIdentity(linked) !== normalized
  })
}

export async function inspectVocabulary(book: BookVocabulary): Promise<VocabularyIssue[]> {
  const issues: VocabularyIssue[] = []
  const ids = new Map<string, string>()
  const localAudio = new Map<string, Set<string>>()
  const base = new URL(import.meta.env.BASE_URL, window.location.href)
  for (const unit of book.units) {
    const known = new Set<string>()
    for (const [index, word] of unit.words.entries()) {
      const location = `${unit.title} · 第 ${index + 1} 条${text(word?.word) ? ` · ${word.word}` : ''}`
      const warn = (message: string) => issues.push({ level: 'warning', location, message })
      const error = (message: string) => issues.push({ level: 'error', location, message })
      if (!spelling(word?.word)) error('单词为空或拼写格式无效。')
      else {
        const key = wordIdentity(word.word)
        if (known.has(key)) error('同一单元内拼写重复。')
        known.add(key)
      }
      if (!id(word?.id)) error('wordId 缺失或无效。')
      else if (ids.has(word.id)) error(`wordId 重复，首次出现在 ${ids.get(word.id)}。`)
      else ids.set(word.id, location)
      if (!word || typeof word !== 'object') continue
      const meanings = Array.isArray(word.meanings) ? word.meanings : []
      if (!meanings.length || meanings.some((meaning) => !text(meaning?.zh))) warn('释义缺失。')
      if (word.kind !== 'expression' && (!meanings.length || meanings.some((meaning) => !text(meaning?.partOfSpeech)))) warn('词性缺失。')
      if (!text(word.phonetics?.uk) && !text(word.phonetics?.us)) warn('音标缺失。')
      if (!Array.isArray(word.phrases) || !word.phrases.some((item) => text(item?.en))) warn('词组为空。')
      if (!Array.isArray(word.examples) || !word.examples.some((item) => text(item?.en))) warn('例句为空。')
      const audio = Object.values(word.audios ?? {}).filter((item) => item !== undefined)
      if (!audio.length) warn('音频引用缺失。')
      for (const reference of audio) {
        if (!text(reference) || !audioReference(reference)) { error('音频引用格式无效。'); continue }
        const url = new URL(reference, base)
        if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.search || url.hash) continue
        const locations = localAudio.get(url.href) ?? new Set<string>()
        locations.add(location)
        localAudio.set(url.href, locations)
      }
    }
  }
  const references = [...localAudio]
  for (let offset = 0; offset < references.length; offset += 8) {
    await Promise.all(references.slice(offset, offset + 8).map(async ([href, locations]) => {
      const report = (level: VocabularyIssue['level'], message: string) => locations.forEach((location) => issues.push({ level, location, message }))
      try {
        const reply = await fetch(href, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(5000) })
        const type = reply.headers.get('Content-Type') ?? ''
        if (reply.status === 404 || reply.status === 410 || (reply.ok && /text\/html/i.test(type))) report('error', `找不到本地音频 ${new URL(href).pathname}。`)
        else if (!reply.ok) report('warning', `无法核实本地音频（HTTP ${reply.status}）。`)
        else if (type && !/^(audio\/|video\/mp4|application\/(octet-stream|ogg))/i.test(type)) report('error', `本地音频的文件类型无效（${type}）。`)
      } catch { report('warning', '暂时无法核实本地音频是否存在。') }
    }))
  }
  return issues
}
