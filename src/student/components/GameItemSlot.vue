<script setup lang="ts">
import AppIcon from '../../shared/components/AppIcon.vue'
import type { SceneObject } from '../../services/home/scene'
import HomeSprite from './HomeSprite.vue'

defineProps<{
  label: string
  assetId?: string
  objects?: readonly SceneObject[]
  frame?: Pick<SceneObject, 'width' | 'height' | 'groundInset'>
  icon?: string
  quantity?: string | number
}>()
</script>

<template>
  <div class="game-item">
    <div class="game-item-heading">
      <span class="game-item-art" :class="{ 'scene-art': objects?.length }" aria-hidden="true">
        <HomeSprite v-if="assetId || objects?.length" :asset-id="assetId" :frame="frame" :objects="objects" />
        <AppIcon v-else :name="icon ?? 'layers'" :size="22" />
      </span>
      <strong>{{ label }}</strong>
      <span v-if="quantity !== undefined" class="game-item-quantity">{{ quantity }}</span>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.game-item-art.scene-art { width: 64px; }
</style>
