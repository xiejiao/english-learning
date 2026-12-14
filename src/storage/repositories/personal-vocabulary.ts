import {
  findTextbookWord, mergePersonalSources, normalizePersonalWord, personalReference, validPersonalDetails,
  validPersonalWord, type BookVocabulary, type PersonalExportEntry,
} from '../../services/textbook/personal-vocabulary'
import {
  PERSONAL_SCOPE, type PersonalEntry, type PersonalImportStrategy, type PersonalSource, type PersonalWordDetails,
} from '../../types/personal-vocabulary'
import { db } from '../db'
import { rewardManualAddition } from './rewards'

export function listPersonalEntries(userId: string) {
  return db.personalVocabulary.where('userId').equals(userId).reverse().sortBy('addedAt')
}

export function listTextbookPersonalLinks(textbookId: string, knownBookIds: string[]) {
  const known = new Set(knownBookIds)
  return db.personalVocabulary.filter(({ reference }) => reference.textbookId !== PERSONAL_SCOPE
    && (reference.textbookId === textbookId || !known.has(reference.textbookId))).toArray()
}

export function addPersonalWord(userId: string, input: string, source: PersonalSource, books: BookVocabulary[], preferredId?: string) {
  if (!validPersonalWord(input.trim())) throw new Error('请输入英文单词或短语，支持空格、撇号和连字符。')
  const word = input.trim()
  const normalized = normalizePersonalWord(word)
  const reference = findTextbookWord(books, normalized, preferredId) ?? personalReference(normalized)
  return db.transaction('rw', db.personalVocabulary, db.rewardEntries, async () => {
    if (await db.personalVocabulary.get([userId, normalized])) throw new Error('这个单词已经在你的生词本中，可在详情中编辑或恢复。')
    const entry: PersonalEntry = {
      userId, word, normalized, reference, manuallyAdded: true, details: { meanings: [] }, sources: [source],
      addedAt: new Date().toISOString(),
    }
    await db.personalVocabulary.add(entry)
    await rewardManualAddition(userId, normalized, Date.parse(entry.addedAt))
    return entry
  })
}

export function updatePersonalEntry(userId: string, normalized: string, details: PersonalWordDetails, sources: PersonalSource[]) {
  if (!validPersonalDetails(details)) throw new Error('单词资料格式无效。音频请使用 HTTP(S) 地址或可移植的资源路径。')
  return db.transaction('rw', db.personalVocabulary, db.wordProgress, async () => {
    const entry = await db.personalVocabulary.get([userId, normalized])
    if (!entry) throw new Error('这条生词记录已不存在。')
    const { textbookId, unitId, wordId } = entry.reference
    if (textbookId === PERSONAL_SCOPE && !details.meanings.length
      && await db.wordProgress.get([userId, textbookId, unitId, wordId])) {
      throw new Error('这个词已经开始学习，请保留至少一条释义以继续复习。')
    }
    await db.personalVocabulary.put({ ...entry, details, sources })
  })
}

export async function archivePersonalEntry(userId: string, normalized: string, archive: boolean) {
  const updated = await db.personalVocabulary.update([userId, normalized], { archivedAt: archive ? new Date().toISOString() : undefined })
  if (!updated) throw new Error('这条生词记录已不存在，请重新读取生词本。')
}

export function importPersonalEntries(
  userId: string, entries: PersonalExportEntry[], strategy: PersonalImportStrategy, books: BookVocabulary[], preferredId?: string,
) {
  return db.transaction('rw', db.personalVocabulary, async () => {
    let added = 0
    let merged = 0
    let skipped = 0
    for (const item of entries) {
      const key: [string, string] = [userId, item.normalized]
      const existing = await db.personalVocabulary.get(key)
      if (existing) {
        const sources = mergePersonalSources(existing.sources, item.sources)
        if (strategy === 'merge' && sources.length > existing.sources.length) {
          await db.personalVocabulary.put({ ...existing, sources })
          merged++
        } else skipped++
        continue
      }
      const reference = item.reference.textbookId === PERSONAL_SCOPE
        ? findTextbookWord(books, item.normalized, preferredId) ?? item.reference
        : item.reference
      await db.personalVocabulary.add({ ...item, userId, reference })
      added++
    }
    return { added, merged, skipped }
  })
}
