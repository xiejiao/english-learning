import Dexie, { type EntityTable, type Table } from 'dexie'
import type { AssessmentSession } from '../types/assessment'
import type { FamilyMember } from '../types/family'
import type { StudySession, WordProgress } from '../types/learning'
import type { PersonalEntry } from '../types/personal-vocabulary'
import type { ReviewCard, ReviewLog, ReviewSession } from '../types/review'
import type { DailyQuest, RewardAchievement, RewardEntry } from '../types/rewards'
import type { HomeInventory, HomePetState, HomeState } from '../types/home'
import type { TextbookOverride } from '../types/textbook'

export interface Setting {
  key: string
  value: string
}

export const db = new Dexie('english-learning') as Dexie & {
  familyMembers: EntityTable<FamilyMember, 'id'>
  settings: EntityTable<Setting, 'key'>
  assessments: EntityTable<AssessmentSession, 'id'>
  studySessions: EntityTable<StudySession, 'id'>
  wordProgress: Table<WordProgress, [string, string, string, string]>
  reviewCards: EntityTable<ReviewCard, 'id'>
  reviewLogs: EntityTable<ReviewLog, 'id'>
  reviewSessions: EntityTable<ReviewSession, 'id'>
  personalVocabulary: Table<PersonalEntry, [string, string]>
  rewardEntries: EntityTable<RewardEntry, 'id'>
  dailyQuests: EntityTable<DailyQuest, 'id'>
  rewardAchievements: EntityTable<RewardAchievement, 'id'>
  homeStates: EntityTable<HomeState, 'userId'>
  homeInventory: Table<HomeInventory, [string, string]>
  homePets: EntityTable<HomePetState, 'userId'>
  textbookOverrides: EntityTable<TextbookOverride, 'textbookId'>
}

db.version(1).stores({
  familyMembers: 'id',
  settings: 'key',
  assessments: 'id, userId, [userId+unitId]',
})

db.version(2).stores({
  studySessions: 'id, [userId+textbookId+status], [userId+textbookId+completedAt]',
  wordProgress: '[userId+textbookId+unitId+wordId], [userId+textbookId]',
})

db.version(3).stores({
  reviewCards: 'id, [userId+textbookId+dueAt]',
  reviewLogs: 'id, sessionId, [userId+textbookId+reviewedAt]',
  reviewSessions: 'id, [userId+textbookId+status]',
})

db.version(4).stores({
  personalVocabulary: '[userId+normalized], userId',
})

db.version(5).stores({
  rewardEntries: 'id, userId, [userId+day]',
  dailyQuests: 'id, userId',
  rewardAchievements: 'id, userId',
  wordProgress: '[userId+textbookId+unitId+wordId], [userId+textbookId], userId',
  studySessions: 'id, [userId+textbookId+status], [userId+textbookId+completedAt], userId',
  reviewCards: 'id, [userId+textbookId+dueAt], userId',
  reviewLogs: 'id, sessionId, [userId+textbookId+reviewedAt], userId',
})

db.version(6).stores({
  homeStates: 'userId',
  homeInventory: '[userId+itemId], userId',
})

db.version(7).stores({
  homePets: 'userId',
})

db.version(8).stores({ textbookOverrides: 'textbookId' })
