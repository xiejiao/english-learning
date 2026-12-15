<script setup lang="ts">
import { ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

defineOptions({ inheritAttrs: false })
defineProps<{ to: RouteLocationRaw }>()
const emit = defineEmits<{ activate: [] }>()
const opening = ref(false)

async function open(event: MouseEvent, navigate: (event: MouseEvent) => Promise<unknown>) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  if (opening.value) {
    event.preventDefault()
    return
  }
  opening.value = true
  try {
    emit('activate')
    await navigate(event)
  } finally {
    opening.value = false
  }
}
</script>

<template>
  <RouterLink v-slot="{ href, navigate, isExactActive }" :to="to" custom>
    <a v-bind="$attrs" :href="href" class="action-link" :aria-current="isExactActive ? 'page' : undefined"
      :aria-busy="opening || undefined" @click="open($event, navigate)"><slot /></a>
  </RouterLink>
</template>
