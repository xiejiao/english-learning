<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{ count: number }>()
defineSlots<{ default(props: { start: number; end: number }): unknown }>()
const pageSize = 4
const page = ref(0)
const pages = computed(() => Math.max(1, Math.ceil(props.count / pageSize)))
const start = computed(() => page.value * pageSize)

watch(pages, (total) => { page.value = Math.min(page.value, total - 1) })

function move(step: number) {
  page.value = Math.max(0, Math.min(page.value + step, pages.value - 1))
}
</script>

<template>
  <div class="game-item-pages">
    <slot :start="start" :end="start + pageSize" />
    <nav v-if="pages > 1" class="game-item-pagination" aria-label="物品分页">
      <button class="button game-button" type="button" :aria-disabled="page === 0" @click="move(-1)">上一页</button>
      <span role="status">{{ page + 1 }} / {{ pages }}</span>
      <button class="button game-button" type="button" :aria-disabled="page === pages - 1" @click="move(1)">下一页</button>
    </nav>
  </div>
</template>
