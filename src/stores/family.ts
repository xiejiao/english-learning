import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { getDemoFamily, withDefaultFamily } from '../storage/demo-family'
import { readFamily, saveActiveMember, saveMember, updateStudentProfile } from '../storage/repositories/family'
import type { AvatarTone, FamilyMember } from '../types/family'

export const useFamilyStore = defineStore('family', () => {
  const members = ref(getDemoFamily())
  const activeId = ref<string>()
  const activeMember = computed(() => members.value.find((member) => member.id === activeId.value))
  const students = computed(() => members.value.filter(({ role }) => role === 'student'))
  const managedStudentId = ref<string>()
  const managedStudent = computed(() => students.value.find(({ id }) => id === managedStudentId.value) ?? students.value[0])
  const storageError = ref('')
  let initialization: Promise<void> | undefined

  function initialize() {
    initialization ??= readFamily().then((saved) => {
      members.value = withDefaultFamily(saved.members)
      activeId.value ??= saved.activeId
    }).catch(() => {
      storageError.value = '暂时无法读取本地家庭数据。'
      initialization = undefined
    })
    return initialization
  }

  async function select(member: FamilyMember) {
    activeId.value = member.id
    try {
      await saveActiveMember(member.id)
      storageError.value = ''
    } catch {
      storageError.value = '暂时无法记住当前成员，下次打开时可能需要重新选择。'
    }
  }

  async function addStudent(name: string, tone: AvatarTone) {
    const member: FamilyMember = {
      id: `student-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`,
      name: studentName(name),
      role: 'student',
      tone,
    }
    await saveMember(member)
    members.value.push(member)
    return member
  }

  function studentName(value: string) {
    const name = value.trim()
    if (!name || name.length > 12) throw new Error('请输入 1 至 12 个字符的昵称。')
    return name
  }

  async function editStudent(id: string, name: string, tone: AvatarTone) {
    const member = await updateStudentProfile(id, studentName(name), tone)
    members.value = members.value.map((entry) => entry.id === id ? member : entry)
  }

  function selectManagedStudent(id: string) {
    if (students.value.some((student) => student.id === id)) managedStudentId.value = id
  }

  return { members, activeId, activeMember, students, managedStudent, storageError, initialize, select, addStudent, editStudent, selectManagedStudent }
})
