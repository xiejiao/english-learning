<script setup lang="ts">
import { navigationFeedback } from './router'

const { showProgress, failedPath, retry } = navigationFeedback
</script>

<template>
  <RouterView />
  <div v-if="showProgress" class="route-progress" role="progressbar" aria-label="正在打开页面"></div>
  <div v-if="failedPath" class="route-error">
    <span role="alert">页面暂时打不开。</span>
    <button class="button secondary" type="button" @click="retry">重试</button>
  </div>
</template>

<style scoped>
.route-progress {
  position: fixed;
  inset: 0 0 auto;
  z-index: 90;
  height: 4px;
  overflow: hidden;
  pointer-events: none;
  background: #dbe8b1;
}
.route-progress::before {
  content: '';
  display: block;
  width: 35%;
  height: 100%;
  background: #365f3b;
  animation: route-progress 1.05s ease-in-out infinite;
}
@keyframes route-progress {
  from { transform: translateX(-100%); }
  to { transform: translateX(290%); }
}
.route-error {
  position: fixed;
  inset-block-start: max(12px, env(safe-area-inset-top));
  inset-inline: 12px;
  z-index: 91;
  width: fit-content;
  max-width: calc(100% - 24px);
  margin-inline: auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 5px 6px 5px 12px;
  border: 1px solid #91694a;
  border-radius: 8px;
  background: #fff8ea;
  box-shadow: var(--shadow-card);
  color: #66402b;
}
.route-error button { flex: none; }
.native-settings-overlay .route-error { inset-block-start: 76px; }
@media (prefers-reduced-motion: reduce) {
  .route-progress::before { animation: none; width: 100%; }
}
@media print {
  .route-progress, .route-error { display: none; }
}
</style>
