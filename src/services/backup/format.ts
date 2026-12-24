import { getDemoFamily, withDefaultFamily } from '../../storage/demo-family'
import type { Setting } from '../../storage/db'
import type { AssessmentSession } from '../../types/assessment'
import type { FamilyMember } from '../../types/family'
import type { StudySession, WordProgress } from '../../types/learning'
import { PERSONAL_SCOPE, type PersonalEntry } from '../../types/personal-vocabulary'
import type { ReviewCard, ReviewLog, ReviewSession } from '../../types/review'
import type { DailyQuest, RewardAchievement, RewardEntry, RewardKind } from '../../types/rewards'
import type { HomeInventory, HomePetState, HomeState } from '../../types/home'
import type { TextbookOverride } from '../../types/textbook'
import { reviewCardKey, reviewLogKey } from '../review/review-queue'
import { reviewSettings } from '../review/review-scheduler'
import { personalFileFormat, validPersonalEntry } from '../textbook/personal-vocabulary'
import { validTextbookOverride } from '../textbook/maintenance'
import { rewardRules } from '../rewards/config'
import { achievementId, questId, rewardId } from '../rewards/rules'
import { badgeReward } from '../rewards/badges'
import { isCompletedUnitPractice, isFormalUnitTest, unitTestTaskPassed } from '../rewards/unit-test'
import { checkHomeLinks, validHomeInventory, validHomeState } from '../home/backup'
import { validHomePet } from '../home/pet'
import { buildBackupMetadata, summarizeBackup, type BackupMetadata, type BackupSummary } from './metadata'

export const restoreCheckpointKey = 'backupRestoreCheckpoint'
export const lastBackupDownloadKey = 'lastFamilyBackupDownload'
export const currentBackupVersion = 11

export function portableSetting({ key }: Setting) {
  return key !== restoreCheckpointKey && key !== lastBackupDownloadKey
    && !key.startsWith('reviewSeeded:') && !key.startsWith('spellingReviewSeeded:')
}

export interface BackupData {
  familyMembers: FamilyMember[]
  userSettings: Setting[]
  wordProgress: WordProgress[]
  studySessions: StudySession[]
  practiceRecords: AssessmentSession[]
  reviewCards: ReviewCard[]
  reviewLogs: ReviewLog[]
  reviewSessions: ReviewSession[]
  personalVocabulary: PersonalEntry[]
  rewardEntries: RewardEntry[]
  dailyQuests: DailyQuest[]
  rewardAchievements: RewardAchievement[]
  homeStates: HomeState[]
  homeInventory: HomeInventory[]
  homePets: HomePetState[]
  textbookOverrides: TextbookOverride[]
}

export interface BackupFile {
  app: 'junior-english-learning'
  backupSchemaVersion: typeof currentBackupVersion
  exportedAt: string
  metadata: BackupMetadata
  summary: BackupSummary
  data: BackupData
}

type Row = Record<string, unknown>
type RowCheck = (value: Row) => boolean
const isRow = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const timestamp = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)
  && value >= 0 && value <= 8640000000000000
const iso = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const dimension = (value: unknown) => value === 'meaning' || value === 'spelling'
const rating = (value: unknown) => value === 'remembered' || value === 'forgotten'
const optionalRatings = (value: unknown) => value === undefined || (isRow(value) && Object.values(value).every(rating))
const owned = (row: Row) => text(row.id) && text(row.userId)
const scoped = (row: Row) => text(row.userId) && text(row.textbookId) && text(row.unitId) && text(row.wordId)
const unique = (keys: string[]) => keys.length === new Set(keys).size
const calendarDay = (value: unknown): value is string => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

const rows = (value: unknown, check: RowCheck) =>
  Array.isArray(value) && value.every((row: unknown) => isRow(row) && check(row))

function arrayOf<T>(data: Row, key: keyof BackupData, check: RowCheck): T[] {
  const value = data[key]
  if (!rows(value, check)) throw new Error(`备份中的 ${key} 格式不正确。`)
  return value as T[]
}

