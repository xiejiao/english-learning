<script setup lang="ts">
import { useTextbookStore } from '../../stores/textbook'

const catalog = useTextbookStore()
</script>

<template>
  <div v-if="catalog.status === 'error'" class="card state" role="alert">
    <p>教材读取失败，请重试。</p>
    <button class="button secondary" type="button" @click="catalog.load">重新加载</button>
  </div>
  <div v-else-if="catalog.status !== 'ready'" class="card state" role="status">
    正在读取教材…
  </div>
  <slot v-else />
</template>
