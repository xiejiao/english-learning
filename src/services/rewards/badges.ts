import type { RewardEntry } from '../../types/rewards'
import { achievements, monthlyCheckInBadge, standardBadgeCoins, streakCoins, streakMilestoneBadges } from './config'

export function checkInBadgeMonth(id: string) {
  return /^check-in-month:(\d{4}-(?:0[1-9]|1[0-2]))$/.exec(id)?.[1]
}

export function badgeReward(id: string) {
  const month = checkInBadgeMonth(id)
  if (month) return { title: `${monthlyCheckInBadge.title}（${month}）`, coins: monthlyCheckInBadge.coins, legacyThreshold: undefined }
  const badge = achievements.find((entry) => entry.id === id)
  if (!badge) return undefined
  const milestone = streakMilestoneBadges.find((entry) => entry.id === id)
  return { title: badge.title, coins: milestone ? streakCoins[milestone.threshold] : standardBadgeCoins,
    legacyThreshold: milestone?.threshold }
}

export function badgeReceipt(entries: RewardEntry[], id: string) {
  const legacyThreshold = badgeReward(id)?.legacyThreshold
  return entries.find(({ kind, key, coins }) => coins > 0 && (
    (kind === 'badge-claim' && key[0] === id)
    || (kind === 'streak' && legacyThreshold !== undefined && key[0] === String(legacyThreshold))
  ))
}
