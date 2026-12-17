<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

defineProps<{ id: string; disabled?: boolean }>()
const answer = defineModel<string>({ required: true })
const input = ref<HTMLInputElement>()
const pointer = window.matchMedia('(pointer: coarse)')
const touch = ref(pointer.matches)
const symbols = ref(false)
const rows = computed(() => symbols.value ? ['1234567890', '()'] : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'])

function updatePointer(event: MediaQueryListEvent) {
  touch.value = event.matches
  symbols.value = false
}

onMounted(() => pointer.addEventListener('change', updatePointer))
onBeforeUnmount(() => pointer.removeEventListener('change', updatePointer))

function focus() {
  input.value?.focus({ preventScroll: touch.value })
}

async function edit(key: string, backspace = false) {
  const field = input.value
  if (!field) return

  const value = answer.value
  const start = field.selectionStart ?? value.length
  const end = field.selectionEnd ?? start
  const from = backspace && start === end ? Math.max(0, start - 1) : start
  answer.value = value.slice(0, from) + key + value.slice(end)
  await nextTick()
  field.setSelectionRange(from + key.length, from + key.length)
}

defineExpose({ focus })
</script>

<template>
  <input :id="id" ref="input" v-model="answer" lang="en" autocomplete="off" autocapitalize="off"
    autocorrect="off" :spellcheck="false" :inputmode="touch ? 'none' : undefined" :readonly="touch || disabled" />
  <fieldset v-if="touch" class="spelling-keyboard" aria-label="英文拼写键盘" :disabled="disabled"
    @mousedown.prevent>
    <div v-for="row in rows" :key="row" class="keyboard-row">
      <button v-for="key in row" :key="key" type="button" lang="en" @click="edit(key)">{{ key }}</button>
    </div>
    <div class="keyboard-row">
      <button type="button" class="keyboard-mode" :aria-label="symbols ? '切换到字母' : '切换到数字和括号'"
        @click="symbols = !symbols">{{ symbols ? 'ABC' : '123' }}</button>
      <button type="button" aria-label="连字符" @click="edit('-')">-</button>
      <button type="button" aria-label="撇号" @click="edit(&quot;'&quot;)">'</button>
      <button type="button" class="keyboard-space" @click="edit(' ')">空格</button>
      <button type="button" class="keyboard-delete" aria-label="退格" @click="edit('', true)">⌫</button>
    </div>
  </fieldset>
</template>

<style scoped>
.spelling-keyboard {
  --key-gap: 4px;
  display: grid;
  gap: 6px;
  width: 100%;
  max-width: 36rem;
  min-width: 0;
  margin: 0 auto;
  padding: 0;
  border: 0;
}
.keyboard-row {
  display: flex;
  justify-content: center;
  gap: var(--key-gap);
}
.keyboard-row button {
  flex: 0 1 calc((100% - 9 * var(--key-gap)) / 10);
  min-width: 0;
  min-height: 52px;
  padding: 0;
  border: 1px solid var(--game-stone-edge);
  border-radius: 4px;
  background: var(--study-paper);
  color: var(--game-ink);
  font: inherit;
  font-size: 1.25rem;
  font-weight: 700;
  touch-action: manipulation;
}
.keyboard-row button:active { background: var(--game-leaf-light); }
.keyboard-row button:disabled { opacity: .55; }
.keyboard-row .keyboard-mode,
.keyboard-row .keyboard-delete { flex-basis: 18%; background: var(--game-stone); }
.keyboard-row .keyboard-mode,
.keyboard-row .keyboard-space { font-size: .95rem; }
.keyboard-row .keyboard-space { flex-basis: 34%; }

@media (max-width: 600px) {
  .spelling-keyboard {
    --key-gap: 2px;
    width: calc(100% + 20px);
    margin-inline: -10px;
  }
}
</style>
