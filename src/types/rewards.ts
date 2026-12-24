import type { PersonalWordReference } from './personal-vocabulary'
import type { ReviewDimension } from './review'

export type EarnedRewardKind = 'new-word' | 'meaning-answer' | 'spelling-answer' | 'meaning-review' | 'spelling-review'
  | 'daily-goal' | 'daily-review' | 'unit-practice-day' | 'unit-test' | 'unit-test-performance' | 'streak' | 'personal-added'
export type CoinExpenseKind = 'home-purchase' | 'home-upgrade'
export type RewardKind = EarnedRewardKind | CoinExpenseKind | 'home-refund' | 'badge-claim'

export interface UnitTestRewardResult {
  correct: number
  total: number
  threshold: number
}

export interface RewardEntry {
  id: string
  userId: string
  kind: RewardKind
  key: string[]
  day: string
  at: number
  exp: number
  coins: number
  evidenceId: string
  performance?: UnitTestRewardResult
}

export interface QuestWord extends PersonalWordReference {
  title: string
  personal: boolean
}

export interface DailyQuest {
  id: string
  userId: string
  day: string
  textbookId: string
  preferredUnitId?: string
  createdAt: number
  spellingPlan?: boolean
  pressure: 'normal' | 'high' | 'very-high'
  newLimit: number
  textbookLimit?: number
  personalLimit: number
  review: { cardId: string; dimension: ReviewDimension }[]
  words: QuestWord[]
}

export interface RewardAchievement {
  id: string
  userId: string
  achievementId: string
  unlockedAt: number
}

export interface ReviewPolicy {
  dailyReviewGoal: number
  highPressure: number
}
