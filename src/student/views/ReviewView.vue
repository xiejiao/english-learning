<script setup lang="ts">
import AppIcon from '../../shared/components/AppIcon.vue'
import CatalogState from '../../shared/components/CatalogState.vue'
import ReviewQueueCard from '../components/ReviewQueueCard.vue'
import StudyBanner from '../components/StudyBanner.vue'
</script>

<template>
  <div class="assessment-page study-flow">
    <RouterLink class="back-link" :to="{ name: 'student-home' }"><AppIcon name="back" :size="17" /> 返回首页</RouterLink>
    <StudyBanner title="今日复习" icon="clock" />
    <CatalogState><ReviewQueueCard detailed /></CatalogState>
  </div>
</template>
