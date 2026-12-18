import Dexie, { liveQuery, type Transaction } from 'dexie'
import { defaultReviewPolicy, explorationDailyLimit, rewardRules, streakCoins, streakMilestoneBadges, unitTestRewardPolicy } from '../../services/rewards/config'
import { achievementId, questId, questProgress, rewardDay, rewardId, rewardTotals, rewardWordKey, studyStreak } from '../../services/rewards/rules'
import { isFormalUnitTest, unitTestPerformance } from '../../services/rewards/unit-test'
import { DAILY_NEW_WORD_GOAL, DEFAULT_PERSONAL_DAILY_LIMIT, firstStudyDay, isDailyWordGoal, isPersonalDailyLimit, isSuggestedStudyMinutes } from '../../services/learning/new-words'
import type { AssessmentSession } from '../../types/assessment'
import type { StudySession, WordProgress } from '../../types/learning'
import type { ReviewLog } from '../../types/review'
import type { CoinExpenseKind, DailyQuest, EarnedRewardKind, ReviewPolicy, RewardEntry, RewardKind, UnitTestRewardResult } from '../../types/rewards'
import { db } from '../db'
import { readDailyReviewWork } from './daily-review'

export const rewardWriteTables = [db.rewardEntries, db.dailyQuests, db.wordProgress, db.studySessions, db.reviewCards, db.reviewLogs]

export function rewardsForDay(userId: string, day: string) {
  return db.rewardEntries.where('[userId+day]').equals([userId, day]).toArray()
}

export function allRewards(userId: string) {
  return db.rewardEntries.where('userId').equals(userId).toArray()
}

const resultKinds = {
  study: ['new-word'],
  practice: ['meaning-answer', 'spelling-answer', 'unit-test', 'unit-test-performance'],
  review: ['meaning-review', 'spelling-review'],
} satisfies Record<string, EarnedRewardKind[]>

export type ResultRewardScope = keyof typeof resultKinds

export async function readResultRewards(userId: string, scope: ResultRewardScope, evidenceIds: readonly string[]) {
  const evidence = new Set(evidenceIds)
  const kinds = new Set<RewardKind>(resultKinds[scope])
  const entries = await db.rewardEntries.where('userId').equals(userId)
    .filter((entry) => kinds.has(entry.kind) && evidence.has(entry.evidenceId)).toArray()
  return {
    ...rewardTotals(entries),
    unitBaseCoins: entries.find(({ kind }) => kind === 'unit-test')?.coins ?? 0,
    unitPerformance: entries.find(({ kind }) => kind === 'unit-test-performance'),
  }
}

export function readCoinLedger(userId: string, now = new Date()) {
  return db.transaction('r', db.rewardEntries, db.assessments, async () => {
    const today = rewardDay(now)
    const entries = (await allRewards(userId)).filter(({ coins }) => coins !== 0)
    const testIds = [...new Set(entries.filter(({ kind }) => kind === 'unit-test' || kind === 'unit-test-performance').map(({ evidenceId }) => evidenceId))]
    const tests = new Map((await db.assessments.bulkGet(testIds)).flatMap((test) => test?.userId === userId ? [[test.id, test.unitTitle] as const] : []))
    let receivedToday = 0
    let spentToday = 0
    for (const entry of entries) {
      if (entry.day !== today) continue
      if (entry.coins > 0) receivedToday += entry.coins
      else spentToday -= entry.coins
    }
    return { balance: rewardTotals(entries).coins, receivedToday, spentToday,
      entries: entries.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).map((entry) => ({ ...entry, unitTitle: tests.get(entry.evidenceId) })) }
  })
}

export function watchCoinLedger(userId: string) {
  return liveQuery(() => readCoinLedger(userId))
}

export function watchCoinEntries(userId: string) {
  return liveQuery(() => db.rewardEntries.where('userId').equals(userId).filter(({ coins }) => coins !== 0).toArray())
}

type CoinCreditListener = (entry: RewardEntry, balance: number) => void
const coinCreditListeners = new Map<string, Set<CoinCreditListener>>()
const pendingCoinNotices = new WeakMap<Transaction, (() => void)[]>()

export function onCoinCredit(userId: string, listener: CoinCreditListener) {
  const listeners = coinCreditListeners.get(userId) ?? new Set<CoinCreditListener>()
  coinCreditListeners.set(userId, listeners)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) coinCreditListeners.delete(userId)
  }
}

