import { defineStore } from 'pinia'
import { computed, shallowRef } from 'vue'
import { personalPracticeUnits, resolvePersonalEntry } from '../services/textbook/personal-vocabulary'
import { listPersonalEntries } from '../storage/repositories/personal-vocabulary'
import { PERSONAL_SCOPE, PERSONAL_TITLE, type PersonalEntry, type PersonalMaterial } from '../types/personal-vocabulary'
import type { StudyWord } from '../types/learning'
import { useFamilyStore } from './family'
import { useTextbookDirectoryStore } from './textbook-directory'

export const usePersonalVocabularyStore = defineStore('personal-vocabulary', () => {
  const family = useFamilyStore()
  const directory = useTextbookDirectoryStore()
  const studentId = computed(() => family.activeMember?.role === 'student' ? family.activeMember.id : undefined)
  const bookData = shallowRef<Awaited<ReturnType<typeof directory.loadBooks>>>([])
  const cache = shallowRef<{ userId: string; entries: PersonalEntry[] }>()
  const materials = computed(() => cache.value && cache.value.userId === studentId.value
    ? cache.value.entries.map((entry) => resolvePersonalEntry(entry, bookData.value)) : [])
  const active = computed(() => materials.value.filter(({ entry, unit }) =>
    !entry.archivedAt && (entry.reference.textbookId === PERSONAL_SCOPE || !!unit)))
  const toStudyWord = ({ entry, word, textbookTitle, unit }: PersonalMaterial): StudyWord => ({
    textbookId: entry.reference.textbookId, unitId: entry.reference.unitId, word, personal: true,
    unitTitle: unit && textbookTitle ? `${textbookTitle} · ${unit.title}` : PERSONAL_TITLE,
  })
  const trackedWords = computed(() => materials.value.map(toStudyWord))
  const studyWords = computed(() => active.value
    .filter(({ word }) => word.meanings.length)
    .map(toStudyWord))
  const scopes = computed(() => [PERSONAL_SCOPE, ...bookData.value.map(({ textbook }) => textbook.id)])
  const reviewUnits = computed(() => personalPracticeUnits(active.value, bookData.value.flatMap(({ units }) => units)))
  let request: { userId: string; revision: number; ready: Promise<void> } | undefined
  let loadedRevision = -1

  function load(force = false) {
    const userId = studentId.value
    const revision = directory.vocabularyRevision
    if (!userId) return Promise.resolve()
    if (!force && request?.userId === userId && request.revision === revision) return request.ready
    if (!force && cache.value?.userId === userId && loadedRevision === revision) return Promise.resolve()
    const ready: Promise<void> = Promise.all([directory.loadBooks(), listPersonalEntries(userId)]).then(([books, entries]) => {
      if (request?.ready !== ready || userId !== studentId.value) return
      bookData.value = books
      cache.value = { userId, entries }
      loadedRevision = revision
    }).finally(() => {
      if (request?.ready === ready) request = undefined
    })
    request = { userId, revision, ready }
    return ready
  }

  function invalidate(userId: string) {
    if (cache.value?.userId === userId) cache.value = undefined
  }

  return { active, studyWords, trackedWords, scopes, reviewUnits, load, invalidate }
})
