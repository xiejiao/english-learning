<script setup lang="ts">
import { watch } from 'vue'
import AppIcon from '../../shared/components/AppIcon.vue'

const props = defineProps<{
  word: string
  correct: boolean
  submitted?: string
  message?: string
  autoAdvance?: boolean
}>()
const emit = defineEmits<{ advance: [] }>()

const feedbackDuration = 2_000
watch(() => props.correct && props.autoAdvance, (enabled, _, onCleanup) => {
  if (!enabled) return
  const timer = window.setTimeout(() => emit('advance'), feedbackDuration)
  onCleanup(() => window.clearTimeout(timer))
}, { immediate: true, flush: 'post' })
</script>

<template>
  <div class="spelling-feedback" :class="correct ? 'study-feedback--success' : 'study-feedback--retry'">
    <div class="spelling-feedback-result" role="status">
      <strong class="spelling-feedback-word" lang="en">{{ word }}</strong>
      <p v-if="!correct && submitted" class="spelling-feedback-submitted">
        你的答案：<strong lang="en">{{ submitted }}</strong>
      </p>
      <span class="spelling-feedback-status">{{ correct ? '拼写正确' : (message ?? '拼写有出入') }}</span>
    </div>
    <div class="spelling-feedback-footer">
      <div v-if="$slots.default" class="spelling-feedback-action"><slot /></div>
      <AppIcon class="spelling-feedback-mark" :name="correct ? 'check' : 'close'" :size="28" />
    </div>
  </div>
</template>

<style scoped>
.spelling-feedback {
  display: grid;
  gap: 6px;
  padding: 14px 10px 8px;
  border-width: 2px;
  border-style: solid;
  color: var(--game-forest-deep);
  text-align: center;
}
.spelling-feedback-result { display: grid; gap: 6px; }
.spelling-feedback-word {
  font-size: clamp(1.85rem, 7vw, 3rem);
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.spelling-feedback-footer {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 4px;
  align-items: end;
}
.spelling-feedback-action { grid-area: 1 / 2; }
.spelling-feedback-mark {
  grid-area: 1 / 3;
  justify-self: end;
  color: #aa3228;
  stroke-width: 2.8;
}
.study-feedback--success .spelling-feedback-mark {
  color: var(--game-grass);
  transform: rotate(-8deg);
}
.spelling-feedback-submitted {
  font-size: .9375rem;
  overflow-wrap: anywhere;
}
.spelling-feedback-submitted strong { font-size: clamp(1.25rem, 5vw, 1.75rem); }
.spelling-feedback-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