async function notifyCoinCredit(entry: RewardEntry) {
  const listeners = coinCreditListeners.get(entry.userId)
  if (entry.coins <= 0 || !listeners?.size) return
  let transaction: Transaction | undefined = Dexie.currentTransaction
  while (transaction?.parent) transaction = transaction.parent
  const { coins: balance } = rewardTotals(await allRewards(entry.userId))
  const notify = () => { for (const listener of listeners) listener(entry, balance) }
  if (!transaction) {
    notify()
    return
  }
  const pending = pendingCoinNotices.get(transaction)
  if (pending) pending.push(notify)
  else {
    const notices = [notify]
    pendingCoinNotices.set(transaction, notices)
    // Display only committed credits, in the same order they were written.
    transaction.on('complete', () => { for (const notice of notices) notice() })
  }
}

async function recordReward(
  userId: string, kind: RewardKind, key: string[], evidenceId: string, at: number,
  value: { exp: number; coins: number }, performance?: UnitTestRewardResult,
) {
  const id = rewardId(userId, kind, key)
  if (await db.rewardEntries.get(id)) return false
  const entry: RewardEntry = { id, userId, kind, key, evidenceId, at, day: rewardDay(new Date(at)), ...value,
    ...(performance ? { performance } : {}) }
  await db.rewardEntries.add(entry)
  await notifyCoinCredit(entry)
  return true
}

function award(userId: string, kind: EarnedRewardKind, key: string[], evidenceId: string, at: number, value = rewardRules[kind]) {
  return recordReward(userId, kind, key, evidenceId, at, value)
}

// Called inside the claim transaction after verifying the unlocked badge and any prior payout.
export function creditBadgeCoins(userId: string, badgeId: string, coins: number, at: number) {
  return recordReward(userId, 'badge-claim', [badgeId], achievementId(userId, badgeId), at, { exp: 0, coins })
}

export function findCoinExpense(userId: string, kind: CoinExpenseKind, requestId: string) {
  return db.rewardEntries.get(rewardId(userId, kind, [requestId]))
}

// Called in the caller's transaction together with the resulting inventory or home change.
export async function spendCoins(userId: string, kind: CoinExpenseKind, requestId: string, itemId: string, amount: number) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('这项消费的价格无效。')
  if (await findCoinExpense(userId, kind, requestId)) throw new Error('这笔消费已经结算。')
  const { coins } = rewardTotals(await allRewards(userId))
  if (coins < amount) throw new Error('金币不足，可以通过学习任务获得金币。')
  await recordReward(userId, kind, [requestId], itemId, Date.now(), { exp: 0, coins: -amount })
}

// The caller removes the returned item in the same transaction.
export async function refundPurchaseCoins(userId: string, itemId: string, purchaseId: string) {
  const purchase = await findCoinExpense(userId, 'home-purchase', purchaseId)
  if (!purchase || purchase.evidenceId !== itemId || !Number.isSafeInteger(purchase.coins) || purchase.coins >= 0) {
    throw new Error('找不到这件物品的购买记录。')
  }
  return recordReward(userId, 'home-refund', [purchaseId], itemId, Date.now(), { exp: 0, coins: -purchase.coins })
}

export async function dailyLearnedWords(userId: string, day: string, entries: RewardEntry[], progress: WordProgress[], studies?: StudySession[]) {
  const firstDays = new Map(progress.map((word) => [JSON.stringify(rewardWordKey(word)), firstStudyDay(word)]))
  const settled = entries.some(({ kind }) => kind === 'daily-goal')
  const learned = new Set(entries.filter(({ kind }) => kind === 'new-word').map(({ key }) => JSON.stringify(key))
    .filter((key) => settled || !firstDays.get(key) || firstDays.get(key) === day))
  const pending = new Set([...firstDays].filter(([key, firstDay]) => firstDay === day && !learned.has(key)).map(([key]) => key))
  if (!pending.size) return learned

  // Self-ratings count toward the daily plan even before the study session is closed.
  const sessions = studies ?? await db.studySessions.where('userId').equals(userId).toArray()
  for (const session of sessions) {
    if (session.isDemo) continue
    for (const item of session.items) {
      if (!item.firstLearned) continue
      const key = JSON.stringify(rewardWordKey({ textbookId: item.textbookId ?? session.textbookId, unitId: item.unitId, wordId: item.word.id }))
      if (pending.delete(key)) learned.add(key)
    }
    if (!pending.size) break
  }
  return learned
}

