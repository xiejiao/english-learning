import type { HomeItemType, HomeSlotType } from '../../types/home'
import { houseSlotId } from './catalog'
import { scenePosition } from './projection'
import { starterPet } from './pet'

export const sceneBackground = 'meadow'

export interface SceneObject {
  id: string
  assetId?: string
  u: number
  v: number
  width: number
  height: number
  groundInset?: number
}

export interface SceneSlot extends SceneObject {
  label: string
  slotType: HomeSlotType
  allowedItemTypes: HomeItemType[]
  unlockLevel: number
}

export const sceneSlots: readonly SceneSlot[] = [
  { id: houseSlotId, label: '房屋', slotType: 'house', allowedItemTypes: ['house'], unlockLevel: 1, u: 4, v: 3.8, width: 134, height: 106, groundInset: 23 },
  { id: 'garden', label: '花圃位', slotType: 'flower', allowedItemTypes: ['flower'], unlockLevel: 1, u: 3.1, v: 8.7, width: 32, height: 28 },
  { id: 'path-side', label: '路旁装饰位', slotType: 'decoration', allowedItemTypes: ['decoration'], unlockLevel: 1, u: 5.95, v: 10, width: 34, height: 38 },
  { id: 'rest-corner', label: '休息角', slotType: 'furniture', allowedItemTypes: ['furniture', 'flower'], unlockLevel: 1, u: 9.6, v: 7.6, width: 40, height: 30 },
  { id: starterPet.slotId, label: '宠物位', slotType: 'pet', allowedItemTypes: [], unlockLevel: 1, u: 8.65, v: 10.35, width: 41, height: 34 },
]

export const landscape: readonly SceneObject[] = [
  { id: 'fir-left', assetId: 'pine', u: 1.1, v: 5.5, width: 46, height: 64 },
  { id: 'fir-right', assetId: 'pine', u: 9.35, v: 1.55, width: 46, height: 64 },
  { id: 'birch-back', assetId: 'birch', u: 1.45, v: 2.8, width: 44, height: 56 },
  { id: 'birch-east', assetId: 'birch', u: 9.85, v: 3.5, width: 44, height: 56 },
  { id: 'stump', assetId: 'wood', u: 1.65, v: 7.3, width: 24, height: 18 },
  { id: 'rocks', assetId: 'stone', u: 9.8, v: 9.95, width: 25, height: 18 },
]

export const sceneCharacters = [
  { id: 'guide', label: '与向导交谈', assetId: 'guide', role: 'guide', u: 5.55, v: 7.1, width: 30, height: 36 },
  { id: 'merchant', label: '打开商店', assetId: 'merchant', role: 'shop', u: 8.1, v: 4.15, width: 63, height: 58 },
  { id: 'keeper', label: '查看守护者的勋章', assetId: 'keeper', role: 'badges', u: 8.35, v: 8.1, width: 30, height: 36 },
] as const

export function sceneObjectBounds(object: SceneObject) {
  const [x, y] = scenePosition(object.u, object.v)
  return { x: x - object.width / 2, y: y + (object.groundInset ?? 9) - object.height }
}

export const guideMessages = {
  ready: '来看看今天的学习任务吧。',
  started: '已经有进展了，接着完成手上的任务吧。',
  complete: '今天的目标达成了！可以在家园里歇一歇。',
  level: '恭喜升级！去小屋看看下一次扩建需要哪些材料。',
  badges: '勋章已经收在成长记录里，随时可以来看看。',
}

export const homeDialogues = {
  guide: { speaker: '家园向导' },
  merchant: { speaker: '商店', greeting: '来挑些材料和装饰吧。买到的东西会放进背包。' },
  keeper: { speaker: '勋章守护者', greeting: '你的每一枚勋章都收在这里。点亮的勋章已经解锁。' },
} as const
