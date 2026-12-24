import { houseSlotId, initialHouse } from './catalog'
import { starterPet } from './pet'
import type { HomeSceneLayout, SceneObject } from './scene'

type GradeSevenScene = Omit<HomeSceneLayout, 'slots' | 'characters'> & {
  positions: Record<string, Partial<SceneObject>>
}

const riverHouse: SceneObject = {
  id: houseSlotId, assetId: 'stone-house', u: 5.1, v: 4.35, width: 121, height: 100, groundInset: 23,
}
const riverCrossing: readonly SceneObject[] = [
  { id: 'river-bridge', assetId: 'river-bridge', u: 7.935, v: 8.04, width: 90, height: 55, groundInset: 26, layer: 'ground' },
  { id: 'river-bank-lantern', assetId: 'lantern', u: 6.15, v: 7.2, width: 27, height: 46 },
  { id: 'river-boat', assetId: 'river-boat', u: 7.58, v: 9.65, width: 24, height: 24 },
]
const otherBankSupplies: readonly SceneObject[] = [
  { id: 'river-building-flowers', assetId: 'bluebell', u: 10, v: 4.2, width: 28, height: 27 },
  { id: 'river-building-supplies', assetId: 'wood', u: 10.15, v: 4.85, width: 24, height: 18 },
]

export const riversideScene: GradeSevenScene = {
  title: '七年级上册河畔小镇',
  background: 'river',
  viewport: { x: 91, y: 31, width: 305, height: 306, scaleX: .9, scaleY: .98 },
  petAssetId: 'starter-duck',
  petDefaultName: '小鸭',
  petReactions: ['嘎嘎叫了两声。', '摇了摇尾巴。', '迈着小步跑了过来。'],
  positions: {
    garden: { u: 6.05, v: 12.15, scale: .7, emptyMarkerColor: '#567f4b' },
    'path-side': { u: 12.55, v: 11.75, scale: .7, emptyMarkerColor: '#987037' },
    'rest-corner': { u: 13.15, v: 15.65, scale: .7, emptyMarkerColor: '#577785' },
    [starterPet.slotId]: { u: 5.65, v: 9.5, width: 38, height: 31, groundInset: 5 },
    guide: { u: 3.4, v: 6.55 },
    keeper: { u: 3.75, v: 10.6 },
    merchant: { assetId: 'river-merchant', u: 10.8, v: 14.45 },
  },
  landscape: [
    { id: 'river-birch-bank', assetId: 'birch', u: 1.4, v: 6.5, width: 44, height: 56 },
    { id: 'river-birch-back', assetId: 'birch', u: 4.3, v: 1.1, width: 44, height: 56 },
    { id: 'river-pine-far-bank', assetId: 'pine', u: 9.8, v: 2.2, width: 46, height: 64 },
    { id: 'river-shopkeeper', assetId: 'shopkeeper', u: 10.8, v: 14.45, width: 30, height: 36 },
  ],
  houseStages: {
    [initialHouse]: { label: '河边小居', building: riverHouse, scenery: otherBankSupplies },
    'expanded-cabin': {
      label: '河畔小桥', building: riverHouse, scenery: [...riverCrossing, ...otherBankSupplies], bridgePath: true,
    },
    'stone-house': {
      label: '河湾小镇', building: riverHouse, bridgePath: true,
      scenery: [
        ...riverCrossing,
        { ...riverHouse, id: 'river-far-bank-house', u: 9.9, v: 4.4 },
        { id: 'river-far-bank-lantern', assetId: 'lantern', u: 9.8, v: 7.2, width: 27, height: 46 },
        { id: 'river-far-bank-bench', assetId: 'bench', u: 10.45, v: 8.3, width: 40, height: 32 },
      ],
    },
  },
}