// Called inside the same transaction as the learning/review write or daily plan update.
export async function settleDailyRewards(userId: string, at: number, plan?: {
  quest: DailyQuest; entries: RewardEntry[]; learned: ReadonlySet<string>
}) {
  const day = rewardDay(new Date(at))
  const quest = plan?.quest ?? await db.dailyQuests.get(questId(userId, day))
  if (!quest) return
  const entries = plan?.entries ?? await rewardsForDay(userId, day)
  if (entries.some(({ kind }) => kind === 'daily-goal')) return
  const words = plan ? [] : await db.wordProgress.bulkGet(quest.words.map(({ textbookId, unitId, wordId }) => [userId, textbookId, unitId, wordId]))
  const learned = plan?.learned ?? await dailyLearnedWords(userId, day, entries, words.filter((word): word is WordProgress => !!word))
  const progress = questProgress(quest, entries, learned)
  if (quest.review.length && progress.reviewComplete) await award(userId, 'daily-review', [day], quest.id, at)
  if ((!quest.review.length && !quest.words.length) || !progress.reviewComplete || !progress.newComplete) return
  if (quest.spellingPlan && (await readDailyReviewWork(quest, learned, at)).pending) return
  if (!await award(userId, 'daily-goal', [day], quest.id, at)) return
  const streak = studyStreak(await allRewards(userId), day).current
  const coins = streakCoins[streak]
  if (coins && !streakMilestoneBadges.some(({ threshold }) => threshold === streak)) {
    await award(userId, 'streak', [String(streak)], quest.id, at, { exp: 0, coins })
  }
}

export async function rewardCompletedStudy(session: StudySession) {
  if (!session.completedAt || session.isDemo) return
  const at = Date.parse(session.completedAt)
  for (const item of session.items) {
    if (!item.firstLearned) continue
    const key = rewardWordKey({ textbookId: item.textbookId ?? session.textbookId, unitId: item.unitId, wordId: item.word.id })
    await award(session.userId, 'new-word', key, session.id, at)
  }
  await settleDailyRewards(session.userId, at)
}

function objectiveKind(kind: string) {
  if (kind === 'en-zh') return 'meaning-answer'
  if (kind === 'spelling') return 'spelling-answer'
}

export async function rewardAssessmentAnswer(session: AssessmentSession, index: number) {
  if (session.isDemo) return
  const question = session.questions[index]
  const answer = session.answers[index]
  if (!question || !answer || answer.skipReason) return
  const at = Date.parse(answer.answeredAt)
  const kind = objectiveKind(question.kind)
  const unitId = question.unitId ?? session.unitId
  if (kind && unitId) {
    const key = [unitId, question.wordId]
    if (!await db.rewardEntries.get(rewardId(session.userId, kind, key))) {
      const previous = await db.assessments.where('userId').equals(session.userId).toArray()
      const alreadyAnswered = previous.some((round) => !round.isDemo
        && round.answers.some((saved, position) => {
          if (round.id === session.id && position >= index) return false
          const item = round.questions[position]
          return !saved.skipReason && item && (item.unitId ?? round.unitId) === unitId
            && item.wordId === question.wordId && objectiveKind(item.kind) === kind
        }))
      await award(session.userId, kind, key, question.id ?? session.id, at,
        answer.correct && !alreadyAnswered && !session.retryOf ? rewardRules[kind] : { exp: 0, coins: 0 })
    }
  }
  if (!session.unitId || !isFormalUnitTest(session)) return
  const unitKey = [session.unitId]
  const attemptKey = [session.unitId, session.id]
  const [unitReceipt, attemptReceipt] = await db.rewardEntries.bulkGet([
    rewardId(session.userId, 'unit-test', unitKey), rewardId(session.userId, 'unit-test', attemptKey),
  ])
  if (unitReceipt?.evidenceId === session.id || attemptReceipt) return
  const previous = await db.assessments.where('[userId+unitId]').equals([session.userId, session.unitId]).toArray()
  const priorTest = previous.some((round) => round.id !== session.id && isFormalUnitTest(round))
  if (unitTestRewardPolicy.repeat === 'unit' && priorTest) return
  const key = unitTestRewardPolicy.repeat === 'unit' ? unitKey : attemptKey
  const earned = await award(session.userId, 'unit-test', key, session.id, at,
    { ...rewardRules['unit-test'], exp: priorTest ? 0 : rewardRules['unit-test'].exp })
  if (!earned) return
  const performance = unitTestPerformance(session)
  if (performance) {
    const { coins, ...result } = performance
    await recordReward(session.userId, 'unit-test-performance', key, session.id, at, { exp: 0, coins }, result)
  }
}