function validMemory(value: unknown) {
  return isRow(value) && timestamp(value.due) && (value.last_review === undefined || timestamp(value.last_review))
    && integer(value.state) && value.state <= 3 && integer(value.reps) && integer(value.lapses)
    && integer(value.learning_steps) && integer(value.elapsed_days) && integer(value.scheduled_days)
    && [value.stability, value.difficulty].every((item) => typeof item === 'number' && Number.isFinite(item) && item >= 0)
}

function validStudySession(row: Row) {
  return owned(row) && text(row.textbookId) && iso(row.createdAt)
    && (row.status === 'completed' ? iso(row.completedAt) : row.status === 'active')
    && Array.isArray(row.items) && row.items.length > 0 && integer(row.position) && row.position < row.items.length
    && (row.mode === undefined || row.mode === 'new' || row.mode === 'overview' || row.mode === 'personal')
    && (row.dailyAssignment === undefined || (row.mode === 'new' && isRow(row.dailyAssignment)
      && calendarDay(row.dailyAssignment.day) && text(row.dailyAssignment.unitId) && text(row.dailyAssignment.planKey)))
    && (row.furthestPosition === undefined || (integer(row.furthestPosition)
      && row.furthestPosition >= row.position && row.furthestPosition < row.items.length))
    && rows(row.items, (item) => text(item.unitId) && text(item.unitTitle) && isRow(item.word)
      && (item.textbookId === undefined || text(item.textbookId))
      && (item.firstLearned === undefined || typeof item.firstLearned === 'boolean')
      && (item.studiedAt === undefined || iso(item.studiedAt))
      && (item.personal === undefined || typeof item.personal === 'boolean')
      && text(item.word.id) && text(item.word.word) && rows(item.word.meanings, (meaning) => text(meaning.zh))
      && (item.rating === undefined || rating(item.rating)) && optionalRatings(item.ratings))
}

function validAssessment(row: Row) {
  return owned(row) && text(row.textbookTitle) && iso(row.createdAt)
    && (row.textbookId === undefined || typeof row.textbookId === 'string')
    && (row.unitId === undefined || typeof row.unitId === 'string')
    && (row.schemaVersion === undefined || (row.schemaVersion === 2 && text(row.textbookId)))
    && (row.unitTestTask === undefined || (row.unitTestTask === true && row.scopeType === 'unit'
      && text(row.unitId) && text(row.textbookId) && !row.isDemo && row.retryOf === undefined
      && isRow(row.generation) && integer(row.generation.requested)))
    && Array.isArray(row.questions) && row.questions.length > 0 && Array.isArray(row.answers)
    && (row.completedAt === undefined ? row.answers.length < row.questions.length
      : iso(row.completedAt) && row.answers.length === row.questions.length)
    && rows(row.questions, (question) => text(question.wordId) && text(question.word) && text(question.meaning)
      && (question.partOfSpeech === undefined || text(question.partOfSpeech))
      && (question.optionPartsOfSpeech === undefined || (isRow(question.optionPartsOfSpeech)
        && Object.values(question.optionPartsOfSpeech).every(text)))
      && (question.unitId === undefined || typeof question.unitId === 'string')
      && ['en-zh', 'zh-en', 'spelling', 'listening'].includes(String(question.kind))
      && typeof question.prompt === 'string' && text(question.correctAnswer) && Array.isArray(question.options)
      && question.options.every((option: unknown) => text(option)))
    && rows(row.answers, (answer) => typeof answer.value === 'string' && typeof answer.correct === 'boolean'
      && iso(answer.answeredAt) && (answer.skipReason === undefined
        || answer.skipReason === 'student-skipped' || answer.skipReason === 'audio-unavailable'))
}

function validReviewSession(row: Row) {
  return owned(row) && text(row.textbookId) && timestamp(row.createdAt)
    && (row.spellingPlan === undefined || typeof row.spellingPlan === 'boolean')
    && (row.interruptedAt === undefined || (row.status === 'active' && timestamp(row.interruptedAt)))
    && Array.isArray(row.items) && row.items.length > 0 && integer(row.position)
    && (row.status === 'completed' ? row.position === row.items.length && timestamp(row.completedAt)
      : row.status === 'active' && row.position < row.items.length)
    && (row.revealedPosition === undefined || row.revealedPosition === row.position)
    && rows(row.items, (item) => text(item.cardId) && text(item.wordId) && text(item.unitId)
      && (item.textbookId === undefined || text(item.textbookId))
      && text(item.word) && dimension(item.dimension) && (!row.spellingPlan || item.dimension === 'spelling')
      && Array.isArray(item.meanings) && item.meanings.length > 0
      && rows(item.meanings, (meaning) => text(meaning.zh)))
}

