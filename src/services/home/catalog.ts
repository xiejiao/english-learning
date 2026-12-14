import type { HomeItemType } from '../../types/home'

export interface HomeItem {
  id: string
  label: string
  type: HomeItemType
  assetId: string
  price?: number
  houseLevel?: number
  achievementId?: string
}

export interface HouseUpgrade {
  from: string
  to: string
  level: number
  coins: number
  cost: { itemId: string; quantity: number }[]
}

export const initialHouse = 'cabin'
export const houseSlotId = 'house'
export const returnDecorationsOnRemoval = true
export const homeItemTypes: Record<HomeItemType, string> = {
  material: '建筑材料', flower: '花草', decoration: '家园装饰', furniture: '家具', house: '房屋',
}

export const homeItems: readonly HomeItem[] = [
  { id: 'wood', label: '木材', type: 'material', assetId: 'wood', price: 3 },
  { id: 'stone', label: '石头', type: 'material', assetId: 'stone', price: 4 },
  { id: 'bluebell', label: '蓝铃花', type: 'flower', assetId: 'bluebell', price: 5 },
  { id: 'sunflower', label: '向日葵', type: 'flower', assetId: 'sunflower', price: 6 },
  { id: 'lantern', label: '暖光路灯', type: 'decoration', assetId: 'lantern', price: 22 },
  { id: 'fence', label: '木栅栏', type: 'decoration', assetId: 'fence', price: 15 },
  { id: 'bench', label: '木长椅', type: 'furniture', assetId: 'bench', price: 28 },
  { id: 'banner', label: '启程旗帜', type: 'decoration', assetId: 'banner', price: 75, achievementId: 'first-steps' },
  { id: initialHouse, label: '初始小木屋', type: 'house', assetId: 'cabin', houseLevel: 1 },
  { id: 'expanded-cabin', label: '扩建木屋', type: 'house', assetId: 'expanded-cabin', houseLevel: 2 },
  { id: 'stone-house', label: '石木住宅', type: 'house', assetId: 'stone-house', houseLevel: 3 },
]

export const houseUpgrades: readonly HouseUpgrade[] = [
  { from: initialHouse, to: 'expanded-cabin', level: 2, coins: 110, cost: [{ itemId: 'wood', quantity: 4 }, { itemId: 'stone', quantity: 2 }] },
  { from: 'expanded-cabin', to: 'stone-house', level: 3, coins: 190, cost: [{ itemId: 'wood', quantity: 6 }, { itemId: 'stone', quantity: 5 }] },
]

export const homeItem = (id: string | null | undefined) => homeItems.find((item) => item.id === id)
