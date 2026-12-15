<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { rewardDay } from '../../services/rewards/rules'
import { readDailyUnitPlan, saveDailyQuestUnit, selectableUnitWords } from '../../storage/repositories/daily-quests'
import { readStudentTextbook } from '../../storage/repositories/family'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'

const props = defineProps<{ studentId: string }>()
const directory = useTextbookDirectoryStore()
const date = ref(rewardDay())
const book = shallowRef<Awaited<ReturnType<typeof directory.loadBook>>>()
const plan = shallowRef<Awaited<ReturnType<typeof readDailyUnitPlan>>>()
const unitId = ref('')
const loading = ref(true)
const saving = ref(false)
const retry = ref(0)
const error = ref('')
const feedback = ref('')
const units = computed(() => book.value?.units.map((unit) => ({
  unit,
  available: plan.value ? selectableUnitWords(unit, plan.value.progress, plan.value.learned).length : 0,
})) ?? [])
const changed = computed(() => !!plan.value && unitId.value !== plan.value.unitId)
const automaticUnits = computed(() => {
  const current = plan.value
  if (!current?.quest || current.unitId || current.quest.textbookId !== book.value?.textbook.id) return ''
  return [...new Set(current.quest.words.filter(({ personal }) => !personal).map(({ title }) => title))].join('、')
})

watch([() => props.studentId, () => directory.vocabularyRevision, retry], async ([student], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  loading.value = true
  error.value = ''
  feedback.value = ''
  book.value = undefined
  plan.value = undefined
  date.value = rewardDay()
  try {
    const [index, preference] = await Promise.all([directory.load(), readStudentTextbook(student)])
    const id = index.textbooks.find((entry) => entry.id === preference)?.id ?? index.defaultTextbookId
    const [loaded, today] = await Promise.all([directory.loadBook(id), readDailyUnitPlan(student, id, date.value)])
    if (!current) return
    book.value = loaded
    plan.value = today
    unitId.value = today.unitId
  } catch {
    if (current) error.value = '今日单元读取失败。'
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

async function save() {
  const loaded = book.value
  if (!loaded || !changed.value || saving.value || plan.value?.goalCompleted) return
  const selected = loaded.units.find(({ id }) => id === unitId.value)
  if (unitId.value && !selected) return
  const student = props.studentId
  saving.value = true
  error.value = ''
  feedback.value = ''
  try {
    await saveDailyQuestUnit(student, loaded.textbook.id, date.value, selected)
    const updated = await readDailyUnitPlan(student, loaded.textbook.id, date.value)
    plan.value = updated
    unitId.value = updated.unitId
    feedback.value = selected ? `已指定「${selected.title}」。学生从今日任务进入后按新安排学习。`
      : '已恢复今日自动安排。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '今日单元保存失败。'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card daily-unit">
    <h2>指定今日学习单元</h2>
    <p v-if="loading" role="status">正在读取学生的今日计划…</p>
    <form v-else-if="book && plan" class="daily-unit" @submit.prevent="save">
      <p class="muted">{{ date }} · {{ book.textbook.title }}</p>
      <p v-if="automaticUnits" class="muted">当前自动安排：{{ automaticUnits }}</p>
      <label for="parent-daily-unit">今日教材新词</label>
      <select id="parent-daily-unit" v-model="unitId" :disabled="saving || plan.goalCompleted">
        <option value="">自动安排</option>
        <option v-for="{ unit, available } in units" :key="unit.id" :value="unit.id"
          :disabled="!available && unit.id !== plan.unitId">
          {{ unit.title }}{{ available ? '' : '（暂无新词）' }}
        </option>
        <option v-if="plan.unitId && !units.some(({ unit }) => unit.id === plan?.unitId)" :value="plan.unitId" disabled>
          已选单元不可用
        </option>
      </select>
      <p v-if="plan.goalCompleted" role="status">该学生今天已打卡，今日任务已结算。</p>
      <p v-else class="muted">仅适用于今天。保留已完成的新词、个人生词和复习安排。单元剩余新词不足时，按实际可学的数量安排。</p>
      <button class="button primary" type="submit" :disabled="saving || plan.goalCompleted || !changed" :aria-busy="saving || undefined">
        {{ saving ? '保存中…' : '保存今日单元' }}
      </button>
    </form>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error && !book" class="button secondary" type="button" @click="retry++">重新读取</button>
  </section>
</template>

<style scoped>
.daily-unit { display: grid; align-content: start; gap: 8px; }
.daily-unit label { font-weight: 700; }
.daily-unit select {
  width: min(100%, 420px); min-height: 44px; padding: 6px 8px;
  border: 1px solid var(--color-border); border-radius: 8px; color: var(--color-text); background: var(--color-surface);
}
.daily-unit .button { justify-self: start; }
</style>
