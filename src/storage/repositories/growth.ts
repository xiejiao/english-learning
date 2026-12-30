import { achievements } from '../../services/rewards/config'
import { badgeReceipt, badgeReward } from '../../services/rewards/badges'
import { checkInStreak, completedCheckInDays, freezeStartKey, monthlyCheckInProgress } from '../../services/rewards/check-in-calendar'
import { achievementId, rewardDay, rewardTotals, studyStreak, xpLevel } from '../../services/rewards/rules'
import { hasStudiedWord, studyWordKey } from '../../services/learning/new-words'
import { countCrossDaySpelling, masteredWords } from '../../services/learning/mastery'
import type { BookVocabulary } from '../../services/textbook/personal-vocabulary'
import { db } from '../db'
import { allRewards, creditBadgeCoins } from './rewards'

export function readGrowth(userId: string, books: BookVocabulary[], now = Date.now()) {
  return db.transaction('rw', [
    db.rewardEntries, db.rewardAchievements, db.settings, db.studySessions, db.assessments,
    db.reviewCards, db.reviewLogs, db.reviewSessions, db.personalVocabulary, db.wordProgress,
  ], async () => {
    const [entries, saved, studies, assessments, cards, logs, personal, progress] = await Promise.all([
      allRewards(userId), db.rewardAchievements.where('userId').equals(userId).toArray(),
      db.studySessions.where('userId').equals(userId).toArray(), db.assessments.where('userId').equals(userId).toArray(),
      db.reviewCards.where('userId').equals(userId).toArray(), db.reviewLogs.where('userId').equals(userId).toArray(),
      db.personalVocabulary.where('userId').equals(userId).toArray(),
      db.wordProgress.where('userId').equals(userId).toArray(),
    ])
    const day = rewardDay(new Date(now))
    const key = freezeStartKey(userId)
    const setting = await db.settings.get(key)
    const freezeStart = setting?.value ?? day
    if (!setting) await db.settings.put({ key, value: freezeStart })
    const streak = checkInStreak(entries, day, freezeStart).streak
    const mastered = masteredWords(assessments, logs, cards, progress)
    const spellingSessionIds = [...new Set(logs.filter(({ source, correct }) =>
      source === 'objective-spelling' && correct === true).map(({ sessionId }) => sessionId))]
    const reviewSessions = await db.reviewSessions.bulkGet(spellingSessionIds)
    const eligibleSessionIds = new Set(reviewSessions.flatMap((session) =>
      session?.userId === userId && !session.isDemo ? [session.id] : []))
    const finished = new Set(studies.filter(({ status, isDemo }) => status === 'completed' && !isDemo)
      .flatMap(({ items }) => items.filter(hasStudiedWord).map(({ unitId, word }) => studyWordKey(unitId, word.id))))
    const units = books.filter(({ textbook }) => !textbook.isDemo).flatMap(({ units }) => units).filter((unit) => {
      const words = unit.words.filter(({ meanings }) => meanings.some(({ zh }) => zh.trim()))
      return words.length && words.every(({ id }) => finished.has(studyWordKey(unit.id, id)))
    })
    const metrics = {
      learned: finished.size, spelling: mastered.spelling.size, both: mastered.both.size,
      crossDaySpelling: countCrossDaySpelling(logs, progress, eligibleSessionIds),
      units: units.length, streak: studyStreak(entries, day).longest,
      reviews: new Set(logs.map(({ cardId, reviewedAt }) => JSON.stringify([cardId, rewardDay(new Date(reviewedAt))]))).size,
      personal: personal.filter(({ manuallyAdded, reference }) => manuallyAdded && mastered.both.has(studyWordKey(reference.unitId, reference.wordId))).length,
    }
    const unlocked = new Map(saved.map((item) => [item.achievementId, item.unlockedAt]))
    for (const definition of achievements) {
      if (!unlocked.has(definition.id) && metrics[definition.metric] >= definition.threshold) {
        await db.rewardAchievements.add({
          id: achievementId(userId, definition.id), userId, achievementId: definition.id, unlockedAt: now,
        })
        unlocked.set(definition.id, now)
      }
    }
    const { exp, coins } = rewardTotals(entries)
    const completedDays = completedCheckInDays(entries, day)
    const currentMonth = day.slice(0, 7)
    const months = [...new Set([currentMonth, ...completedDays.map((date) => date.slice(0, 7))])].sort().reverse()
    const monthlyBadges = []
    for (const month of months) {
      const monthly = monthlyCheckInProgress(completedDays, month)
      if (month !== currentMonth && !monthly.unlockedDay) continue
      if (monthly.unlockedDay && !unlocked.has(monthly.id)) {
        const unlockedAt = entries.find(({ kind, day }) => kind === 'daily-goal' && day === monthly.unlockedDay)?.at ?? now
        await db.rewardAchievements.add({
          id: achievementId(userId, monthly.id), userId, achievementId: monthly.id, unlockedAt,
        })
        unlocked.set(monthly.id, unlockedAt)
      }
      monthlyBadges.push({
        id: monthly.id, icon: monthly.icon, title: month === currentMonth ? monthly.title : `${monthly.title}（${month}）`,
        description: `累计达标 ${Math.min(monthly.count, monthly.threshold)}/${monthly.threshold} 天`,
      })
    }
    const badges = [...achievements, ...monthlyBadges].map((badge) => {
      const { id, icon, title, description } = badge
      const receipt = badgeReceipt(entries, id)
      const crossDayProgress = 'metric' in badge && badge.metric === 'crossDaySpelling'
        ? { current: Math.min(metrics.crossDaySpelling, badge.threshold), total: badge.threshold } : undefined
      return { id, icon, title, description, crossDayProgress, unlocked: unlocked.has(id) || !!receipt,
        coins: badgeReward(id)?.coins ?? 0, claimed: !!receipt }
    })
    const level = xpLevel(exp)
    const seenKey = `rewardSeenLevel:${userId}`
    const seen = Number((await db.settings.get(seenKey))?.value) || 1
    if (level.level > seen) await db.settings.put({ key: seenKey, value: String(level.level) })
    return {
      exp, coins, level, leveledUp: level.level > seen, streak,
      badges,
    }
  })
}

export function claimGrowthBadge(userId: string, badgeId: string) {
  return db.transaction('rw', [db.rewardAchievements, db.rewardEntries], async () => {
    const reward = badgeReward(badgeId)
    if (!reward?.coins) throw new Error('这枚勋章没有可领取的金币。')
    const entries = await allRewards(userId)
    if (badgeReceipt(entries, badgeId)) return
    const unlocked = await db.rewardAchievements.get(achievementId(userId, badgeId))
    if (!unlocked || unlocked.userId !== userId || unlocked.achievementId !== badgeId) throw new Error('这枚勋章还没有解锁。')
    await creditBadgeCoins(userId, badgeId, reward.coins, Date.now())
  })
}
