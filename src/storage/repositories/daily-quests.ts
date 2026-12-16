import { liveQuery } from 'dexie'
import { newPersonalWords, selectNewWords } from '../../services/learning/new-words'
import { questId, questProgress, rewardDay, rewardWordKey } from '../../services/rewards/rules'
import { dailyReviewLimits } from '../../services/rewards/config'
import type { StudyWord } from '../../types/learning'
import type { DailyQuest, QuestWord } from '../../types/rewards'
import type { ReviewDimension } from '../../types/review'
import type { Unit } from '../../types/textbook'
import { db } from '../db'
import { dailyLearnedWords, readRewardSettings, rewardsForDay, rewardWriteTables, settleDailyRewards } from './rewards'
import { readDailyReviewWork } from './daily-review'

interface DueItem { id: string; dimension: ReviewDimension; dueAt: number }

function studyReference(item: StudyWord, textbookId: string): QuestWord {
  return {
    textbookId: item.textbookId ?? textbookId, unitId: item.unitId, wordId: item.word.id,
    title: item.unitTitle, personal: !!item.personal,
  }
}

const identity = (item: Parameters<typeof rewardWordKey>[0]) => JSON.stringify(rewardWordKey(item))
const dailyUnitKey = (userId: string, day: string, textbookId: string) => `dailyQuestUnit:${JSON.stringify([userId, day, textbookId])}`

export function watchDailyQuestUnit(userId: string, day: string, textbookId: string) {
  return liveQuery(() => db.settings.get(dailyUnitKey(userId, day, textbookId)))
}

export function readDailyUnitPlan(userId: string, textbookId: string, day: string) {
  return db.transaction('r', [db.settings, ...rewardWriteTables], async () => {
    const [selection, quest, entries, progress] = await Promise.all([
      db.settings.get(dailyUnitKey(userId, day, textbookId)), db.dailyQuests.get(questId(userId, day)),
      rewardsForDay(userId, day), db.wordProgress.where('[userId+textbookId]').equals([userId, textbookId]).toArray(),
    ])
    const learned = await dailyLearnedWords(userId, day, entries, progress)
    return { unitId: selection?.value ?? '', quest, goalCompleted: entries.some(({ kind }) => kind === 'daily-goal'), progress, learned }
  })
}

export function saveDailyQuestUnit(userId: string, textbookId: string, day: string, unit?: Unit) {
  return db.transaction('rw', [db.settings, ...rewardWriteTables], async () => {
    const now = Date.now()
    if (day !== rewardDay(new Date(now))) throw new Error('日期已变更，请刷新后再设置。')
    const entries = await rewardsForDay(userId, day)
    if (entries.some(({ kind }) => kind === 'daily-goal')) throw new Error('该学生今天已打卡，今日任务已结算。')
    const key = dailyUnitKey(userId, day, textbookId)
    if (!unit) {
      await db.settings.delete(key)
      return
    }
    const progress = await db.wordProgress.where('[userId+textbookId]').equals([userId, textbookId]).toArray()
    const quest = await db.dailyQuests.get(questId(userId, day))
    const learned = await dailyLearnedWords(userId, day, entries, progress)
    const pending = quest?.words.filter((word) => !word.personal && !learned.has(identity(word))) ?? []
    if (quest?.textbookId === textbookId && !pending.length) {
      throw new Error('今天没有待替换的教材新词。')
    }
    const kept = quest?.words.filter((word) => word.personal || learned.has(identity(word))) ?? []
    const reserved = new Set(kept.map(({ wordId }) => wordId))
    const candidates = selectableUnitWords(unit, progress, learned).filter(({ word }) => !reserved.has(word.id))
    if (!candidates.length) throw new Error('这个单元没有可安排的新词，请选择其他单元。')
    if (quest?.textbookId === textbookId) {
      const words = [...kept, ...candidates.slice(0, pending.length).map((item) => studyReference(item, textbookId))]
      const updated = { ...quest, words, preferredUnitId: unit.id }
      await db.dailyQuests.put(updated)
      await settleDailyRewards(userId, now, { quest: updated, entries, learned })
    }
    await db.settings.put({ key, value: unit.id })
  })
}