function validReviewLog(row: Row) {
  return text(row.id) && scoped(row) && text(row.sessionId) && integer(row.position) && text(row.cardId)
    && dimension(row.dimension) && timestamp(row.reviewedAt) && row.schedulerVersion === reviewSettings.schedulerVersion
    && (row.dimension === 'meaning'
      ? row.source === 'self-recall' && ['again', 'hard', 'good', 'easy'].includes(String(row.grade))
      : row.source === 'objective-spelling' && typeof row.submitted === 'string' && typeof row.correct === 'boolean'
        && (!!row.submitted.trim() || row.correct === false)
        && row.grade === (row.correct ? 'good' : 'again'))
    && validMemory(row.before) && validMemory(row.after)
}

function validReward(row: Row) {
  if (!owned(row) || !text(row.userId) || !text(row.kind)
    || !calendarDay(row.day) || !timestamp(row.at) || !text(row.evidenceId)
    || !integer(row.exp) || !Array.isArray(row.key) || !row.key.every(text)) return false
  if (row.kind === 'home-purchase' || row.kind === 'home-upgrade') {
    return row.exp === 0 && typeof row.coins === 'number' && Number.isSafeInteger(row.coins) && row.coins < 0
      && row.key.length === 1 && row.id === rewardId(row.userId, row.kind, row.key) && row.performance === undefined
      && (row.kind !== 'home-upgrade' || row.key[0] === row.evidenceId)
  }
  if (row.kind === 'home-refund') {
    return row.exp === 0 && integer(row.coins) && row.coins > 0
      && row.key.length === 1 && row.id === rewardId(row.userId, row.kind, row.key) && row.performance === undefined
  }
  if (row.kind === 'badge-claim') {
    return row.exp === 0 && integer(row.coins) && row.coins > 0 && row.key.length === 1
      && !!badgeReward(row.key[0]) && row.evidenceId === achievementId(row.userId, row.key[0])
      && row.id === rewardId(row.userId, row.kind, row.key) && row.performance === undefined
  }
  if (!Object.hasOwn(rewardRules, row.kind) || !integer(row.coins)) return false
  const kind = row.kind as RewardKind
  if (kind === 'unit-test-performance') {
    const score = row.performance
    if (row.exp !== 0 || row.coins <= 0 || !isRow(score) || !integer(score.correct) || !integer(score.total)
      || score.total === 0 || score.correct > score.total || !integer(score.threshold)
      || score.threshold < 1 || score.threshold > 100 || score.correct * 100 < score.total * score.threshold) return false
  } else if (row.performance !== undefined) return false
  if (kind === 'unit-practice-day' && (row.coins !== 0 || row.exp === 0)) return false
  if (kind === 'unit-test' || kind === 'unit-test-performance') {
    return (row.key.length === 1 || (row.key.length === 2 && row.key[1] === row.evidenceId))
      && row.id === rewardId(row.userId, kind, row.key)
  }
  const length = kind === 'new-word' ? 3
    : ['meaning-answer', 'spelling-answer', 'meaning-review', 'spelling-review'].includes(kind) ? 2 : 1
  return row.key.length === length && row.id === rewardId(row.userId, kind, row.key)
}

function validQuest(row: Row) {
  return owned(row) && text(row.userId) && calendarDay(row.day) && row.id === questId(row.userId, row.day)
    && text(row.textbookId) && timestamp(row.createdAt) && integer(row.newLimit) && integer(row.personalLimit)
    && (row.spellingPlan === undefined || typeof row.spellingPlan === 'boolean')
    && (row.preferredUnitId === undefined || text(row.preferredUnitId))
    && (row.textbookLimit === undefined || (integer(row.textbookLimit) && row.newLimit === row.textbookLimit + row.personalLimit))
    && (row.pressure === 'normal' || row.pressure === 'high' || row.pressure === 'very-high')
    && rows(row.review, (item) => text(item.cardId) && dimension(item.dimension) && (!row.spellingPlan || item.dimension === 'spelling'))
    && rows(row.words, (item) => text(item.textbookId) && text(item.unitId) && text(item.wordId)
      && text(item.title) && typeof item.personal === 'boolean')
}

