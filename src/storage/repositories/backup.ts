import { currentBackupVersion, lastBackupDownloadKey, parseBackup, portableSetting, restoreCheckpointKey, type BackupFile } from '../../services/backup/format'
import { buildBackupMetadata, summarizeBackup } from '../../services/backup/metadata'
import type { BookVocabulary } from '../../services/textbook/personal-vocabulary'
import { db } from '../db'
import { withDefaultFamily } from '../demo-family'

const tables = [
  db.familyMembers, db.settings, db.wordProgress, db.studySessions, db.assessments,
  db.reviewCards, db.reviewLogs, db.reviewSessions, db.personalVocabulary,
  db.rewardEntries, db.dailyQuests, db.rewardAchievements,
  db.homeStates, db.homeInventory, db.homePets, db.textbookOverrides,
]

async function snapshot(books: BookVocabulary[]): Promise<BackupFile> {
  const [members, userSettings, wordProgress, studySessions, practiceRecords, reviewCards, reviewLogs, reviewSessions, personalVocabulary,
    rewardEntries, dailyQuests, rewardAchievements, homeStates, homeInventory, homePets, textbookOverrides] = await Promise.all([
    db.familyMembers.toArray(), db.settings.toArray(), db.wordProgress.toArray(), db.studySessions.toArray(),
    db.assessments.toArray(), db.reviewCards.toArray(), db.reviewLogs.toArray(), db.reviewSessions.toArray(), db.personalVocabulary.toArray(),
    db.rewardEntries.toArray(), db.dailyQuests.toArray(), db.rewardAchievements.toArray(),
    db.homeStates.toArray(), db.homeInventory.toArray(), db.homePets.toArray(), db.textbookOverrides.toArray(),
  ])
  const familyMembers = withDefaultFamily(members)
  const data = {
    familyMembers, userSettings: userSettings.filter(portableSetting),
    wordProgress, studySessions, practiceRecords, reviewCards, reviewLogs, reviewSessions, personalVocabulary,
    rewardEntries, dailyQuests, rewardAchievements, homeStates, homeInventory, homePets, textbookOverrides,
  }
  return {
    app: 'junior-english-learning', backupSchemaVersion: currentBackupVersion, exportedAt: new Date().toISOString(),
    metadata: buildBackupMetadata(data, books), summary: summarizeBackup(data), data,
  }
}

export function exportBackup(books: BookVocabulary[]) {
  return db.transaction('r', tables, () => snapshot(books))
}

export async function readRestoreCheckpoint() {
  const record = await db.settings.get(restoreCheckpointKey)
  return record ? parseBackup(record.value) : undefined
}

export async function readLastBackupDownload() {
  const record = await db.settings.get(lastBackupDownloadKey)
  return record && Number.isFinite(Date.parse(record.value)) ? record.value : undefined
}

export function markBackupDownload(at: string) {
  return db.settings.put({ key: lastBackupDownloadKey, value: at })
}

export function restoreBackup(backup: BackupFile, books: BookVocabulary[]) {
  return db.transaction('rw', tables, async () => {
    const previous = await snapshot(books)
    await db.settings.put({ key: restoreCheckpointKey, value: JSON.stringify(previous) })
    const { data } = backup
    const keys = await db.settings.toCollection().primaryKeys()
    await db.settings.bulkDelete(keys.filter((key) => key !== restoreCheckpointKey && key !== lastBackupDownloadKey))
    for (const table of tables) if (table !== db.settings) await table.clear()
    await Promise.all([
      db.familyMembers.bulkAdd(data.familyMembers), db.settings.bulkAdd(data.userSettings),
      db.wordProgress.bulkAdd(data.wordProgress), db.studySessions.bulkAdd(data.studySessions),
      db.assessments.bulkAdd(data.practiceRecords), db.reviewCards.bulkAdd(data.reviewCards),
      db.reviewLogs.bulkAdd(data.reviewLogs), db.reviewSessions.bulkAdd(data.reviewSessions),
      db.personalVocabulary.bulkAdd(data.personalVocabulary),
      db.rewardEntries.bulkAdd(data.rewardEntries), db.dailyQuests.bulkAdd(data.dailyQuests),
      db.rewardAchievements.bulkAdd(data.rewardAchievements),
      db.homeStates.bulkAdd(data.homeStates), db.homeInventory.bulkAdd(data.homeInventory), db.homePets.bulkAdd(data.homePets),
      db.textbookOverrides.bulkAdd(data.textbookOverrides),
    ])
    return previous
  })
}
