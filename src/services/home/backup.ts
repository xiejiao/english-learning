import type { HomeInventory, HomeState } from '../../types/home'
import type { RewardEntry } from '../../types/rewards'
import { rewardId } from '../rewards/rules'
import { homeItem, houseSlotId, houseUpgrades, initialHouse } from './catalog'
import { sceneSlots } from './scene'

const row = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const id = (value: unknown): value is string => typeof value === 'string' && !!value.trim()

export function validHomeState(value: unknown): value is HomeState {
  if (!row(value) || !id(value.userId) || typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision)
    || value.revision < 0 || !Array.isArray(value.slots)) return false
  const used = new Set<string>()
  for (const placement of value.slots as unknown[]) {
    if (!row(placement) || !id(placement.slotId) || used.has(placement.slotId)) return false
    const slot = sceneSlots.find(({ id }) => id === placement.slotId)
    if (!slot || !slot.allowedItemTypes.length) return false
    if (placement.currentItemId === null) {
      if (slot.id === houseSlotId) return false
    } else {
      if (!id(placement.currentItemId)) return false
      const item = homeItem(placement.currentItemId)
      if (!item || !slot.allowedItemTypes.includes(item.type)) return false
    }
    used.add(slot.id)
  }
  return used.has(houseSlotId)
}

export function validHomeInventory(value: unknown): value is HomeInventory {
  return row(value) && id(value.userId) && id(value.itemId) && !!homeItem(value.itemId)?.price
    && typeof value.quantity === 'number' && Number.isSafeInteger(value.quantity) && value.quantity > 0
}

export function checkHomeLinks(homes: HomeState[], inventory: HomeInventory[], entries: RewardEntry[]) {
  const changes = new Map<string, number>()
  const balances = new Map<string, number>()
  const users = new Set(homes.map(({ userId }) => userId))
  const purchases = new Map(entries.filter(({ kind }) => kind === 'home-purchase').map((entry) => [entry.id, entry]))
  const homeLevels = new Map(homes.map(({ userId, slots }) => [userId,
    homeItem(slots.find(({ slotId }) => slotId === houseSlotId)?.currentItemId)?.houseLevel ?? 0]))
  function accountFor(userId: string, itemId: string, quantity: number) {
    const key = JSON.stringify([userId, itemId])
    changes.set(key, (changes.get(key) ?? 0) + quantity)
  }
  for (const entry of entries) {
    balances.set(entry.userId, (balances.get(entry.userId) ?? 0) + entry.coins)
    if (entry.kind === 'home-upgrade') {
      const targetLevel = homeItem(entry.evidenceId)?.houseLevel
      if (!houseUpgrades.some(({ to }) => to === entry.evidenceId) || !targetLevel || (homeLevels.get(entry.userId) ?? 0) < targetLevel) {
        throw new Error('升级流水缺少对应的房屋。')
      }
    }
    if (entry.kind === 'home-refund') {
      const purchase = purchases.get(rewardId(entry.userId, 'home-purchase', entry.key))
      if (!purchase || purchase.evidenceId !== entry.evidenceId || purchase.coins !== -entry.coins) {
        throw new Error('退款流水缺少对应的购买记录，或退款金额不符。')
      }
      accountFor(entry.userId, entry.evidenceId, -1)
    }
    if (entry.kind !== 'home-purchase') continue
    if (!users.has(entry.userId) || !homeItem(entry.evidenceId)?.price) throw new Error('购买流水缺少对应的学生家园或物品。')
    accountFor(entry.userId, entry.evidenceId, 1)
  }
  for (const { userId, itemId, quantity } of inventory) {
    if (!users.has(userId)) throw new Error('背包物品缺少对应的学生家园。')
    accountFor(userId, itemId, -quantity)
  }
  for (const { userId, slots } of homes) {
    for (const { slotId, currentItemId } of slots) {
      if (slotId !== houseSlotId && currentItemId) accountFor(userId, currentItemId, -1)
    }
    const house = homeItem(slots.find(({ slotId }) => slotId === houseSlotId)?.currentItemId)
    const currentLevel = house?.houseLevel ?? 0
    if (house?.id !== initialHouse) {
      for (const upgrade of houseUpgrades) {
        const targetLevel = homeItem(upgrade.to)?.houseLevel ?? Number.POSITIVE_INFINITY
        if (targetLevel > currentLevel) continue
        for (const { itemId, quantity } of upgrade.cost) accountFor(userId, itemId, -quantity)
      }
    }
  }
  if ([...balances.values()].some((balance) => !Number.isSafeInteger(balance) || balance < 0)
    || [...changes.values()].some((quantity) => !Number.isSafeInteger(quantity) || quantity < 0)) {
    throw new Error('家园备份中的金币余额、物品数量或升级材料与购买流水不一致。')
  }
}
