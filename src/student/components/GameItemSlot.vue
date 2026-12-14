<script setup lang="ts">
import AppIcon from '../../shared/components/AppIcon.vue'
import type { SceneObject } from '../../services/home/scene'
import HomeSprite from './HomeSprite.vue'

defineProps<{
  label: string
  assetId?: string
  frame?: Pick<SceneObject, 'width' | 'height' | 'groundInset'>
  icon?: string
  quantity?: string | number
}>()
</script>

<template>
  <div class="game-item">
    <div class="game-item-heading">
      <span class="game-item-art" aria-hidden="true">
        <HomeSprite v-if="assetId" :asset-id="assetId" :frame="frame" />
        <AppIcon v-else :name="icon ?? 'layers'" :size="22" />
      </span>
      <strong>{{ label }}</strong>
      <span v-if="quantity !== undefined" class="game-item-quantity">{{ quantity }}</span>
    </div>
    <slot />
  </div>
</template>
