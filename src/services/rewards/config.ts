import type { EarnedRewardKind, ReviewPolicy } from '../../types/rewards'

export const rewardRules: Record<EarnedRewardKind, { exp: number; coins: number }> = {
  'new-word': { exp: 2, coins: 0 },
  'meaning-answer': { exp: 1, coins: 0 },
  'spelling-answer': { exp: 2, coins: 0 },
  'meaning-review': { exp: 1, coins: 0 },
  'spelling-review': { exp: 1, coins: 0 },
  'daily-goal': { exp: 10, coins: 10 },
  'daily-review': { exp: 0, coins: 5 },
  'unit-practice-day': { exp: 5, coins: 0 },
  'unit-test': { exp: 20, coins: 20 },
  'unit-test-performance': { exp: 0, coins: 0 },
  'streak': { exp: 0, coins: 0 },
  'personal-added': { exp: 0, coins: 0 },
}

// A regular day earns 10–15 coins; a first unit test can add 20–35 coins.
// Milestones with a badge are claimed in the badge panel.
export const streakCoins: Readonly<Record<number, number>> = { 3: 10, 7: 30, 14: 50, 30: 100, 100: 150 }
export const unitAssessmentMinimum = 10
export const unitTestTaskCount = 20
export const unitTestTaskPassPercent = 80
export const unitTestPerformanceTiers = [
  { threshold: 100, coins: 15 }, { threshold: 90, coins: 10 }, { threshold: 80, coins: 5 },
] as const
export const spellingChallengeReward = { enabled: false, threshold: 90, coins: 5, dailyLimit: 1 }
export const explorationDailyLimit = 3
export const defaultReviewPolicy: ReviewPolicy = { dailyReviewGoal: 20, highPressure: 15 }
export function dailyReviewLimits(newWordGoal: number, override?: number) {
  const max = override ?? Math.min(Number.MAX_SAFE_INTEGER, newWordGoal * 2 + Math.floor(newWordGoal / 2))
  return { regular: Math.min(max, newWordGoal * 2), max }
}
export const studyMinutes = '10～15'
export const levels = [
  { level: 1, min: 0, title: '新手冒险家' },
  { level: 2, min: 40, title: '方块学徒' },
  { level: 3, min: 100, title: '小小建造师' },
  { level: 4, min: 200, title: '家园探索者' },
  { level: 5, min: 400, title: '勇敢冒险家' },
  { level: 6, min: 750, title: '建筑大师' },
  { level: 7, min: 1200, title: '世界守护者' },
]

export const masteryDays = 2
export const streakMilestoneBadges = [
  { id: 'seven-days', metric: 'streak', threshold: 7, icon: 'flame', title: '坚持冒险', description: '连续完成 7 天有效学习目标' },
  { id: 'fourteen-days', metric: 'streak', threshold: 14, icon: 'flame', title: '两周连胜', description: '连续完成 14 天有效学习目标' },
  { id: 'thirty-days', metric: 'streak', threshold: 30, icon: 'flame', title: '三十天连胜', description: '连续完成 30 天有效学习目标' },
] as const
export const monthlyCheckInBadge = { title: '月度勤学', threshold: 12, icon: 'spark', coins: 10 } as const
export const standardBadgeCoins = 5

export const achievements = [
  { id: 'first-steps', metric: 'learned', threshold: 1, icon: 'spark', title: '初次启程', description: '完成首次有效学习' },
  { id: 'meaning-beginner', metric: 'crossDaySpelling', threshold: 5, icon: 'book', title: '记忆新手', description: '每个词从首次学习的第二天起计算，在今日考核中累计拼写答对 5 个不同的词' },
  { id: 'spelling-champion', metric: 'spelling', threshold: 5, icon: 'check', title: '拼写达人', description: '稳定掌握 5 个单词的拼写' },
  ...streakMilestoneBadges,
  { id: 'unit-explorer', metric: 'units', threshold: 1, icon: 'layers', title: '单元探索者', description: '学完一个教材单元的新词' },
  { id: 'review-master', metric: 'reviews', threshold: 30, icon: 'target', title: '复习大师', description: '完成 30 次有效复习' },
  { id: 'double-mastery', metric: 'both', threshold: 5, icon: 'spark', title: '双重掌握', description: '有 5 个单词的词义和拼写都达到掌握条件' },
  { id: 'personal-explorer', metric: 'personal', threshold: 3, icon: 'book', title: '生词探索家', description: '掌握 3 个手动添加的个人生词，两项都达标' },
] as const
