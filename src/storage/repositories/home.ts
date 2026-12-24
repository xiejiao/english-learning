import { liveQuery } from 'dexie'
import { homeItem, houseSlotId, houseUpgrades, initialHouse, returnDecorationsOnRemoval } from '../../services/home/catalog'
import { initialHomePet, petNameLimit, validHomePet } from '../../services/home/pet'
import { sceneSlots } from '../../services/home/scene'
import { achievementId, rewardTotals, xpLevel } from '../../services/rewards/rules'
import type { HomePetState, HomeState } from '../../types/home'
import { db } from '../db'
import { allRewards, findCoinExpense, refundPurchaseCoins, spendCoins } from './rewards'

const tables = [db.homeStates, db.homeInventory, db.rewardEntries, db.rewardAchievements]

function initialHome(userId: string): HomeState {
  return {
    userId, revision: 0,
    slots: sceneSlots.filter(({ allowedItemTypes }) => allowedItemTypes.length).map(({ id }) => ({
      slotId: id, currentItemId: id === houseSlotId ? initialHouse : null,
    })),
  }
}

async function currentHome(userId: string) {
  const stored = await db.homeStates.get(userId)
  if (!stored) return initialHome(userId)
  const placements = new Map(stored.slots.map((slot) => [slot.slotId, slot]))
  return { ...stored, slots: initialHome(userId).slots.map((slot) => placements.get(slot.slotId) ?? slot) }
}

export function readHome(userId: string) {
  return db.transaction('r', [...tables, db.homePets], async () => {
    const [state, inventory, entries, achievements, savedPet] = await Promise.all([
      currentHome(userId), db.homeInventory.where('userId').equals(userId).toArray(),
      allRewards(userId), db.rewardAchievements.where('userId').equals(userId).toArray(),
      db.homePets.get(userId),
    ])
    const { exp, coins } = rewardTotals(entries)
    const refunded = new Set(entries.filter(({ kind }) => kind === 'home-refund').map(({ key }) => key[0]))
    const purchases = entries.filter(({ kind }) => kind === 'home-purchase')
      .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
    const refundable = new Map<string, { purchaseId: string; coins: number }>()
    for (const { itemId } of inventory) {
      const purchase = purchases.find(({ evidenceId, key }) => evidenceId === itemId && !refunded.has(key[0]))
      const purchaseId = purchase?.key[0]
      if (purchase && purchaseId) refundable.set(itemId, { purchaseId, coins: -purchase.coins })
    }
    return {
      state, inventory, refundable, coins, level: xpLevel(exp).level, achievements: achievements.map(({ achievementId }) => achievementId),
      pet: savedPet ?? initialHomePet(userId),
      hasSavedPet: !!savedPet,
    }
  })
}

export async function saveHomePet(userId: string, settings: Pick<HomePetState, 'name' | 'visible'>) {
  const pet = { userId, name: settings.name.trim(), visible: settings.visible }
  if (!validHomePet(pet)) throw new Error(`请输入 1～${petNameLimit} 个字符的宠物名字，名字须为单行。`)
  await db.homePets.put(pet)
}

export function watchHome(userId: string) {
  return liveQuery(() => readHome(userId))
}

async function forUpdate(userId: string, revision: number) {
  const state = await currentHome(userId)
  if (state.revision !== revision) throw new Error('家园已在另一处更新，请查看最新状态后重试。')
  return state
}

async function changeQuantity(userId: string, itemId: string, delta: number) {
  const previous = await db.homeInventory.get([userId, itemId])
  const quantity = (previous?.quantity ?? 0) + delta
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error(`背包里的${homeItem(itemId)?.label ?? '物品'}不足。`)
  if (quantity === 0) await db.homeInventory.delete([userId, itemId])
  else await db.homeInventory.put({ userId, itemId, quantity })
}

function saveHome(state: HomeState) {
  return db.homeStates.put({ ...state, revision: state.revision + 1 })
}

export function buyHomeItem(userId: string, itemId: string, purchaseId: string, revision: number) {
  return db.transaction('rw', tables, async () => {
    const receipt = await findCoinExpense(userId, 'home-purchase', purchaseId)
    if (receipt) {
      if (receipt.evidenceId !== itemId) throw new Error('购买确认与物品不匹配。')
      return
    }
    const state = await forUpdate(userId, revision)
    const item = homeItem(itemId)
    if (!item?.price) throw new Error('这件物品暂未上架。')
    if (item.achievementId && !await db.rewardAchievements.get(achievementId(userId, item.achievementId))) {
      throw new Error('请先解锁对应勋章。')
    }
    await spendCoins(userId, 'home-purchase', purchaseId, itemId, item.price)
    await changeQuantity(userId, itemId, 1)
    await saveHome(state)
  })
}

export function refundHomeItem(userId: string, itemId: string, purchaseId: string, revision: number) {
  return db.transaction('rw', tables, async () => {
    if (!await refundPurchaseCoins(userId, itemId, purchaseId)) return
    const state = await forUpdate(userId, revision)
    await changeQuantity(userId, itemId, -1)
    await saveHome(state)
  })
}

export function setHomeDecoration(userId: string, slotId: string, itemId: string | null, revision: number) {
  return db.transaction('rw', tables, async () => {
    const state = await forUpdate(userId, revision)
    const slot = sceneSlots.find((candidate) => candidate.id === slotId)
    const placement = state.slots.find((entry) => entry.slotId === slotId)
    if (!slot || !placement || slot.slotType === 'house') throw new Error('这个位置不能放置装饰。')
    const { exp } = rewardTotals(await allRewards(userId))
    if (xpLevel(exp).level < slot.unlockLevel) throw new Error('这个位置还未解锁。')
    if (itemId === placement.currentItemId) return
    if (itemId) {
      const item = homeItem(itemId)
      if (!item || !slot.allowedItemTypes.includes(item.type)) throw new Error('这件物品不能放在此处。')
      await changeQuantity(userId, itemId, -1)
    }
    if (placement.currentItemId && returnDecorationsOnRemoval) await changeQuantity(userId, placement.currentItemId, 1)
    placement.currentItemId = itemId
    await saveHome(state)
  })
}

export function upgradeHome(userId: string, nextHouse: string, revision: number) {
  return db.transaction('rw', tables, async () => {
    if (await findCoinExpense(userId, 'home-upgrade', nextHouse)) return
    const state = await forUpdate(userId, revision)
    const house = state.slots.find(({ slotId }) => slotId === houseSlotId)
    const upgrade = houseUpgrades.find(({ from, to }) => from === house?.currentItemId && to === nextHouse)
    if (!house || !upgrade) throw new Error('当前房屋无法进行这项升级。')
    const { exp } = rewardTotals(await allRewards(userId))
    if (xpLevel(exp).level < upgrade.level) throw new Error(`房屋升级需要等级 ${upgrade.level}。`)
    await spendCoins(userId, 'home-upgrade', nextHouse, nextHouse, upgrade.coins)
    for (const { itemId, quantity } of upgrade.cost) await changeQuantity(userId, itemId, -quantity)
    house.currentItemId = upgrade.to
    await saveHome(state)
  })
}
