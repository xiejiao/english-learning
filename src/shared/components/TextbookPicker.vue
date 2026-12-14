<script setup lang="ts">
import { computed } from 'vue'
import type { TextbookOption } from '../../types/textbook'

const props = defineProps<{
  books: TextbookOption[]
  selectedId?: string
  disabled?: boolean
  label: string
}>()

const emit = defineEmits<{ select: [id: string] }>()
const byGrade = computed(() => {
  const grades = new Map<string, TextbookOption[]>()
  for (const book of props.books) {
    const books = grades.get(book.grade) ?? []
    books.push(book)
    grades.set(book.grade, books)
  }
  return [...grades]
})

function select(event: Event) {
  const input = event.target as HTMLSelectElement
  const id = input.value
  input.value = props.selectedId ?? ''
  emit('select', id)
}
</script>

<template>
  <label class="textbook-picker">
    <span>{{ label }}</span>
    <select :value="selectedId ?? ''" :disabled="disabled" @change="select">
      <option v-if="!selectedId" value="" disabled>请选择教材</option>
      <optgroup v-for="[grade, books] in byGrade" :key="grade" :label="grade">
        <option v-for="book in books" :key="book.id" :value="book.id">{{ book.title }}</option>
      </optgroup>
    </select>
  </label>
</template>

<style scoped>
.textbook-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  font-weight: 700;
}

.textbook-picker select {
  max-width: 100%;
  min-height: 40px;
  padding: 5px 10px;
  border: 1px solid #aeb9d1;
  border-radius: 9px;
  background: white;
  color: inherit;
  font-weight: 500;
}
</style>
