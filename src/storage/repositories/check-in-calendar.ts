import { liveQuery } from 'dexie'
import { scoreAssessment } from '../../services/assessment/session'
import { badgeReceipt } from '../../services/rewards/badges'
import {
  checkInMilestones, checkInMonthDays, checkInStreak, completedCheckInDays,
  freezeStartKey, monthlyCheckInProgress, shiftCheckInDay,
} from '../../services/rewards/check-in-calendar'
import { questId, questProgress, rewardDay, rewardWordKey } from '../../services/rewards/rules'
import { isFormalUnitTest } from '../../services/rewards/unit-test'
import type { AssessmentSession } from '../../types/assessment'
import type { DailyQuest, RewardEntry } from '../../types/rewards'
import { db } from '../db'
import { allRewards, dailyLearnedWords } from './rewards'

type CheckInStatus = 'complete' | 'partial' | 'missed' | 'frozen' | 'today' | 'empty' | 'future'

function newestScore(sessions: AssessmentSession[]) {
  const latest = sessions.reduce<AssessmentSession | undefined>((result, session) =>
    !result || (session.completedAt ?? '') > (result.completedAt ?? '') ? session : result, undefined)
  if (!latest) return
  const { correct, submitted, percent } = scoreAssessment(latest)
  return { correct, submitted, percent, unitTitle: latest.unitTitle }
}

export function readCheckInMonth(userId: string, month: string, today: string) {
  const { leading, dates } = checkInMonthDays(month)
  return db.transaction('r', [db.settings, db.dailyQuests, db.rewardEntries, db.wordProgress, db.studySessions, db.assessments], async () => {
    const [setting, quests, entries, progress, studies, assessments] = await Promise.all([
      db.settings.get(freezeStartKey(userId)), db.dailyQuests.bulkGet(dates.map((day) => questId(userId, day))),
      allRewards(userId), db.wordProgress.where('userId').equals(userId).toArray(),
      db.studySessions.where('userId').equals(userId).toArray(),
      db.assessments.where('userId').equals(userId).filter((session) =>
        !!session.completedAt && !session.isDemo && (session.scopeType === 'today' || isFormalUnitTest(session))).toArray(),
    ])
    const protection = checkInStreak(entries, today, setting?.value)
    const completedDays = completedCheckInDays(entries, today)
    const milestones = checkInMilestones(entries, completedDays, today)
    const monthly = monthlyCheckInProgress(completedDays, month)
    const monthlyReceipt = badgeReceipt(entries, monthly.id)
    const firstWeek = milestones.earned.find(({ threshold }) => threshold === 7)
    const firstWeekStart = firstWeek && shiftCheckInDay(firstWeek.day, -6)
    const byDay = new Map<string, RewardEntry[]>()
    for (const entry of entries) {
      if (!entry.day.startsWith(month)) continue
      const group = byDay.get(entry.day) ?? []
      group.push(entry)
      byDay.set(entry.day, group)
    }
    const words = new Map(progress.map((item) => [JSON.stringify(rewardWordKey(item)), item]))
    const assessmentsByDay = new Map<string, AssessmentSession[]>()
    for (const assessment of assessments) {
      if (!assessment.completedAt) continue
      const day = rewardDay(new Date(assessment.completedAt))
      if (!day.startsWith(month) || day > today) continue
      const group = assessmentsByDay.get(day) ?? []
      group.push(assessment)
      assessmentsByDay.set(day, group)
    }

    function readProgress(day: string, quest: DailyQuest, earned: RewardEntry[]) {
      const assigned = quest.words.map((word) => words.get(JSON.stringify(rewardWordKey(word))))
        .filter((word) => word !== undefined)
      return dailyLearnedWords(userId, day, earned, assigned, studies).then((learned) => questProgress(quest, earned, learned))
    }

    const days = await Promise.all(dates.map(async (day, index) => {
      const quest = quests[index]
      const earned = byDay.get(day) ?? []
      const checkedIn = earned.some(({ kind }) => kind === 'daily-goal')
      const plan = quest && day <= today ? await readProgress(day, quest, earned) : undefined
      const totals = quest && {
        newWords: quest.words.length, meaning: quest.review.filter(({ dimension }) => dimension === 'meaning').length,
        spelling: quest.review.filter(({ dimension }) => dimension === 'spelling').length,
      }
      const didWork = plan && (plan.textbook + plan.personal + plan.meaning + plan.spelling > 0)
      const assigned = totals && (totals.newWords + totals.meaning + totals.spelling > 0)
      let status: CheckInStatus = 'empty'
      if (day > today) status = 'future'
      else if (checkedIn) status = 'complete'
      else if (protection.frozen.has(day)) status = 'frozen'
      else if (didWork) status = 'partial'
      else if (day === today) status = 'today'
      else if (assigned || (protection.trackedFrom && day >= protection.trackedFrom)) status = 'missed'

      const sessions = assessmentsByDay.get(day) ?? []
      const milestone = milestones.earned.find((item) => item.day === day)
      return {
        day, status,
        tasks: plan && totals ? { newWords: plan.textbook + plan.personal, meaning: plan.meaning, spelling: plan.spelling, totals } : undefined,
        practice: newestScore(sessions.filter(({ scopeType }) => scopeType === 'today')),
        test: newestScore(sessions.filter(isFormalUnitTest)),
        golden: checkedIn && !!firstWeek && !!firstWeekStart && day >= firstWeekStart && day <= firstWeek.day,
        goldenEnd: firstWeek?.day === day,
        milestone,
        monthlyBadge: monthly.unlockedDay === day
          ? { coins: monthlyReceipt?.coins, claimableCoins: monthlyReceipt ? undefined : monthly.coins } : undefined,
      }
    }))
    return { leading, days, streak: protection.streak, remaining: protection.remaining, monthly, projected: milestones.projected }
  })
}

export function watchCheckInMonth(userId: string, month: string, today: string) {
  return liveQuery(() => readCheckInMonth(userId, month, today))
}
