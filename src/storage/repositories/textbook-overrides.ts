import type { TextbookOverride, UnitFile } from '../../types/textbook'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import { validTextbookOverride } from '../../services/textbook/maintenance'
import { normalizePersonalWord } from '../../services/textbook/personal-vocabulary'
import { studyWordKey } from '../../services/learning/new-words'
import { db } from '../db'

export function readTextbookOverride(textbookId: string) {
  return db.textbookOverrides.get(textbookId)
}

export async function readNativePersonalSpellings() {
  const rows = await db.personalVocabulary.filter(({ reference }) => reference.textbookId === PERSONAL_SCOPE).toArray()
  return new Set(rows.map(({ normalized }) => normalized))
}

export function saveTextbookImport(textbookId: string, edition: string, expected: TextbookOverride | undefined,
  changes: UnitFile[], addedWords: { unitId: string; wordId: string; word: string }[]) {
  return db.transaction('rw', [db.textbookOverrides, db.personalVocabulary, db.wordProgress], async () => {
    const current = await readTextbookOverride(textbookId)
    if (JSON.stringify(current) !== JSON.stringify(expected) || (current && current.edition !== edition)) {
      throw new Error('本地词库或教材版次已变化，请重新读取并生成导入预览。')
    }
    if (addedWords.length) {
      const nativeWords = await readNativePersonalSpellings()
      if (addedWords.some(({ word }) => nativeWords.has(normalizePersonalWord(word)))) {
        throw new Error('家庭中出现了同拼写的独立生词，请重新选择文件生成预览。')
      }
      const keys = new Set(addedWords.map(({ unitId, wordId }) => studyWordKey(unitId, wordId)))
      const prior = await db.wordProgress.filter((entry) => entry.textbookId === textbookId && keys.has(studyWordKey(entry.unitId, entry.wordId))).first()
      if (prior) throw new Error(`词条 ID ${prior.wordId} 已有关联的学习记录，不能作为新词导入。`)
    }
    const units = new Map((current?.units ?? []).map((unit) => [unit.unitId, unit]))
    for (const unit of changes) {
      const words = new Map((units.get(unit.unitId)?.words ?? []).map((word) => [word.id, word]))
      for (const word of unit.words) words.set(word.id, word)
      units.set(unit.unitId, { ...unit, words: [...words.values()] })
    }
    const updated: TextbookOverride = { textbookId, edition, revision: (current?.revision ?? 0) + 1, units: [...units.values()] }
    if (!validTextbookOverride(updated)) throw new Error('词库变更格式无效，原资料已保留。')
    await db.textbookOverrides.put(updated)
  })
}
