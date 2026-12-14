import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { loadTextbook } from '../services/textbook/catalog'
import { readStudentTextbook, saveStudentTextbook } from '../storage/repositories/family'
import { useFamilyStore } from './family'
import { useTextbookDirectoryStore } from './textbook-directory'

export const useTextbookStore = defineStore('textbook', () => {
  const family = useFamilyStore()
  const directory = useTextbookDirectoryStore()
  const studentId = computed(() => family.activeMember?.role === 'student' ? family.activeMember.id : undefined)
  const loadedFor = ref<string>()
  let loadedRevision = -1
  const data = shallowRef<Awaited<ReturnType<typeof loadTextbook>>>()
  const current = computed(() => studentId.value === loadedFor.value ? data.value : undefined)
  const textbook = computed(() => current.value?.textbook)
  const units = computed(() => current.value?.units ?? [])
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const switchError = ref('')
  let sequence = 0

  async function readForStudent(id: string, selectedId?: string) {
    const request = ++sequence
    const revision = directory.vocabularyRevision
    status.value = 'loading'
    switchError.value = ''

    try {
      const [index, preference] = await Promise.all([
        directory.load(),
        selectedId ?? readStudentTextbook(id),
      ])
      const bookId = index.textbooks.find((book) => book.id === preference)?.id ?? index.defaultTextbookId
      const book = await directory.loadBook(bookId)
      if (request !== sequence || id !== studentId.value) return
      if (selectedId === bookId) await saveStudentTextbook(id, bookId)
      if (request !== sequence || id !== studentId.value) return
      data.value = book
      loadedFor.value = id
      loadedRevision = revision
      status.value = 'ready'
    } catch {
      if (request !== sequence || id !== studentId.value) return
      status.value = current.value ? 'ready' : 'error'
      if (selectedId) switchError.value = '教材切换失败，请重试。'
    }
  }

  async function load() {
    const id = studentId.value
    if (id && (!current.value || status.value === 'error' || loadedRevision !== directory.vocabularyRevision)) await readForStudent(id)
  }

  async function select(bookId: string) {
    const id = studentId.value
    if (!id || status.value === 'loading' || textbook.value?.id === bookId
      || !directory.directory?.textbooks.some((book) => book.id === bookId)) return
    await readForStudent(id, bookId)
  }

  return { textbook, units, status, switchError, load, select }
})
