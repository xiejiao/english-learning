import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { localReviewDay, reviewVocabulary } from '../services/review/review-queue'
import { loadReviewRound, openReview, readMemoryCards, readReviewOverview, readReviewResult, revealReviewAnswer, submitReview } from '../storage/repositories/reviews'
import type { ReviewResponse } from '../types/review'
import { useFamilyStore } from './family'
import { usePersonalVocabularyStore } from './personal-vocabulary'
import { useTextbookStore } from './textbook'

export const useReviewStore = defineStore('review', () => {
  const family = useFamilyStore()
  const catalog = useTextbookStore()
  const personal = usePersonalVocabularyStore()
  const userId = computed(() => family.activeMember?.role === 'student' ? family.activeMember.id : undefined)
  const vocabulary = computed(() => reviewVocabulary(personal.reviewUnits))
  const scopes = (current: string) => [...new Set([current, ...personal.scopes])]
  const scope = computed(() => JSON.stringify([userId.value, catalog.textbook?.id]))
  const loadedScope = ref('')
  const currentDayStart = ref(localReviewDay(Date.now()).start)
  const data = ref<Awaited<ReturnType<typeof readReviewOverview>>>()
  const overview = computed(() => loadedScope.value === scope.value && data.value?.dayStart === currentDayStart.value ? data.value : undefined)
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  let sequence = 0

  function currentStudent() {
    if (!userId.value) throw new Error('请先选择学生')
    return userId.value
  }

  async function refresh(now = Date.now()) {
    const request = ++sequence
    currentDayStart.value = localReviewDay(now).start
    const key = scope.value
    const student = userId.value
    const textbook = catalog.textbook
    if (!student || !textbook) return
    if (!overview.value) status.value = 'loading'
    try {
      await personal.load()
      if (request !== sequence || key !== scope.value) return
      const result = await readReviewOverview(student, scopes(textbook.id), vocabulary.value, now)
      if (request !== sequence || key !== scope.value) return
      data.value = result
      loadedScope.value = key
      status.value = 'ready'
      return result
    } catch {
      if (request === sequence && key === scope.value) status.value = 'error'
    }
  }

  async function start() {
    const textbook = catalog.textbook
    if (!textbook) return undefined
    const student = currentStudent()
    await personal.load()
    if (student !== userId.value || catalog.textbook?.id !== textbook.id) return undefined
    const session = await openReview(student, scopes(textbook.id), textbook.isDemo, vocabulary.value, Date.now())
    if (student !== userId.value || catalog.textbook?.id !== textbook.id) return undefined
    void refresh()
    return session
  }

  async function submit(id: string, position: number, response: ReviewResponse) {
    const student = currentStudent()
    const result = await submitReview(student, id, position, response, Date.now())
    if (result && student === userId.value) void refresh()
    return result
  }

  watch(() => personal.reviewUnits, () => {
    if (overview.value) void refresh()
  })

  return {
    data, loadedScope, overview, scope, status, refresh, start,
    async memoryCards() {
      const student = currentStudent()
      const book = catalog.textbook?.id
      await personal.load()
      return book && student === userId.value ? readMemoryCards(student, scopes(book), vocabulary.value, Date.now()) : []
    },
    load: (id: string) => loadReviewRound(currentStudent(), id),
    reveal: (id: string, position: number) => revealReviewAnswer(currentStudent(), id, position),
    submit,
    result: (id: string) => readReviewResult(currentStudent(), id),
  }
})
