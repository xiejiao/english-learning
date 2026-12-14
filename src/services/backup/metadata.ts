import packageInfo from '../../../package.json'
import type { BackupData, BackupFile } from './format'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import { loadTextbook, loadTextbookDirectory } from '../textbook/catalog'
import { applyTextbookOverride } from '../textbook/maintenance'
import { normalizePersonalWord, type BookVocabulary } from '../textbook/personal-vocabulary'
import { reviewSettings } from '../review/review-scheduler'

export interface BackupTextbook {
  id: string
  title?: string
  edition?: string
  catalogSchemaVersion?: number
}

export interface BackupMetadata {
  appVersion?: string
  fsrs?: { schedulerVersion: string; retention: number }
  textbooks: BackupTextbook[]
}

export type BackupSummary = Record<keyof BackupData, number>

export function summarizeBackup(data: BackupData): BackupSummary {
  return {
    familyMembers: data.familyMembers.length,
    userSettings: data.userSettings.length,
    wordProgress: data.wordProgress.length,
    studySessions: data.studySessions.length,
    practiceRecords: data.practiceRecords.length,
    reviewCards: data.reviewCards.length,
    reviewLogs: data.reviewLogs.length,
    reviewSessions: data.reviewSessions.length,
    personalVocabulary: data.personalVocabulary.length,
    rewardEntries: data.rewardEntries.length,
    dailyQuests: data.dailyQuests.length,
    rewardAchievements: data.rewardAchievements.length,
    homeStates: data.homeStates.length,
    homeInventory: data.homeInventory.length,
    homePets: data.homePets.length,
    textbookOverrides: data.textbookOverrides.length,
  }
}

interface TextbookReference { textbookId?: string; unitId?: string; wordId?: string; spelling?: string }

function references(data: BackupData) {
  const refs = new Map<string, TextbookReference>()
  function add({ textbookId, unitId, wordId, spelling }: TextbookReference) {
    if ((!textbookId && !unitId) || textbookId === PERSONAL_SCOPE || unitId === PERSONAL_SCOPE) return
    const key = JSON.stringify([textbookId, unitId, wordId, spelling])
    refs.set(key, { textbookId, unitId, wordId, spelling })
  }
  for (const setting of data.userSettings) if (setting.key.startsWith('studentTextbook:')) add({ textbookId: setting.value })
  for (const row of [...data.wordProgress, ...data.reviewCards, ...data.reviewLogs]) add(row)
  for (const session of data.studySessions) {
    add(session)
    for (const item of session.items) {
      add({ textbookId: item.textbookId ?? session.textbookId, unitId: item.unitId, wordId: item.word.id, spelling: item.word.word })
    }
  }
  for (const session of data.practiceRecords) {
    add({ textbookId: session.textbookId })
    for (const question of session.questions) {
      add({ textbookId: !session.scopeType || session.scopeType === 'unit' ? session.textbookId : undefined,
        unitId: question.unitId ?? session.unitId, wordId: question.wordId, spelling: question.word })
    }
  }
  for (const session of data.reviewSessions) {
    add(session)
    for (const item of session.items) add({ ...item, textbookId: item.textbookId ?? session.textbookId, spelling: item.word })
  }
  for (const entry of data.personalVocabulary) add({ ...entry.reference, spelling: entry.word })
  for (const quest of data.dailyQuests) {
    add(quest)
    quest.words.forEach(add)
  }
  for (const row of data.textbookOverrides) add(row)
  return [...refs.values()]
}

export async function loadBackupCatalog() {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 5000)
  try {
    const directory = await loadTextbookDirectory(controller.signal)
    const settled = await Promise.allSettled(directory.textbooks.map(({ id }) => loadTextbook(id, id, controller.signal)))
    return {
      books: settled.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []),
      complete: settled.every((entry) => entry.status === 'fulfilled'),
    }
  } catch {
    return { books: [], complete: false }
  } finally {
    window.clearTimeout(timeout)
  }
}

