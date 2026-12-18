<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CSSProperties } from 'vue'
import { drawHomeBackground, drawHomeObject, loadHomeAsset } from '../../services/home/artwork'
import { homeItem, houseSlotId, initialHouse } from '../../services/home/catalog'
import { starterPet } from '../../services/home/pet'
import { sceneObjectBounds, type HomeSceneLayout, type SceneObject } from '../../services/home/scene'
import type { HomePetState, HomeSlotState } from '../../types/home'

const props = defineProps<{ layout: HomeSceneLayout; placements: HomeSlotState[]; pet: HomePetState; active?: string }>()
const emit = defineEmits<{ activate: [id: string] }>()
const canvas = ref<HTMLCanvasElement>()
const depth = (object: SceneObject) => object.u + object.v
const slots = computed(() => props.layout.slots.filter((slot) => slot.allowedItemTypes.length > 0))
const petObject = computed(() => {
  const petSlot = props.layout.slots.find(({ id }) => id === starterPet.slotId)
  return petSlot && props.pet.visible ? { ...petSlot, label: props.pet.name, assetId: props.layout.petAssetId } : undefined
})
const objects = computed(() => [...slots.value, ...props.layout.characters, ...(petObject.value ? [petObject.value] : [])]
  .sort((a, b) => depth(a) - depth(b)))
let drawing = 0

function hotspot(object: SceneObject): CSSProperties {
  const { x, y } = sceneObjectBounds(object)
  const { x: left, y: top, width, height, scaleX = 1, scaleY = 1 } = props.layout.viewport
  return {
    left: `${(x + object.width / 2 - left) * scaleX / width * 100}%`,
    top: `${(y + object.height / 2 - top) * scaleY / height * 100}%`,
    width: `${object.width * scaleX / width * 100}%`,
    height: `${object.height * scaleY / height * 100}%`,
  }
}

async function render() {
  const version = ++drawing
  const ctx = canvas.value?.getContext('2d')
  if (!ctx) return
  const layout = props.layout
  const house = props.placements.find(({ slotId }) => slotId === houseSlotId)
  const layer = [
    ...layout.landscape, ...layout.characters,
    ...(house?.currentItemId === initialHouse ? layout.initialHouseDecorations ?? [] : []),
    ...slots.value.map((slot) => {
      const item = props.placements.find(({ slotId }) => slotId === slot.id)
      return { ...slot, assetId: homeItem(item?.currentItemId)?.assetId }
    }),
    ...(petObject.value ? [petObject.value] : []),
  ].sort((a, b) => depth(a) - depth(b))
  const ids = [...new Set([layout.background, ...layer.flatMap((object) => object.assetId ? [object.assetId] : [])])]
  const assets = new Map(await Promise.all(ids.map(async (id) => [id, await loadHomeAsset(id)] as const)))
  if (version !== drawing) return
  const { x, y, width, height, scaleX = 1, scaleY = 1 } = layout.viewport
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.scale(scaleX, scaleY)
  ctx.translate(-x, -y)
  drawHomeBackground(ctx, layout, assets.get(layout.background))
  for (const object of layer) {
    drawHomeObject(ctx, object, object.assetId ? assets.get(object.assetId) : undefined)
  }
  ctx.restore()
}

function objectLabel(object: (typeof objects.value)[number]) {
  if (object.id === starterPet.slotId) return `和${props.pet.name}打招呼`
  if (!('slotType' in object)) return object.label
  const placement = props.placements.find(({ slotId }) => slotId === object.id)
  const item = homeItem(placement?.currentItemId)
  return item ? `${object.label}，${item.label}` : `${object.label}，空位`
}

watch([canvas, () => props.layout, () => props.placements, petObject], () => void render(), { flush: 'post', immediate: true })
</script>

<template>
  <div class="world-scene" :style="{ aspectRatio: `${layout.viewport.width} / ${layout.viewport.height}` }" role="group" :aria-label="layout.title">
    <canvas ref="canvas" :width="layout.viewport.width" :height="layout.viewport.height" aria-hidden="true"></canvas>
    <button v-for="object in objects" :key="object.id" type="button" class="scene-hotspot"
      :style="hotspot(object)" :aria-label="objectLabel(object)"
      aria-haspopup="dialog" :aria-expanded="'role' in object && object.role === 'badges' ? undefined : active === object.id"
      :title="objectLabel(object)" @click="emit('activate', object.id)">
      <span v-if="object.id === starterPet.slotId" class="pet-name" aria-hidden="true">{{ pet.name }}</span>
    </button>
  </div>
</template>

<style scoped>
.world-scene { position: relative; overflow: hidden; isolation: isolate; background: var(--game-sky); }
.world-scene canvas { display: block; width: 100%; height: auto; image-rendering: pixelated; }
.scene-hotspot {
  position: absolute; transform: translate(-50%, -50%); padding: 0;
  min-width: 34px; min-height: 34px; cursor: pointer; border: 2px solid transparent;
  border-radius: 2px; background: transparent;
}
.scene-hotspot:hover, .scene-hotspot:focus-visible, .scene-hotspot[aria-expanded="true"] {
  border-color: var(--game-gold); background: rgb(255 248 212 / .16); outline: 2px solid var(--game-forest-deep); outline-offset: -4px;
}
.pet-name {
  position: absolute; top: 100%; left: 50%; transform: translateX(-50%); pointer-events: none; white-space: nowrap;
  max-width: 7rem; overflow: hidden; text-overflow: ellipsis; padding: 1px 5px;
  border: 1px solid var(--game-wood-dark); font-size: .72rem; font-weight: 700; line-height: 1.4;
  color: var(--game-ink); background: var(--game-parchment);
}
</style>