function validAchievement(row: Row) {
  return owned(row) && text(row.userId) && text(row.achievementId) && timestamp(row.unlockedAt)
    && row.id === achievementId(row.userId, row.achievementId)
}

function checkLinks(data: BackupData) {
  const defaultMembers = getDemoFamily()
  if (data.familyMembers.some((member) => defaultMembers.some((original) => original.id === member.id && original.role !== member.role))) {
    throw new Error('备份中的默认成员角色无效。')
  }
  const members = new Map([...data.familyMembers, ...defaultMembers].map((member) => [member.id, member.role]))
  const learningKey = (row: Pick<WordProgress, 'userId' | 'textbookId' | 'unitId' | 'wordId'>) =>
    JSON.stringify([row.userId, row.textbookId, row.unitId, row.wordId])
  const progress = new Set(data.wordProgress.filter((row) => row.firstLearnedAt).map(learningKey))
  const cards = new Map(data.reviewCards.map((card) => [card.id, card]))
  const sessions = new Map(data.reviewSessions.map((session) => [session.id, session]))
  const logs = new Map(data.reviewLogs.map((log) => [log.id, log]))
  const activeReviewScopes = data.reviewSessions.filter((session) => session.status === 'active' && !session.interruptedAt)
    .map((session) => JSON.stringify([session.userId, session.textbookId]))
  const identifiers = [
    data.familyMembers.map((row) => row.id), data.userSettings.map((row) => row.key), data.wordProgress.map(learningKey),
    data.studySessions.map((row) => row.id), data.practiceRecords.map((row) => row.id),
    data.reviewCards.map((row) => row.id), data.reviewSessions.map((row) => row.id), data.reviewLogs.map((row) => row.id),
    data.personalVocabulary.map((row) => JSON.stringify([row.userId, row.normalized])),
    data.rewardEntries.map(({ id }) => id), data.dailyQuests.map(({ id }) => id), data.rewardAchievements.map(({ id }) => id),
    data.homeStates.map(({ userId }) => userId), data.homeInventory.map(({ userId, itemId }) => JSON.stringify([userId, itemId])),
    data.homePets.map(({ userId }) => userId),
    data.textbookOverrides.map(({ textbookId }) => textbookId),
    activeReviewScopes,
  ]
  if (!identifiers.every(unique)) throw new Error('备份中有重复记录。')
  const activeMember = data.userSettings.find((row) => row.key === 'activeMember')
  if (activeMember && !members.has(activeMember.value)) throw new Error('备份中的当前成员无效。')
  if ([...data.wordProgress, ...data.studySessions, ...data.practiceRecords, ...data.reviewCards, ...data.reviewSessions, ...data.reviewLogs,
    ...data.personalVocabulary, ...data.rewardEntries, ...data.dailyQuests, ...data.rewardAchievements, ...data.homeStates, ...data.homeInventory,
    ...data.homePets]
    .some((row) => members.get(row.userId) !== 'student')) throw new Error('备份中的成员关联不完整。')

  const personalWords = new Set(data.personalVocabulary.filter(({ reference }) => reference.textbookId === PERSONAL_SCOPE)
    .map(({ userId, reference }) => learningKey({ userId, ...reference })))
  const missingPersonalWord = (userId: string, unitId: string | undefined, wordId: string) => unitId === PERSONAL_SCOPE
    && !personalWords.has(learningKey({ userId, textbookId: PERSONAL_SCOPE, unitId, wordId }))
  if (data.wordProgress.some((row) => row.textbookId === PERSONAL_SCOPE && !personalWords.has(learningKey(row)))
    || data.studySessions.some((session) => session.items.some((item) =>
      missingPersonalWord(session.userId, item.unitId, item.word.id)))
    || data.practiceRecords.some((session) => session.questions.some((question) =>
      missingPersonalWord(session.userId, question.unitId ?? session.unitId, question.wordId)))) {
    throw new Error('个人生词与学习进度关联不完整。')
  }
  for (const card of data.reviewCards) {
    if (card.id !== reviewCardKey(card, card.dimension)
      || !progress.has(learningKey(card)) || card.dueAt !== card.memory.due) throw new Error('复习卡片与学习进度不匹配。')
  }
  for (const session of data.reviewSessions) {
    if (!unique(session.items.map((item) => item.cardId))) throw new Error('复习会话有重复卡片。')
    session.items.forEach((item, index) => {
      const card = cards.get(item.cardId)
      const log = logs.get(reviewLogKey(session.id, index))
      if (!card || card.userId !== session.userId || card.textbookId !== (item.textbookId ?? session.textbookId)
        || card.unitId !== item.unitId || card.wordId !== item.wordId || card.dimension !== item.dimension
        || (index < session.position && log?.cardId !== item.cardId)) throw new Error('复习会话、卡片和日志关联不完整。')
    })
  }
  for (const log of data.reviewLogs) {
    const session = sessions.get(log.sessionId)
    const item = session?.items[log.position]
    if (!session || !item || log.id !== reviewLogKey(session.id, log.position) || log.position >= session.position
      || log.cardId !== item.cardId || log.userId !== session.userId || log.textbookId !== (item.textbookId ?? session.textbookId)
      || log.unitId !== item.unitId || log.wordId !== item.wordId || log.dimension !== item.dimension
      || log.after.last_review !== log.reviewedAt) {
      throw new Error('复习日志与会话不匹配。')
    }
  }
  const quests = new Map(data.dailyQuests.map((quest) => [quest.id, quest]))
  const studies = new Map(data.studySessions.map((session) => [session.id, session]))
  const tests = new Map(data.practiceRecords.map((session) => [session.id, session]))
  const badges = new Map(data.rewardAchievements.map((badge) => [badge.id, badge]))
  const streakReceipts = new Set(data.rewardEntries.filter(({ kind, coins }) => kind === 'streak' && coins > 0).map(({ id }) => id))
  const unitReceipts = new Map(data.rewardEntries.filter(({ kind }) => kind === 'unit-test').map((entry) => [entry.id, entry]))
  if (!unique([...unitReceipts.values()].map(({ userId, evidenceId }) => JSON.stringify([userId, evidenceId])))) {
    throw new Error('单元测试有重复的金币结算。')
  }
  const answers = new Map(data.practiceRecords.flatMap((session) => session.questions.flatMap((question, index) => {
    const answer = session.answers[index]
    return question.id && answer ? [[question.id, { session, question, answer }] as const] : []
  })))
  for (const quest of data.dailyQuests) {
    if (!unique(quest.words.map(({ wordId }) => wordId)) || !unique(quest.review.map(({ cardId }) => cardId))
      || quest.words.length > quest.newLimit || quest.words.filter(({ personal }) => personal).length > quest.personalLimit
      || (quest.textbookLimit !== undefined && quest.words.filter(({ personal }) => !personal).length > quest.textbookLimit)
      || quest.review.some(({ cardId, dimension }) => cards.get(cardId)?.userId !== quest.userId
        || cards.get(cardId)?.dimension !== dimension)) throw new Error('每日任务与词条或复习卡片关联不完整。')
  }
  for (const entry of data.rewardEntries) {
    const { kind, evidenceId, day, userId, key } = entry
    if (kind === 'home-purchase' || kind === 'home-upgrade' || kind === 'home-refund') continue
    let matches: boolean
    if (kind === 'new-word') {
      const study = studies.get(evidenceId)
      matches = study?.userId === userId && !!study.completedAt && study.items.some((item) =>
        (item.textbookId ?? study.textbookId) === key[0] && item.unitId === key[1] && item.word.id === key[2] && item.firstLearned)
    } else if (kind === 'meaning-review' || kind === 'spelling-review') {
      const review = logs.get(evidenceId)
      matches = review?.userId === userId && review.cardId === key[1] && key[0] === day
        && kind === `${review.dimension}-review`
    } else if (kind === 'daily-goal' || kind === 'daily-review' || kind === 'streak') {
      const quest = quests.get(evidenceId)
      matches = quest?.userId === userId && quest.day === day && (kind === 'streak' || key[0] === day)
    } else if (kind === 'badge-claim') {
      const badge = badges.get(evidenceId)
      const threshold = badgeReward(key[0])?.legacyThreshold
      matches = badge?.userId === userId && badge.achievementId === key[0]
        && (threshold === undefined || !streakReceipts.has(rewardId(userId, 'streak', [String(threshold)])))
    } else if (kind === 'personal-added') {
      matches = evidenceId === key[0] && data.personalVocabulary.some((item) => item.userId === userId
        && item.normalized === key[0] && item.manuallyAdded)
    } else if (kind === 'unit-practice-day') {
      const test = tests.get(evidenceId)
      matches = !!test && test.userId === userId && isCompletedUnitPractice(test) && key[0] === day
        && !!test.completedAt && Date.parse(test.completedAt) === entry.at
    } else if (kind === 'unit-test') {
      const test = tests.get(evidenceId)
      matches = test?.userId === userId && !!test.completedAt && test.unitId === key[0]
        && (!test.unitTestTask || unitTestTaskPassed(test))
    } else if (kind === 'unit-test-performance') {
      const test = tests.get(evidenceId)
      const base = unitReceipts.get(rewardId(userId, 'unit-test', key))
      matches = !!test && test.userId === userId && test.unitId === key[0] && isFormalUnitTest(test)
        && base?.evidenceId === evidenceId && base.at === entry.at && entry.performance?.total === test.answers.length
        && entry.performance?.correct === test.answers.filter((answer) => answer.correct).length
    } else {
      const saved = answers.get(evidenceId)
      matches = saved?.session.userId === userId && (saved.question.unitId ?? saved.session.unitId) === key[0]
        && saved.question.wordId === key[1] && !saved.answer.skipReason
        && saved.question.kind === (kind === 'meaning-answer' ? 'en-zh' : 'spelling')
    }
    if (!matches) throw new Error('奖励流水与学习事件关联不完整。')
  }
  checkHomeLinks(data.homeStates, data.homeInventory, data.rewardEntries)
}

