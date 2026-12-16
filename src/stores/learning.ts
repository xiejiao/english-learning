import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import {
  activeStudyFor, DAILY_NEW_WORD_GOAL,
  newPersonalWords, selectNewWords, studyWordKey,
} from '../services/learning/new-words'
import { startStudy } from '../services/learning/session'
import { localReviewDay } from '../services/review/review-queue'
import { materializeDailyWords, prepareDailyQuest, watchDailyQuestUnit } from '../storage/repositories/daily-quests'
import { rewardDay, rewardWordKey } from '../services/rewards/rules'
import { completeStudyWord, finishStudySession, moveStudySession, readStudySession, readStudySnapshot, saveDailyWordGoal } from '../storage/repositories/learning'
import type { StudyMode, StudySnapshot } from '../types/learning'
import type { DailyQuest } from '../types/rewards'
import type { Unit } from '../types/textbook'
import { useFamilyStore } from './family'
import { usePersonalVocabularyStore } from './personal-vocabulary'
import { useReviewStore } from './review'
import { useTextbookStore } from './textbook'

function assignmentFor(plan?: DailyQuest) {
  const unitId = plan?.preferredUnitId ?? (plan?.spellingPlan ? plan.words[0]?.unitId : undefined)
  return plan && unitId ? {
    day: plan.day, unitId, planKey: JSON.stringify(plan.words.map(rewardWordKey)),
  } : undefined
}

