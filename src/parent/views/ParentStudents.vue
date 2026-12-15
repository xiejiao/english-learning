<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { computed, nextTick, ref } from 'vue'
import MemberAvatar from '../../shared/components/MemberAvatar.vue'
import { useFamilyStore } from '../../stores/family'
import type { AvatarTone, FamilyMember } from '../../types/family'

const family = useFamilyStore()
const editingId = ref<string>()
const name = ref('')
const tone = ref<AvatarTone>('blue')
const busy = ref(false)
const feedback = ref('')
const error = ref('')
const input = ref<HTMLInputElement>()
const formTitle = computed(() => editingId.value ? '编辑学生资料' : '新增学生')

async function edit(student?: FamilyMember) {
  editingId.value = student?.id ?? ''
  name.value = student?.name ?? ''
  tone.value = student?.tone ?? 'blue'
  error.value = ''
  feedback.value = ''
  await nextTick()
  input.value?.focus()
}

async function save() {
  if (busy.value || editingId.value === undefined || !name.value.trim()) return
  busy.value = true
  error.value = ''
  try {
    if (editingId.value) {
      await family.editStudent(editingId.value, name.value, tone.value)
      feedback.value = '学生资料已保存。'
    } else {
      const student = await family.addStudent(name.value, tone.value)
      family.selectManagedStudent(student.id)
      feedback.value = '已新增学生。'
    }
    editingId.value = undefined
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '学生资料保存失败，请重试。'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <header class="page-heading"><h1>学生管理</h1></header>
  <div class="parent-student-list">
    <section class="card parent-student-list">
      <div class="metric-row">
        <h2>学生成员</h2>
        <button class="button primary" type="button" :disabled="busy" @click="edit()">新增学生</button>
      </div>
      <p v-if="family.storageError" role="alert">{{ family.storageError }}</p>
      <p v-if="feedback" role="status">{{ feedback }}</p>
      <ul v-if="family.students.length" class="parent-student-rows">
        <li v-for="student in family.students" :key="student.id" class="metric-row">
          <div class="parent-student-identity">
            <MemberAvatar :member="student" />
            <strong>{{ student.name }}</strong>
            <small v-if="student.id === family.managedStudent?.id" class="muted">当前查看</small>
          </div>
          <div class="actions">
            <ActionLink class="button secondary" :to="{ name: 'parent-home' }" @activate="family.selectManagedStudent(student.id)">学习概况</ActionLink>
            <button class="button secondary" type="button" :disabled="busy" @click="edit(student)">编辑资料</button>
          </div>
        </li>
      </ul>
      <p v-else class="muted">暂无学生成员。</p>
    </section>

    <form v-if="editingId !== undefined" class="card member-form" @submit.prevent="save">
      <h2>{{ formTitle }}</h2>
      <label for="parent-student-name">昵称</label>
      <input id="parent-student-name" ref="input" v-model="name" maxlength="12" required :disabled="busy" autocomplete="off" />
      <label for="parent-student-tone">头像颜色</label>
      <select id="parent-student-tone" v-model="tone" :disabled="busy">
        <option value="blue">蓝色</option><option value="violet">紫色</option><option value="green">绿色</option>
      </select>
      <div class="actions">
        <button type="submit" class="button primary" :disabled="busy || !name.trim()" :aria-busy="busy || undefined">{{ busy ? '保存中…' : '保存' }}</button>
        <button type="button" class="button secondary" :disabled="busy" @click="editingId = undefined">取消</button>
      </div>
      <p v-if="error" class="assessment-error" role="alert">{{ error }}</p>
    </form>
  </div>
</template>

<style scoped>
.parent-student-list, .parent-student-rows { display: grid; gap: 12px; }
.parent-student-rows { list-style: none; margin: 0; padding: 0; }
.parent-student-rows li { padding-top: 10px; border-top: 1px solid var(--color-border); }
.parent-student-identity { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
</style>
