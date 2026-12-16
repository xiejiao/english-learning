import type { RecallRatings, SelfRating, StudyMode, StudySession, StudyWord, WordProgress } from '../../types/learning'
import type { Unit } from '../../types/textbook'
import { rewardDay } from '../rewards/rules'

export const DAILY_NEW_WORD_GOAL = 10
export const DEFAULT_PERSONAL_DAILY_LIMIT = 3

export function isDailyWordGoal(value: number) {
  return Number.isSafeInteger(value) && value > 0
}

export function localStudyDay(date = new Date()) {
  return rewardDay(date)
}

export function firstStudyDay(entry: WordProgress) {
  if (!entry.firstLearnedAt) return undefined
  const saved = entry.firstLearnedDay?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  return saved ? `${saved[1]}-${saved[2].padStart(2, '0')}-${saved[3].padStart(2, '0')}` : localStudyDay(new Date(entry.firstLearnedAt))
}

export function studyWordKey(unitId: string, wordId: string) {
  return JSON.stringify([unitId, wordId])
}

export function isPersonalDailyLimit(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}

export function isSuggestedStudyMinutes(value: number) {
  return Number.isInteger(value) && value > 0 && value <= 1440
}

export function remembersBoth(ratings?: RecallRatings) {
  return ratings?.meaning === 'remembered' && ratings.spelling === 'remembered'
}

export function newPersonalWords(words: StudyWord[], progress: WordProgress[]) {
  const learned = new Set(progress.filter((entry) => entry.firstLearnedAt).map((entry) => studyWordKey(entry.unitId, entry.wordId)))
  return words.filter((item) => !learned.has(studyWordKey(item.unitId, item.word.id)))
}

export function hasStudyRating(item: StudyWord) {
  return Boolean(item.rating || item.ratings?.meaning || item.ratings?.spelling)
}

export function hasStudiedWord(item: StudyWord) {
  return !!item.studiedAt || hasStudyRating(item)
}

export function activeStudyFor(
  sessions: StudySession[], mode: StudyMode, unitId?: string, assignment?: StudySession['dailyAssignment'],
) {
  if (mode === 'overview') return sessions.find((session) => session.mode === 'overview' && session.unitId === unitId)
  const active = sessions.filter((session) => session.mode !== 'overview')
  if (assignment) return active.find(({ dailyAssignment }) =>
    dailyAssignment?.day === assignment.day && dailyAssignment.unitId === assignment.unitId
    && dailyAssignment.planKey === assignment.planKey)
  if (unitId) {
    const matching = active.find((session) => session.unitId === unitId)
      ?? active.filter((session) => session.dailyAssignment?.unitId === unitId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (matching) return matching
  }
  return active.find((session) => !session.dailyAssignment)
}

export function needsStudyPractice(ratings?: RecallRatings, legacyRating?: SelfRating) {
  return ratings?.meaning === 'forgotten' || ratings?.spelling === 'forgotten'
    || (legacyRating === 'forgotten' && (!ratings?.meaning || !ratings?.spelling))
}

export function nextStudyPosition(session: StudySession) {
  const next = session.position + 1
  if (next < session.items.length) return next
  if (session.mode === 'overview') return undefined

  const pending = session.items.findIndex((item, index) => index < session.position && !hasStudiedWord(item))
  return pending === -1 ? undefined : pending
}

export function overviewViewedCount(session: StudySession) {
  return Math.min(session.items.length, (session.furthestPosition ?? session.position) + 1)
}

export function selectUnitOverview(unit: Unit): StudyWord[] {
  return unit.words.filter((word) => word?.id && word.word?.trim())
    .map((word) => ({ unitId: unit.id, unitTitle: unit.title, word }))
}

export function selectNewWords(units: Unit[], progress: WordProgress[], limit: number): StudyWord[] {
  if (limit <= 0) return []
  const seen = new Set(progress.filter((entry) => entry.firstLearnedAt)
    .map((entry) => studyWordKey(entry.unitId, entry.wordId)))
  const items: StudyWord[] = []
  const included = new Set<string>()

  for (const unit of units) {
    for (const word of unit.words) {
      if (!word?.id || !word.word?.trim() || !word.meanings?.some((meaning) => meaning?.zh?.trim())) continue
      const key = studyWordKey(unit.id, word.id)
      if (seen.has(key) || included.has(word.id)) continue
      seen.add(key)
      included.add(word.id)
      items.push({ unitId: unit.id, unitTitle: unit.title, word })
      if (items.length >= limit) return items
    }
  }

  return items
}