export function buildBackupMetadata(data: BackupData, books: BookVocabulary[], current = true): BackupMetadata {
  const byId = new Map(books.map((book) => [book.textbook.id, book.textbook]))
  const edited = new Map(data.textbookOverrides.map(({ textbookId, edition }) => [textbookId, edition]))
  const ids = new Set(books.flatMap(({ textbook }) => current ? [textbook.id] : []))
  for (const { textbookId } of references(data)) if (textbookId) ids.add(textbookId)
  return {
    ...(current ? { appVersion: packageInfo.version, fsrs: { schedulerVersion: reviewSettings.schedulerVersion, retention: reviewSettings.retention } } : {}),
    textbooks: [...ids].sort().map((id) => {
      const textbook = byId.get(id)
      return { id, title: textbook?.title, edition: textbook?.edition ?? edited.get(id), catalogSchemaVersion: textbook ? 1 : undefined }
    }),
  }
}

export function checkBackupCatalog(backup: BackupFile, catalog: Awaited<ReturnType<typeof loadBackupCatalog>>) {
  const warnings: string[] = []
  const { data } = backup
  const books = new Map(catalog.books.map((book) => [book.textbook.id, book]))
  const overlays = new Map(data.textbookOverrides.map((row) => [row.textbookId, row]))
  const effective = new Map<string, Map<string, Map<string, string>>>()
  const allUnits = new Map<string, Map<string, string>[]>()
  const refs = references(data)
  const used = new Set(refs.flatMap(({ textbookId }) => textbookId ? [textbookId] : []))
  for (const [id, base] of books) {
    const merged = applyTextbookOverride(base, overlays.get(id))
    const units = new Map(merged.units.map((unit) => [unit.id, new Map(unit.words.flatMap((word) => word?.id && typeof word.word === 'string'
      ? [[word.id, normalizePersonalWord(word.word)] as const] : []))]))
    effective.set(id, units)
    for (const [unitId, words] of units) allUnits.set(unitId, [...(allUnits.get(unitId) ?? []), words])
  }
  if (!catalog.complete) warnings.push('本站教材目录未能全部读取，部分引用无法核对。')
  if (backup.metadata.fsrs && (backup.metadata.fsrs.schedulerVersion !== reviewSettings.schedulerVersion
    || backup.metadata.fsrs.retention !== reviewSettings.retention)) {
    warnings.push('备份记录的 FSRS 配置与本站不同。已保存的到期时间会保留，后续复习使用本站配置。')
  }
  const rows = backup.metadata.textbooks.map((entry) => {
    const installed = books.get(entry.id)?.textbook
    if (used.has(entry.id) && !installed) warnings.push(`当前站点无法读取教材「${entry.title ?? entry.id}」。`)
    if (used.has(entry.id) && installed && ((entry.edition && entry.edition !== installed.edition)
      || (entry.catalogSchemaVersion !== undefined && entry.catalogSchemaVersion !== 1))) {
      warnings.push(`教材「${installed.title}」的版次或目录版本与备份不一致。`)
    }
    const overlay = overlays.get(entry.id)
    if (overlay && installed && overlay.edition !== installed.edition) warnings.push(`「${installed.title}」的补充词库将保留，安装对应版次后才会应用。`)
    else if (overlay && installed) {
      for (const unit of overlay.units) for (const word of unit.words) {
        if (effective.get(entry.id)?.get(unit.unitId)?.get(word.id) !== normalizePersonalWord(word.word)) {
          warnings.push(`「${installed.title}」有补充词条与本站教材冲突。相关资料会保留，暂不应用。`)
          return { ...entry, installedEdition: installed.edition, installedTitle: installed.title }
        }
      }
    }
    return { ...entry, installedEdition: installed?.edition, installedTitle: installed?.title }
  })
  const unresolved = new Set<string>()
  for (const { textbookId, unitId, wordId, spelling } of refs) {
    if (!unitId || (textbookId && !effective.has(textbookId))) continue
    const groups = textbookId ? [effective.get(textbookId)?.get(unitId)] : allUnits.get(unitId) ?? []
    if (!groups.some((words) => words && (!wordId || (words.has(wordId) && (!spelling || words.get(wordId) === normalizePersonalWord(spelling)))))) {
      unresolved.add(JSON.stringify([textbookId, unitId, wordId]))
    }
  }
  if (unresolved.size) warnings.push(`有 ${unresolved.size} 处单元或词条引用无法匹配。记录会保留，相关词条可能暂时无法学习或复习。`)
  return { warnings, textbooks: rows }
}