const forestHouse: SceneObject = {
  id: houseSlotId, assetId: initialHouse, u: 4.3, v: 3.8, width: 115, height: 101, groundInset: 23,
}
const forestExtension: readonly SceneObject[] = [
  { id: 'forest-porch', assetId: 'forest-porch', u: 5.45, v: 5.6, width: 98, height: 56, groundInset: 23, layer: 'ground' },
  { id: 'forest-side-cabin', assetId: 'expanded-cabin', u: 6.9, v: 4.95, width: 110, height: 101, groundInset: 23, scale: .87 },
  { id: 'forest-porch-lantern', assetId: 'lantern', u: 7.42, v: 6.53, width: 28, height: 46 },
  { id: 'forest-porch-banner', assetId: 'banner', u: 4.65, v: 6.4, width: 34, height: 46 },
]

export const forestScene: GradeSevenScene = {
  title: '七年级下册林间营地',
  background: 'forest',
  viewport: { x: 88, y: 28, width: 294, height: 306, scaleX: .9, scaleY: .98 },
  petAssetId: starterPet.assetId,
  petDefaultName: starterPet.defaultName,
  positions: {
    garden: { u: 6.55, v: 13.35, scale: .7, emptyMarkerColor: '#567f4b' },
    'path-side': { u: 12.3, v: 10.3, scale: .7, emptyMarkerColor: '#987037' },
    'rest-corner': { u: 13.15, v: 15.65, scale: .7, emptyMarkerColor: '#577785' },
    [starterPet.slotId]: { u: 9.45, v: 9.65, width: 41, height: 37, groundInset: 4 },
    guide: { u: 2.85, v: 6.7 },
    keeper: { u: 5.7, v: 10.7 },
    merchant: { assetId: 'forest-merchant', u: 10.7, v: 13.9 },
  },
  landscape: [
    ...([[1, 3], [3, .8], [8.65, 1.75], [10.9, 5.2], [3.2, 8.2]] as const).map(([u, v], index) => ({
      id: `forest-pine-${index + 1}`, assetId: 'pine', u, v, width: 46, height: 64,
    })),
    { id: 'forest-birch-west', assetId: 'birch', u: 1.5, v: 6.3, width: 44, height: 56 },
    { id: 'forest-birch-back', assetId: 'birch', u: 6.7, v: 1, width: 44, height: 56 },
    { id: 'forest-shopkeeper', assetId: 'shopkeeper', u: 10.7, v: 13.9, width: 30, height: 36 },
  ],
  houseStages: {
    [initialHouse]: {
      label: '林间小屋', building: forestHouse,
      scenery: [
        { id: 'forest-building-flowers', assetId: 'bluebell', u: 6.95, v: 5.8, width: 28, height: 27 },
        { id: 'forest-building-supplies', assetId: 'wood', u: 6.8, v: 5.2, width: 24, height: 18 },
      ],
    },
    'expanded-cabin': { label: '林间木屋', building: forestHouse, scenery: forestExtension },
    'stone-house': {
      label: '林间花园', building: forestHouse,
      scenery: [
        ...forestExtension,
        { id: 'forest-garden-path', assetId: 'forest-garden-path', u: 6.1, v: 8.35, width: 126, height: 65, groundInset: 32, layer: 'ground' },
        ...([[4.5, 7.4], [5.4, 8.4], [6.4, 8], [7.75, 8.5]] as const).map(([u, v], index) => ({
          id: `forest-garden-flowers-${index + 1}`, assetId: 'bluebell', u, v, width: 28, height: 27,
        })),
        { id: 'forest-garden-sunflowers', assetId: 'sunflower', u: 7.8, v: 7.25, width: 28, height: 27 },
        { id: 'forest-garden-bench', assetId: 'bench', u: 6.4, v: 7.1, width: 40, height: 32 },
        { id: 'forest-fence-west', assetId: 'fence', u: 5.8, v: 9.4, width: 32, height: 26 },
        { id: 'forest-fence-east', assetId: 'fence', u: 7.25, v: 9.4, width: 32, height: 26 },
      ],
    },
  },
}
