<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useFamilyStore } from '../../stores/family'
import type { AvatarTone, FamilyMember } from '../../types/family'
import AppBrand from '../components/AppBrand.vue'
import AppIcon from '../components/AppIcon.vue'
import MemberAvatar from '../components/MemberAvatar.vue'

const family = useFamilyStore()
const router = useRouter()
const showForm = ref(false)
const nickname = ref('')
const tone = ref<AvatarTone>('blue')
const nameInput = ref<HTMLInputElement>()
const addButton = ref<HTMLButtonElement>()
const busy = ref(false)
const enteringId = ref('')
const saveError = ref('')

async function enter(member: FamilyMember) {
  if (busy.value) return
  busy.value = true
  enteringId.value = member.id
  try {
    await family.select(member)
    // Route load failures are displayed by the app shell.
    await router.push({ name: 'student-home' }).catch(() => {})
  } finally {
    enteringId.value = ''
    busy.value = false
  }
}

async function openForm() {
  showForm.value = true
  await nextTick()
  nameInput.value?.focus()
}

async function closeForm() {
  showForm.value = false
  nickname.value = ''
  saveError.value = ''
  tone.value = 'blue'
  await nextTick()
  addButton.value?.focus()
}

async function save() {
  if (busy.value) return
  if (!nickname.value.trim()) {
    nameInput.value?.focus()
    return
  }
  busy.value = true
  saveError.value = ''
  try {
    await family.addStudent(nickname.value.trim(), tone.value)
  } catch {
    saveError.value = '成员保存失败，请重试。'
    return
  } finally {
    busy.value = false
  }
  await closeForm()
}
</script>

<template>
  <header class="site-header">
    <div class="container header-row"><AppBrand /></div>
  </header>
  <main class="container family-page">
    <div class="family-intro">
      <div class="family-symbol"><AppIcon name="users" :size="32" /></div>
      <h1>今天谁来学习？</h1>
      <p>选择学生，进入自己的学习空间。</p>
    </div>

    <div class="family-grid" aria-label="学生">
      <button v-for="member in family.students" :key="member.id" class="card member-card" type="button"
        :disabled="busy" :aria-busy="enteringId === member.id || undefined" @click="enter(member)">
        <MemberAvatar :member="member" />
        <strong>{{ member.name }}</strong>
        <span>{{ enteringId === member.id ? '正在进入…' : '进入学生端' }}</span>
      </button>
      <button v-if="!showForm" ref="addButton" class="card member-card add-member" type="button" :disabled="busy" @click="openForm">
        <span class="avatar"><AppIcon name="plus" :size="26" /></span>
        <strong>添加成员</strong>
        <span>新建学生档案</span>
      </button>
    </div>

    <form v-if="showForm" class="card member-form" @submit.prevent="save">
      <h2>添加学生</h2>
      <label for="nickname">昵称</label>
      <input id="nickname" ref="nameInput" v-model="nickname" maxlength="12" required autocomplete="off" />
      <label for="avatar-tone">头像颜色</label>
      <select id="avatar-tone" v-model="tone">
        <option value="blue">蓝色</option>
        <option value="violet">紫色</option>
        <option value="green">绿色</option>
      </select>
      <div class="actions">
        <button class="button primary" type="submit" :disabled="busy || !nickname.trim()">添加成员</button>
        <button class="button secondary" type="button" :disabled="busy" @click="closeForm">取消</button>
      </div>
      <p v-if="saveError" role="alert">{{ saveError }}</p>
    </form>
    <p v-if="family.storageError" class="family-note" role="alert">{{ family.storageError }}</p>
    <p v-else class="family-note">家庭成员和自测记录保存在当前浏览器。</p>
  </main>
</template>
