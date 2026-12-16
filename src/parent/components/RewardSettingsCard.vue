<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { dailyReviewLimits } from '../../services/rewards/config'
import { readRewardSettings, saveRewardSettings } from '../../storage/repositories/rewards'

const props = defineProps<{ studentId?: string }>()
const draft = ref<Awaited<ReturnType<typeof readRewardSettings>>>()
const dailyGoalInput = ref<HTMLInputElement>()
const suggestedMinutes = ref<number | ''>('')
const reviewOverride = ref<number | ''>('')
const limits = computed(() => dailyReviewLimits(Number(draft.value?.dailyGoal) || 1,
  reviewOverride.value === '' ? undefined : Number(reviewOverride.value)))
const retry = ref(0)
const loading = ref(false)
const saving = ref(false)
const feedback = ref('')
const error = ref('')

watch([() => props.studentId, retry], async ([id], _, onCleanup) => {
  draft.value = undefined
  error.value = ''
  feedback.value = ''
  loading.value = !!id
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const value = await readRewardSettings(id)
    if (current) {
      draft.value = value
      suggestedMinutes.value = value.suggestedStudyMinutes ?? ''
      reviewOverride.value = value.reviewLimitOverride ?? ''
    }
  } catch {
    if (current) error.value = '今日任务设置读取失败。'
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })
watch(dailyGoalInput, (input) => input?.focus(), { flush: 'post' })

async function save() {
  if (!props.studentId || !draft.value || saving.value) return
  saving.value = true
  error.value = ''
  feedback.value = ''
  try {
    await saveRewardSettings(props.studentId, { ...draft.value, suggestedStudyMinutes: suggestedMinutes.value === '' ? undefined : suggestedMinutes.value,
      reviewLimitOverride: reviewOverride.value === '' ? undefined : reviewOverride.value })
    feedback.value = '已保存。目标和复习策略会在生成下一份每日计划时生效。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '任务设置保存失败。'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card reward-settings">
    <h2>每日任务设置</h2>
    <p v-if="!studentId" class="muted">暂无学生。</p>
    <p v-else-if="loading" role="status">正在读取学习目标…</p>
    <form v-if="draft" class="reward-settings" @submit.prevent="save">
      <label>{{ draft.separateNewWordGoals ? '每日教材新词目标' : '每日新词总目标' }}
        <input ref="dailyGoalInput" v-model.number="draft.dailyGoal" type="number" min="1" step="1" required :disabled="saving" />
      </label>
      <label>个人生词每日上限
        <input v-model.number="draft.personalLimit" type="number" min="0" step="1" required :disabled="saving" />
      </label>
      <p class="muted">设为 0 时，系统暂停自动加入个人生词，学生仍可手动学习生词本。</p>
      <label class="reward-checkbox"><input v-model="draft.separateNewWordGoals" type="checkbox" :disabled="saving" /> 分别安排教材新词和个人生词</label>
      <p class="muted">开启后，个人生词单独计算。关闭时，个人生词占用每日新词总名额。</p>
      <label>每日建议学习时长（分钟，可留空）
        <input v-model.number="suggestedMinutes" type="number" min="1" max="1440" step="1" :disabled="saving" />
      </label>
      <label>单独设定旧词考核上限（可留空）<input v-model.number="reviewOverride" type="number" min="1" step="1" :disabled="saving" /></label>
      <p class="muted">常规最多 {{ limits.regular }} 个旧词，积压时最多 {{ limits.max }} 个。每顺延 1 个旧词，今日自动减少 1 个新词。</p>
      <p class="muted">原复习设置为每天 {{ draft.dailyReviewGoal }} 张，压力阈值 {{ draft.highPressure }} 张。需要沿用原上限时，可以填在上方。</p>
      <button class="button primary" type="submit" :disabled="saving" :aria-busy="saving || undefined">{{ saving ? '保存中…' : '保存设置' }}</button>
    </form>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error && !draft" class="button secondary" type="button" @click="retry++">重新读取</button>
  </section>
</template>

<style scoped>
.reward-settings { display: grid; align-content: start; gap: 10px; }
.reward-settings label { display: grid; gap: 4px; }
.reward-settings input[type='number'] {
  width: min(100%, 265px); min-height: 42px; padding: 6px 9px; border-radius: 8px;
  border: 1px solid var(--color-border); background: white; color: inherit;
}
.reward-settings .reward-checkbox { display: flex; align-items: center; gap: 7px; min-height: 44px; }
.reward-settings .button { justify-self: start; }
</style>
