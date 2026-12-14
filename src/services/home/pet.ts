import type { HomePetState } from '../../types/home'

export const starterPet = {
  slotId: 'pet-spot',
  assetId: 'starter-fox',
  defaultName: '小栗',
  reactions: ['摇了摇尾巴。', '开心地竖起耳朵。', '凑过来打了个招呼。'],
}

export const petNameLimit = 16

export function validPetName(name: string) {
  return name === name.trim() && name.length > 0 && [...name].length <= petNameLimit
    && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)
}

export function initialHomePet(userId: string): HomePetState {
  return { userId, name: starterPet.defaultName, visible: true }
}

export function validHomePet(value: unknown): value is HomePetState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return typeof row.userId === 'string' && !!row.userId.trim()
    && typeof row.name === 'string' && validPetName(row.name)
    && typeof row.visible === 'boolean'
}
