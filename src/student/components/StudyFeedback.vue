<script setup lang="ts">
import AppIcon from '../../shared/components/AppIcon.vue'

defineProps<{ tone: 'success' | 'retry' | 'neutral'; title: string }>()
</script>

<template>
  <div class="study-feedback" :class="'study-feedback--' + tone" role="status">
    <span class="study-feedback-icon"><AppIcon :name="tone === 'success' ? 'check' : tone === 'retry' ? 'book' : 'layers'" :size="18" /></span>
    <div class="study-feedback-body">
      <strong>{{ title }}</strong>
      <slot />
    </div>
  </div>
</template>
