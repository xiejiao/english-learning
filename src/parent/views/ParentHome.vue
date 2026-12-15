<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { onMounted, ref, shallowRef, watch } from 'vue'
import { ElCard } from 'element-plus'
import 'element-plus/es/components/card/style/css'
import MemberAvatar from '../../shared/components/MemberAvatar.vue'
import { selectNewWords, studyWordKey } from '../../services/learning/new-words'
import { readStudentTextbook } from '../../storage/repositories/family'
import { readStudySnapshot } from '../../storage/repositories/learning'
import { listPersonalEntries } from '../../storage/repositories/personal-vocabulary'
import { useFamilyStore } from '../../stores/family'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'

const family = useFamilyStore()
const directory = useTextbookDirectoryStore()
const summary = shallowRef<Awaited<ReturnType<typeof studentSummary>>>()
const summaryError = ref(false)
const retry = ref(0)

async function studentSummary(studentId: string) {
  const [index, preference] = await Promise.all([directory.load(), readStudentTextbook(studentId)])
  const preferredBook = index.textbooks.find(({ id }) => id === preference)?.id ?? index.defaultTextbookId
  const { textbook, units } = await directory.loadBook(preferredBook)
  const [snapshot, personal] = await Promise.all([readStudySnapshot(studentId, textbook.id), listPersonalEntries(studentId)])
  const current = snapshot.active?.items[snapshot.active.position]
  const nextUnitId = current?.unitId ?? selectNewWords(units, snapshot.progress, 1)[0]?.unitId
  const currentUnit = units.find(({ id }) => id === nextUnitId)?.title ?? current?.unitTitle
  const learned = new Set(snapshot.progress.filter(({ firstLearnedAt }) => !!firstLearnedAt)
    .map(({ unitId, wordId }) => studyWordKey(unitId, wordId)))
  return {
    textbook, currentUnit,
    started: units.reduce((count, unit) => count + unit.words.filter(({ id }) => learned.has(studyWordKey(unit.id, id))).length, 0),
    total: units.reduce((count, { words }) => count + words.length, 0),
    personal: personal.filter(({ archivedAt }) => !archivedAt).length,
  }
}

watch([() => family.managedStudent?.id, retry], async ([id], _, onCleanup) => {
  summary.value = undefined
  summaryError.value = false
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const result = await studentSummary(id)
    if (current) summary.value = result
  } catch {
    if (current) summaryError.value = true
  }
}, { immediate: true })

function loadDirectory() {
  void directory.load().catch(() => {})
}

onMounted(loadDirectory)
</script>

<template>
  <header class="page-heading">
    <h1>学习概况</h1>
  </header>
  <div class="parent-grid">
    <ElCard shadow="never">
      <template #header><h2>当前学生</h2></template>
      <div class="parent-summary">
        <div v-if="family.managedStudent" class="summary-student"><MemberAvatar :member="family.managedStudent" /><strong>{{ family.managedStudent.name }}</strong></div>
        <p v-else class="muted">暂无学生成员。</p>
        <div v-if="summaryError" class="state" role="alert">
          <p>学习概况读取失败。</p>
          <button class="button secondary" type="button" @click="retry++">重新读取</button>
        </div>
        <p v-else-if="family.managedStudent && !summary" class="muted" role="status">正在读取学习概况…</p>
        <template v-else-if="summary">
          <ActionLink class="summary-book" :to="{ name: 'parent-vocabulary', query: { book: summary.textbook.id } }">{{ summary.textbook.title }}</ActionLink>
          <p v-if="summary.currentUnit" class="muted">当前单元 {{ summary.currentUnit }}</p>
          <dl class="stat-grid">
            <div><dt>本册已学习</dt><dd>{{ summary.started }} / {{ summary.total }}</dd></div>
            <div><dt>个人生词</dt><dd>{{ summary.personal }}</dd></div>
          </dl>
        </template>
        <div class="actions">
          <ActionLink v-if="family.managedStudent" class="button primary" :to="{ name: 'parent-learning-report' }">查看学习报告</ActionLink>
          <ActionLink class="button secondary" :to="{ name: 'parent-students' }">学生管理</ActionLink>
          <ActionLink class="button secondary" :to="{ name: 'parent-goals' }">学习目标与计划</ActionLink>
          <ActionLink v-if="family.managedStudent" class="button secondary" :to="{ name: 'parent-personal-vocabulary' }">查看生词本</ActionLink>
        </div>
      </div>
    </ElCard>
    <ElCard shadow="never">
      <template #header><h2>教材词表</h2></template>
      <div v-if="directory.status === 'error'" class="parent-textbook" role="alert">
        <p>教材目录读取失败。</p>
        <button class="button secondary" type="button" @click="loadDirectory">重新加载</button>
      </div>
      <p v-else-if="!directory.directory" role="status">正在读取教材目录…</p>
      <div v-else class="parent-textbook">
        <ActionLink v-for="book in directory.directory.textbooks" :key="book.id" class="button secondary"
          :to="{ name: 'parent-vocabulary', query: { book: book.id } }">
          {{ book.title }}
        </ActionLink>
      </div>
    </ElCard>
  </div>
</template>

<style scoped>
.parent-summary { display: grid; gap: 8px; }
.summary-student { display: flex; align-items: center; gap: 8px; }
.summary-book { color: var(--color-primary-strong); text-decoration: underline; }
.parent-summary .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); margin: 0; }
</style>