export function selectableUnitWords(unit: Unit, progress: Parameters<typeof selectNewWords>[1], learned: ReadonlySet<string>) {
  return selectNewWords([unit], progress.filter((word) => !learned.has(identity(word))), unit.words.length)
}

export function prepareDailyQuest(
  userId: string, textbookId: string, units: Unit[], personal: StudyWord[], due: DueItem[], now = Date.now(),
) {
  const day = rewardDay(new Date(now))
  const id = questId(userId, day)
  return db.transaction('rw', [db.settings, ...rewardWriteTables], async () => {
    const [existing, progress, credited, settings, active, selection] = await Promise.all([
      db.dailyQuests.get(id), db.wordProgress.where('userId').equals(userId).toArray(),
      rewardsForDay(userId, day), readRewardSettings(userId),
      db.studySessions.where('[userId+textbookId+status]').equals([userId, textbookId, 'active'])
        .filter((session) => session.mode !== 'overview' && !session.unitId && !session.dailyAssignment).first(),
      db.settings.get(dailyUnitKey(userId, day, textbookId)),
    ])
    const ready = due.filter(({ dueAt, dimension }) => dueAt <= now && dimension === 'spelling')
    const reviewLimit = dailyReviewLimits(settings.dailyGoal, settings.reviewLimitOverride).max
    const review = existing?.review ?? ready.slice(0, reviewLimit)
      .map(({ id: cardId, dimension }) => ({ cardId, dimension }))
    const carry = Math.max(0, ready.length - reviewLimit)
    const baseLimit = Math.max(0, settings.dailyGoal - carry)
    const pressure = existing?.pressure ?? (baseLimit === 0 ? 'very-high' : carry ? 'high' : 'normal')
    const textbookLimit = existing ? existing.textbookLimit : settings.separateNewWordGoals ? baseLimit : undefined
    const personalLimit = existing?.personalLimit ?? (pressure !== 'normal' ? 0
      : textbookLimit === undefined ? Math.min(settings.personalLimit, baseLimit) : settings.personalLimit)
    const newLimit = existing?.newLimit ?? (textbookLimit === undefined ? baseLimit : textbookLimit + personalLimit)
    const textbookProgress = progress.filter((item) => item.textbookId === textbookId)
    const learned = await dailyLearnedWords(userId, day, credited, progress)
    const locked = credited.some(({ kind }) => kind === 'daily-goal')
    const selectedUnit = units.find(({ id }) => id === selection?.value)
    const preferredUnitId = locked
      ? (existing?.textbookId === textbookId ? existing.preferredUnitId : undefined) : selectedUnit?.id
    const changed = !!existing && !locked && existing.preferredUnitId !== preferredUnitId
    const replacing = changed && existing?.textbookId === textbookId
    const personalAvailable = new Set(personal.map((item) => identity(studyReference(item, textbookId))))
    const kept = existing?.words.filter((word) => learned.has(identity(word))
      || (word.personal ? personalAvailable.has(identity(word)) : word.textbookId === textbookId
        && (!changed || (!!preferredUnitId && word.unitId === preferredUnitId)))) ?? []
    const rebuild = !existing || existing.textbookId !== textbookId || kept.length !== existing.words.length
    let quest: DailyQuest
    if (existing && ((!rebuild && !changed) || (locked && existing.textbookId === textbookId))) {
      quest = existing
    } else {
      const assigned = new Set(kept.map(({ wordId }) => wordId))
      const words = [...kept]
      const textbookQuota = existing && replacing && preferredUnitId
        ? existing.words.filter(({ personal }) => !personal).length : (textbookLimit ?? newLimit)
      let textbookRoom = textbookQuota - kept.filter(({ personal }) => !personal).length
      function append(candidates: StudyWord[], personalRoom: number) {
        for (const item of candidates) {
          if (words.length >= newLimit) break
          if (assigned.has(item.word.id) || (item.personal && personalRoom <= 0)) continue
          if (!item.personal && textbookRoom <= 0) continue
          words.push(studyReference(item, textbookId))
          assigned.add(item.word.id)
          if (item.personal) personalRoom--
          else textbookRoom--
        }
      }
      const personalRoom = () => personalLimit - words.filter(({ personal }) => personal).length
      const alreadyLearned = new Set(progress.filter(({ firstLearnedAt }) => firstLearnedAt).map((word) => JSON.stringify(rewardWordKey(word))))
      const resumable = active?.items.filter((item) => {
        const key = identity(studyReference(item, textbookId))
        return (learned.has(key) || !alreadyLearned.has(key)) && (!item.personal || personalAvailable.has(key))
      }) ?? []
      if (preferredUnitId && selectedUnit) {
        append(selectableUnitWords(selectedUnit, textbookProgress, learned), 0)
        if (!replacing) append(newPersonalWords(personal, progress), personalRoom())
      } else {
        if (!changed) append(resumable, personalRoom())
        const next = selectNewWords(units, textbookProgress, newLimit + assigned.size)
        const currentUnitId = next.find(({ word }) => !assigned.has(word.id))?.unitId
        append(next.filter((item) => item.unitId === currentUnitId), 0)
        append(newPersonalWords(personal, progress), personalRoom())
        append(next, 0)
      }
      quest = {
        id, userId, day, textbookId, createdAt: existing?.createdAt ?? now, pressure, newLimit, personalLimit, words, review,
        spellingPlan: existing ? existing.spellingPlan : true,
        ...(textbookLimit === undefined ? {} : { textbookLimit }),
        ...(preferredUnitId ? { preferredUnitId } : {}),
      }
      await db.dailyQuests.put(quest)
    }
    const yesterday = new Date(now)
    yesterday.setHours(0, 0, 0, -1)
    const priorDay = rewardDay(yesterday)
    const priorEntries = await rewardsForDay(userId, priorDay)
    const reviewReward = priorEntries.find(({ kind }) => kind === 'daily-review')
    if (reviewReward && !priorEntries.some(({ kind }) => kind === 'daily-goal')) {
      const priorQuest = await db.dailyQuests.get(questId(userId, priorDay))
      if (priorQuest && !priorQuest.spellingPlan) {
        const priorLearned = await dailyLearnedWords(userId, priorDay, priorEntries, progress)
        const wordKeys = new Set(priorQuest.words.map(identity))
        const at = progress.reduce((last, word) => {
          const first = Date.parse(word.firstLearnedAt ?? '')
          if (!Number.isFinite(first) || rewardDay(new Date(first)) !== priorDay || !wordKeys.has(identity(word))) return last
          return Math.max(last, first)
        }, reviewReward.at)
        await settleDailyRewards(userId, at, { quest: priorQuest, entries: priorEntries, learned: priorLearned })
      }
    }
    await settleDailyRewards(userId, now, { quest, entries: credited, learned })
    const entries = await rewardsForDay(userId, day)
    return {
      quest, progress: questProgress(quest, entries, learned),
      reviewWork: quest.spellingPlan ? await readDailyReviewWork(quest, learned, now) : undefined,
      goalCompleted: entries.some(({ kind }) => kind === 'daily-goal'),
    }
  })
}

export function materializeDailyWords(quest: DailyQuest, units: Unit[], personal: StudyWord[], learned: { wordId: string; unitId: string }[]) {
  const learnedIds = new Set(learned.map(({ wordId, unitId }) => JSON.stringify([unitId, wordId])))
  const personalWords = new Map(personal.map((item) => [identity(studyReference(item, quest.textbookId)), item]))
  const textbookUnits = new Map(units.map((unit) => [unit.id, unit]))
  return [...quest.words].sort((a, b) => Number(a.personal) - Number(b.personal)).flatMap<StudyWord>((ref) => {
    if (learnedIds.has(JSON.stringify([ref.unitId, ref.wordId]))) return []
    if (ref.personal) {
      const item = personalWords.get(identity(ref))
      return item ? [item] : []
    }
    if (ref.textbookId !== quest.textbookId) return []
    const unit = textbookUnits.get(ref.unitId)
    const word = unit?.words.find(({ id }) => id === ref.wordId)
    return unit && word ? [{ unitId: unit.id, unitTitle: unit.title, word }] : []
  })
}
