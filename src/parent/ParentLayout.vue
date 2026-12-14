<script setup lang="ts">
import AppBrand from '../shared/components/AppBrand.vue'
import AppIcon from '../shared/components/AppIcon.vue'
import { useFamilyStore } from '../stores/family'

const family = useFamilyStore()
const inApp = navigator.userAgent.includes(' EnglishLearningApp/1')
</script>

<template>
  <div class="parent-shell" :class="{ 'is-dictation-print': $route.name === 'parent-vocabulary-dictation' }">
    <header class="site-header">
      <div class="container header-row">
        <RouterLink class="brand-link" :to="{ name: 'parent-home' }"><AppBrand /></RouterLink>
        <RouterLink v-if="!inApp" class="profile-link" :to="{ name: 'family' }">
          <AppIcon name="users" />
          学生端
        </RouterLink>
      </div>
    </header>
    <div class="container parent-body">
      <nav class="card parent-nav" aria-label="家长端导航">
        <strong>家长工作台</strong>
        <label v-if="family.managedStudent" class="parent-student-picker">
          查看学生
          <select :value="family.managedStudent.id" @change="family.selectManagedStudent(($event.target as HTMLSelectElement).value)">
            <option v-for="student in family.students" :key="student.id" :value="student.id">{{ student.name }}</option>
          </select>
        </label>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-home' }">
          <AppIcon name="home" /> 学习概况
        </RouterLink>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-learning-report' }">
          <AppIcon name="layers" /> 学习报告
        </RouterLink>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-students' }">
          <AppIcon name="users" /> 学生管理
        </RouterLink>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-goals' }">
          <AppIcon name="target" /> 学习目标与计划
        </RouterLink>
        <RouterLink
          class="parent-nav-item"
          :class="{ 'is-section-active': $route.name === 'parent-vocabulary-unit' || $route.name === 'parent-vocabulary-dictation' || $route.name === 'parent-vocabulary-maintenance' }"
          :to="{ name: 'parent-vocabulary' }"
        >
          <AppIcon name="book" /> 教材词表
        </RouterLink>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-personal-vocabulary' }">
          <AppIcon name="book" /> 学生生词本
        </RouterLink>
        <RouterLink class="parent-nav-item" :to="{ name: 'parent-backup' }">
          <AppIcon name="layers" /> 备份与恢复
        </RouterLink>
      </nav>
      <main class="parent-main"><RouterView /></main>
    </div>
  </div>
</template>

<style scoped>
.parent-student-picker { display: grid; gap: 4px; font-size: .875rem; font-weight: 700; margin-bottom: 6px; }
.parent-student-picker select {
  width: 100%; min-width: 0; min-height: 44px; padding: 6px 8px;
  border: 1px solid var(--color-border); border-radius: 8px; color: var(--color-text); background: var(--color-surface);
}
@media screen and (max-width: 767px) {
  .parent-body { grid-template-columns: minmax(0, 1fr); padding-block-start: 12px; }
  .parent-nav { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 7px; padding: 10px; }
  .parent-nav > :is(strong, label) { grid-column: 1 / -1; }
  .parent-nav-item { gap: 5px; padding-inline: 6px; font-size: .875rem; overflow-wrap: anywhere; }
}
@media print {
  .is-dictation-print .site-header, .is-dictation-print .parent-nav { display: none; }
  .is-dictation-print .parent-body { display: block; width: auto; padding: 0; margin: 0; }
}
</style>
