<script setup lang="ts">
import AppIcon from '../../shared/components/AppIcon.vue'

defineProps<{
  title: string
  icon: string
  subtitle?: string
  demo?: boolean
  progress?: { label: string; value: number; max: number; position: number }
}>()
</script>

<template>
  <header class="study-banner">
    <div class="study-banner-heading">
      <span class="study-banner-icon"><AppIcon :name="icon" :size="23" /></span>
      <div class="study-banner-title">
        <h1>{{ title }}</h1>
        <p v-if="subtitle">{{ subtitle }}</p>
      </div>
      <span v-if="demo" class="demo-tag">演示数据</span>
      <slot name="heading-action" />
    </div>
    <div v-if="progress" class="study-banner-progress">
      <span>{{ progress.label }}</span>
      <strong>{{ progress.position }} / {{ progress.max }}</strong>
      <progress class="game-progress" :value="progress.value" :max="progress.max" aria-label="本轮完成进度"></progress>
    </div>
    <slot />
  </header>
</template>