export const useLearningStore = defineStore('learning', () => {
  const family = useFamilyStore()
  const catalog = useTextbookStore()
  const personal = usePersonalVocabularyStore()
  const review = useReviewStore()
  const snapshot = ref<StudySnapshot>()
  const loadedFor = ref('')
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const today = ref(rewardDay())
  const studentId = computed(() => family.activeMember?.role === 'student' ? family.activeId : undefined)
  const context = computed(() => studentId.value && catalog.textbook ? JSON.stringify([studentId.value, catalog.textbook.id]) : '')
  const current = computed(() => loadedFor.value === context.value ? snapshot.value : undefined)
  const progress = computed(() => current.value?.progress ?? [])
  const dailyGoal = computed(() => current.value?.dailyGoal ?? DAILY_NEW_WORD_GOAL)
  const suggestedStudyMinutes = computed(() => current.value?.suggestedStudyMinutes)
  const personalProgress = computed(() => current.value?.personalProgress ?? [])
  const personalActive = computed(() => current.value?.personalActive)
  const canLearnPersonal = computed(() => newPersonalWords(personal.studyWords, personalProgress.value).length > 0)
  const activeGroups = computed(() => {
    const data = current.value
    return data ? [...(data.active ? [data.active] : []), ...data.activeAssignments] : []
  })
  const latestCompleted = computed(() => current.value?.latestCompleted)
  const learned = computed(() => progress.value.filter((entry) => entry.firstLearnedAt))
  const learnedKeys = computed(() => new Set(learned.value.map((entry) => studyWordKey(entry.unitId, entry.wordId))))
  const questSnapshot = shallowRef<Awaited<ReturnType<typeof prepareDailyQuest>>>()
  const questError = ref(false)
  const quest = computed(() => {
    const state = questSnapshot.value
    return state && state.quest.userId === studentId.value && state.quest.textbookId === catalog.textbook?.id
      && state.quest.day === today.value ? state : undefined
  })
  const dailyAssignment = computed(() => assignmentFor(quest.value?.quest))
  const activeSession = computed(() => activeStudyFor(activeGroups.value, 'new', undefined, dailyAssignment.value))
  const reviewFirst = computed(() => quest.value?.quest.spellingPlan
    ? !!quest.value.reviewWork?.initialOldReady : !!(review.overview?.ready || review.overview?.activeId))
  const plannedWords = computed(() => quest.value ? materializeDailyWords(quest.value.quest, catalog.units, personal.studyWords,
    [...learned.value, ...personalProgress.value.filter((word) => word.firstLearnedAt)]) : [])
  const nextWord = computed(() => !reviewFirst.value && review.overview ? plannedWords.value[0] : undefined)
  const currentUnitId = computed(() => {
    const session = activeSession.value
    return (session && session.items[session.position]?.unitId)
      ?? plannedWords.value[0]?.unitId ?? selectNewWords(catalog.units, progress.value, 1)[0]?.unitId
  })
  let loadVersion = 0
  let questVersion = 0

  function refreshDay(now = Date.now()) {
    today.value = rewardDay(new Date(now))
  }

  async function refreshQuest() {
    const version = ++questVersion
    const key = context.value
    const userId = studentId.value
    const textbookId = catalog.textbook?.id
    const now = Date.now()
    refreshDay(now)
    const overview = review.overview
    if (!userId || !textbookId || overview?.dayStart !== localReviewDay(now).start) return
    try {
      const result = await prepareDailyQuest(userId, textbookId, catalog.units, personal.studyWords, overview.queue, now)
      if (version === questVersion && key === context.value) {
        questSnapshot.value = result
        questError.value = false
      }
      return key === context.value && result.quest.day === today.value ? result : undefined
    } catch {
      if (version === questVersion && key === context.value) questError.value = true
    }
  }

  watch([() => review.overview, () => personal.studyWords], () => void refreshQuest())
  watch([studentId, () => catalog.textbook?.id, today], ([userId, bookId, day], _, onCleanup) => {
    if (!userId || !bookId) return
    const subscription = watchDailyQuestUnit(userId, day, bookId).subscribe({
      next() { void refreshQuest() },
      error() { questError.value = true },
    })
    onCleanup(() => subscription.unsubscribe())
  }, { immediate: true })

  async function load() {
    const version = ++loadVersion
    const key = context.value
    const userId = studentId.value
    const textbookId = catalog.textbook?.id
    if (!userId || !textbookId) {
      status.value = 'idle'
      return
    }

    refreshDay()
    if (!current.value) status.value = 'loading'
    try {
      await personal.load()
      if (version !== loadVersion || key !== context.value) return
      const result = await readStudySnapshot(userId, textbookId, personal.trackedWords)
      if (version !== loadVersion || key !== context.value) return
      snapshot.value = result
      loadedFor.value = key
      status.value = 'ready'
    } catch {
      if (version === loadVersion && key === context.value) status.value = 'error'
    }
  }

  function countInUnit(unit: Unit) {
    return unit.words.filter(({ id }) => learnedKeys.value.has(studyWordKey(unit.id, id))).length
  }

  function hasNewWords(unit: Unit) {
    return selectNewWords([unit], progress.value, 1).length > 0
  }

  function overviewForUnit(unitId: string) {
    return current.value?.activeOverviews?.find((session) => session.unitId === unitId)
  }

  function activeForUnit(unitId: string) {
    return activeStudyFor(activeGroups.value, 'new', unitId)
  }

  function progressForWord(unitId: string, wordId: string) {
    return progress.value.find((entry) => entry.unitId === unitId && entry.wordId === wordId)
  }

  async function setDailyGoal(goal: number) {
    const userId = studentId.value
    const key = context.value
    if (!userId) throw new Error('请先选择学生')
    await saveDailyWordGoal(userId, goal)
    if (key === context.value) {
      if (current.value) snapshot.value = { ...current.value, dailyGoal: goal }
      await load()
    }
  }

  async function start(unitId?: string, mode: StudyMode = 'new') {
    const userId = studentId.value
    const textbook = catalog.textbook
    const key = context.value
    if (!userId || !textbook) return undefined
    await personal.load()
    const daily = !unitId && mode === 'new'
    const queue = daily ? await review.refresh() : undefined
    if (key !== context.value) return undefined
    if (daily && !queue && (review.status !== 'ready' || !review.overview)) throw new Error('暂时无法确认待复习数量。')
    const due = queue ?? review.overview
    const todayPlan = daily ? await refreshQuest() : undefined
    if (key !== context.value) return undefined
    const reviewRequired = todayPlan?.quest.spellingPlan ? !!todayPlan.reviewWork?.initialOldReady : !!(due?.ready || due?.activeId)
    if (daily && !todayPlan && !activeSession.value && !reviewRequired) throw new Error('暂时无法读取今日计划。')
    const planned = todayPlan && !reviewRequired
      ? materializeDailyWords(todayPlan.quest, catalog.units, personal.studyWords, []) : []
    const assignment = daily ? assignmentFor(todayPlan?.quest ?? quest.value?.quest) : undefined
    const session = await startStudy(userId, textbook, catalog.units, unitId, mode,
      personal.studyWords, personal.trackedWords, planned, assignment)
    if (key !== context.value) return undefined
    await load()
    return key === context.value ? session : undefined
  }

  async function move(id: string, position: number, offset: -1 | 1) {
    const userId = studentId.value
    const key = context.value
    if (!userId) return undefined
    const session = await moveStudySession(userId, id, position, offset)
    if (key === context.value) await load()
    return session
  }

  async function completeWord(id: string, position: number) {
    const userId = studentId.value
    const key = context.value
    if (!userId) return undefined
    const session = await completeStudyWord(userId, id, position)
    if (key === context.value) {
      await load()
      if (session?.status === 'completed' && key === context.value) void review.refresh()
    }
    return session
  }

  async function finish(id: string) {
    const userId = studentId.value
    const key = context.value
    if (!userId) return undefined
    const session = await finishStudySession(userId, id)
    if (key === context.value) {
      await Promise.all([load(), refreshQuest()])
      if (key === context.value) void review.refresh()
    }
    return session
  }

  async function readResult(id: string) {
    return studentId.value ? readStudySession(studentId.value, id) : undefined
  }

  return {
    snapshot, loadedFor, status, dailyGoal, suggestedStudyMinutes, today,
    activeSession, activeForUnit, latestCompleted, currentUnitId, nextWord, personalActive,
    canLearnPersonal, reviewFirst, reviewReady: computed(() => !!review.overview), quest, questError, refreshQuest,
    reviewLoadError: computed(() => review.status === 'error'),
    viewedCount: computed(() => progress.value.length),
    learnedCount: computed(() => learned.value.length),
    refreshDay, load, countInUnit, hasNewWords, overviewForUnit, progressForWord, setDailyGoal, start, move, completeWord, finish, readResult,
  }
})
