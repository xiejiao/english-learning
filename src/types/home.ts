export type HomeItemType = 'material' | 'flower' | 'decoration' | 'furniture' | 'house'
export type HomeSlotType = 'house' | 'tree' | 'flower' | 'decoration' | 'furniture' | 'npc' | 'pet'

export interface HomeSlotState {
  slotId: string
  currentItemId: string | null
}

export interface HomeState {
  userId: string
  revision: number
  slots: HomeSlotState[]
}

export interface HomeInventory {
  userId: string
  itemId: string
  quantity: number
}

export interface HomePetState {
  userId: string
  name: string
  visible: boolean
}
