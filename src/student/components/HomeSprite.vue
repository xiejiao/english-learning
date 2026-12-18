<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { drawHomeObject, loadHomeAsset } from '../../services/home/artwork'
import { homeItems } from '../../services/home/catalog'
import { compareSceneDepth, sceneObjectBounds, type SceneObject } from '../../services/home/scene'

const props = defineProps<{
  assetId?: string
  frame?: Pick<SceneObject, 'width' | 'height' | 'groundInset'>
  objects?: readonly SceneObject[]
}>()
const canvas = ref<HTMLCanvasElement>()
const size = 64

watchEffect(async (onCleanup) => {
  const ctx = canvas.value?.getContext('2d')
  const { assetId, frame, objects } = props
  if (!ctx) return
  const dimensions = homeItems.some((item) => item.assetId === assetId && item.type === 'material')
    ? { width: 35, height: 26 }
    : { width: 56, height: 52 }
  const parts = objects?.length ? [...objects].sort(compareSceneDepth)
    : assetId ? [{ ...dimensions, ...frame, id: assetId, assetId, u: 0, v: 0 }] : []
  if (!parts.length) {
    ctx.clearRect(0, 0, size, size)
    return
  }
  const bounds = parts.map((part) => ({ ...sceneObjectBounds(part), width: part.width, height: part.height }))
  const left = Math.min(...bounds.map(({ x }) => x))
  const right = Math.max(...bounds.map(({ x, width }) => x + width))
  const top = Math.min(...bounds.map(({ y }) => y))
  const bottom = Math.max(...bounds.map(({ y, height }) => y + height))
  const scale = (size - 6) / Math.max(right - left, bottom - top)
  let current = true
  onCleanup(() => { current = false })
  const images = await Promise.all(parts.map((part) => part.assetId ? loadHomeAsset(part.assetId) : undefined))
  if (!current) return
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.translate((size - (left + right) * scale) / 2, (size - (top + bottom) * scale) / 2)
  ctx.scale(scale, scale)
  parts.forEach((part, index) => drawHomeObject(ctx, part, images[index]))
  ctx.restore()
})
</script>

<template>
  <canvas ref="canvas" class="home-sprite" :width="size" :height="size" aria-hidden="true"></canvas>
</template>