export async function rewardReview(log: ReviewLog, isDemo: boolean) {
  if (isDemo) return
  const day = rewardDay(new Date(log.reviewedAt))
  await award(log.userId, log.dimension === 'meaning' ? 'meaning-review' : 'spelling-review',
    [day, log.cardId], log.id, log.reviewedAt)
  await settleDailyRewards(log.userId, log.reviewedAt)
}

export async function rewardManualAddition(userId: string, normalized: string, at: number) {
  const entries = await rewardsForDay(userId, rewardDay(new Date(at)))
  const credited = entries.filter(({ kind, exp, coins }) => kind === 'personal-added' && (exp > 0 || coins > 0)).length
  await award(userId, 'personal-added', [normalized], normalized, at,
    credited < explorationDailyLimit ? rewardRules['personal-added'] : { exp: 0, coins: 0 })
}

function policyKey(userId: string, key: keyof ReviewPolicy | 'spellingReviewLimit') {
  return `rewardPolicy:${key}:${userId}`
}

export function validReviewValue(value: number) {
  return Number.isSafeInteger(value) && value > 0
}

export async function readRewardSettings(userId: string) {
  const [daily, personal, review, pressure, separate, suggested, override] = await db.settings.bulkGet([
    `dailyWordGoal:${userId}`, `personalDailyLimit:${userId}`,
    policyKey(userId, 'dailyReviewGoal'), policyKey(userId, 'highPressure'),
    `separateNewWordGoals:${userId}`, `suggestedStudyMinutes:${userId}`, policyKey(userId, 'spellingReviewLimit'),
  ])
  const savedGoal = Number(daily?.value)
  const savedPersonal = Number(personal?.value)
  const dailyGoal = isDailyWordGoal(savedGoal) ? savedGoal : DAILY_NEW_WORD_GOAL
  const personalLimit = isPersonalDailyLimit(savedPersonal) ? savedPersonal : DEFAULT_PERSONAL_DAILY_LIMIT
  const dailyReviewGoal = Number(review?.value)
  const highPressure = Number(pressure?.value)
  const suggestedMinutes = Number(suggested?.value)
  const savedOverride = Number(override?.value)
  return {
    dailyGoal, personalLimit,
    dailyReviewGoal: validReviewValue(dailyReviewGoal) ? dailyReviewGoal : defaultReviewPolicy.dailyReviewGoal,
    highPressure: validReviewValue(highPressure) ? highPressure : defaultReviewPolicy.highPressure,
    separateNewWordGoals: separate?.value === 'true' && Number.isSafeInteger(dailyGoal + personalLimit),
    suggestedStudyMinutes: isSuggestedStudyMinutes(suggestedMinutes) ? suggestedMinutes : undefined,
    reviewLimitOverride: validReviewValue(savedOverride) ? savedOverride : undefined,
  }
}

export async function saveRewardSettings(userId: string, value: Awaited<ReturnType<typeof readRewardSettings>>) {
  if (!isDailyWordGoal(value.dailyGoal) || !isPersonalDailyLimit(value.personalLimit)
    || !validReviewValue(value.dailyReviewGoal) || !validReviewValue(value.highPressure)) {
    throw new Error('请输入有效的整数目标。个人生词上限可设为 0。')
  }
  if (value.separateNewWordGoals && !Number.isSafeInteger(value.dailyGoal + value.personalLimit)) throw new Error('两个新词目标的合计超出可用范围。')
  const minutes = value.suggestedStudyMinutes
  const override = value.reviewLimitOverride
  if (minutes !== undefined && !isSuggestedStudyMinutes(minutes)) throw new Error('建议学习时长请输入 1 至 1440 的整数分钟。')
  if (override !== undefined && !validReviewValue(override)) throw new Error('旧词考核上限必须是正整数。')
  await db.transaction('rw', db.settings, async () => {
    await db.settings.bulkPut([
      { key: `dailyWordGoal:${userId}`, value: String(value.dailyGoal) },
      { key: `personalDailyLimit:${userId}`, value: String(value.personalLimit) },
      { key: policyKey(userId, 'dailyReviewGoal'), value: String(value.dailyReviewGoal) },
      { key: policyKey(userId, 'highPressure'), value: String(value.highPressure) },
      { key: `separateNewWordGoals:${userId}`, value: String(value.separateNewWordGoals) },
    ])
    const key = `suggestedStudyMinutes:${userId}`
    if (minutes === undefined) await db.settings.delete(key)
    else await db.settings.put({ key, value: String(minutes) })
    const overrideKey = policyKey(userId, 'spellingReviewLimit')
    if (override === undefined) await db.settings.delete(overrideKey)
    else await db.settings.put({ key: overrideKey, value: String(override) })
  })
}