function parseMetadata(value: unknown, data: BackupData): BackupMetadata {
  if (!isRow(value) || (value.appVersion !== undefined && !text(value.appVersion))
    || !rows(value.textbooks, (book) => text(book.id) && (book.title === undefined || text(book.title))
      && (book.edition === undefined || text(book.edition))
      && (book.catalogSchemaVersion === undefined || (integer(book.catalogSchemaVersion) && book.catalogSchemaVersion > 0)))) {
    throw new Error('备份中的教材清单或应用版本无效。')
  }
  if (value.fsrs !== undefined && (!isRow(value.fsrs) || !text(value.fsrs.schedulerVersion)
    || typeof value.fsrs.retention !== 'number' || value.fsrs.retention <= 0 || value.fsrs.retention >= 1)) {
    throw new Error('备份中的 FSRS 参数格式无效。')
  }
  const metadata = value as unknown as BackupMetadata
  const ids = new Set(metadata.textbooks.map(({ id }) => id))
  if (ids.size !== metadata.textbooks.length || buildBackupMetadata(data, [], false).textbooks.some(({ id }) => !ids.has(id))) {
    throw new Error('备份中的教材清单缺少关联教材或存在重复项。')
  }
  return metadata
}

export function parseBackup(raw: string): { backup: BackupFile; sourceVersion: number } {
  const file: unknown = JSON.parse(raw)
  if (isRow(file) && file.format === personalFileFormat) throw new Error('这是个人生词本文件，请在「学生生词本」中按学生导入。')
  if (!isRow(file) || file.app !== 'junior-english-learning' || !text(file.exportedAt) || !iso(file.exportedAt) || !isRow(file.data)) {
    throw new Error('这不是有效的家庭备份文件。')
  }
  const sourceVersion = file.backupSchemaVersion
  if (!integer(sourceVersion) || sourceVersion < 1 || sourceVersion > currentBackupVersion) {
    throw new Error(`备份版本不受支持。当前支持 V1–V${currentBackupVersion}。`)
  }
  const input = { ...file.data }
  for (const key of ['reviewRecords', 'rewardLedger', 'userBadges', 'appMeta']) {
    const value = input[key]
    if (value !== undefined && (!Array.isArray(value) || value.length)) {
      throw new Error(`备份包含当前版本不能恢复的数据（${key}）。`)
    }
  }
  if (sourceVersion === 1) {
    input.reviewCards ??= []
    input.reviewLogs ??= []
    input.reviewSessions ??= []
  }
  const data: BackupData = {
    familyMembers: arrayOf(input, 'familyMembers', (row) => text(row.id) && text(row.name)
      && ['student', 'parent'].includes(String(row.role)) && ['blue', 'violet', 'green'].includes(String(row.tone))),
    userSettings: arrayOf(input, 'userSettings', (row) => text(row.key) && typeof row.value === 'string'),
    wordProgress: arrayOf(input, 'wordProgress', (row) => scoped(row) && iso(row.firstViewedAt) && integer(row.learningCount)
      && (row.firstLearnedFromPersonal === undefined || typeof row.firstLearnedFromPersonal === 'boolean')
      && (row.firstLearnedAt === undefined || iso(row.firstLearnedAt)) && optionalRatings(row.lastRatings)
      && ['viewed', 'learned', 'pending-practice', 'practice-completed'].includes(String(row.state))),
    studySessions: arrayOf(input, 'studySessions', validStudySession),
    practiceRecords: arrayOf(input, 'practiceRecords', validAssessment),
    reviewCards: arrayOf(input, 'reviewCards', (row) => text(row.id) && scoped(row) && dimension(row.dimension)
      && timestamp(row.dueAt) && timestamp(row.updatedAt) && row.schedulerVersion === reviewSettings.schedulerVersion && validMemory(row.memory)),
    reviewLogs: arrayOf(input, 'reviewLogs', validReviewLog),
    reviewSessions: arrayOf(input, 'reviewSessions', validReviewSession),
    personalVocabulary: sourceVersion < 3 && input.personalVocabulary === undefined
      ? [] : arrayOf(input, 'personalVocabulary', validPersonalEntry),
    rewardEntries: sourceVersion < 4 && input.rewardEntries === undefined ? [] : arrayOf(input, 'rewardEntries', validReward),
    dailyQuests: sourceVersion < 4 && input.dailyQuests === undefined ? [] : arrayOf(input, 'dailyQuests', validQuest),
    rewardAchievements: sourceVersion < 4 && input.rewardAchievements === undefined
      ? [] : arrayOf(input, 'rewardAchievements', validAchievement),
    homeStates: sourceVersion < 5 && input.homeStates === undefined ? [] : arrayOf(input, 'homeStates', validHomeState),
    homeInventory: sourceVersion < 5 && input.homeInventory === undefined ? [] : arrayOf(input, 'homeInventory', validHomeInventory),
    homePets: sourceVersion < 6 && input.homePets === undefined ? [] : arrayOf(input, 'homePets', validHomePet),
    textbookOverrides: sourceVersion < 8 && input.textbookOverrides === undefined ? [] : arrayOf(input, 'textbookOverrides', validTextbookOverride),
  }
  const savedSummary = summarizeBackup(data)
  const suppliedSummary = file.summary
  if (sourceVersion >= 9 && (!isRow(suppliedSummary)
    || Object.entries(savedSummary).some(([key, count]) => suppliedSummary[key] !== count))) {
    throw new Error('备份摘要与文件中的记录数量不一致。')
  }
  data.userSettings = data.userSettings.filter(portableSetting)
  checkLinks(data)
  data.familyMembers = withDefaultFamily(data.familyMembers)
  const metadata = sourceVersion >= 9 ? parseMetadata(file.metadata, data) : buildBackupMetadata(data, [], false)
  return { sourceVersion, backup: { app: file.app, backupSchemaVersion: currentBackupVersion, exportedAt: file.exportedAt,
    metadata, summary: summarizeBackup(data), data } }
}
