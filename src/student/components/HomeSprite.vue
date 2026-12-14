<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { drawHomeObject, loadHomeAsset } from '../../services/home/artwork'
import { homeItems } from '../../services/home/catalog'
import { scenePosition } from '../../services/home/projection'
import type { SceneObject } from '../../services/home/scene'

const props = defineProps<{ assetId: string; frame?: Pick<SceneObject, 'width' | 'height' | 'groundInset'> }>()
const canvas = ref<HTMLCanvasElement>()
const size = 64

watchEffect(async (onCleanup) => {
  const ctx = canvas.value?.getContext('2d')
  const { assetId, frame } = props
  if (!ctx) return
  let current = true
  onCleanup(() => { current = false })
  const image = await loadHomeAsset(assetId)
  if (!current) return
  const dimensions = homeItems.some((item) => item.assetId === assetId && item.type === 'material')
    ? { width: 35, height: 26 }
    : { width: 56, height: 52 }
  const object = { ...dimensions, ...frame, id: assetId, assetId, u: 0, v: 0 }
  const [x, y] = scenePosition(0, 0)
  const scale = (size - 6) / Math.max(object.width, object.height)
  const centerY = y + (object.groundInset ?? 9) - object.height / 2
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.translate(size / 2 - x * scale, size / 2 - centerY * scale)
  ctx.scale(scale, scale)
  drawHomeObject(ctx, object, image)
  ctx.restore()
})
</script>

<template>
  <canvas ref="canvas" class="home-sprite" :width="size" :height="size" aria-hidden="true"></canvas>
</template>
