import { defineStore } from 'pinia'
import { listDetections } from '../services/assessment/detection'
import { personalPracticeUnits } from '../services/textbook/personal-vocabulary'
import { listAssessments, readAssessment } from '../storage/repositories/assessments'
import {
  listMistakes, practiceAvailability, retryAssessment, skipAssessmentQuestion, startAssessment, startUnitTestTask, submitAssessmentAnswer,
} from '../services/assessment/session'
import type { PracticeScope, SkipReason } from '../types/assessment'
import { useFamilyStore } from './family'
import { usePersonalVocabularyStore } from './personal-vocabulary'
import { useTextbookStore } from './textbook'

export const useAssessmentStore = defineStore('assessment', () => {
  const family = useFamilyStore()
  const catalog = useTextbookStore()
  const personal = usePersonalVocabularyStore()

  function getStudentId() {
    const member = family.activeMember
    if (member?.role !== 'student') throw new Error('请先选择学生成员')
    return member.id
  }

  function getTextbook() {
    if (!catalog.textbook) throw new Error('请先载入教材')
    return catalog.textbook
  }

  async function readSources() {
    const student = getStudentId()
    const textbook = getTextbook()
    await personal.load()
    if (student !== getStudentId() || textbook.id !== getTextbook().id) throw new Error('学习范围已切换')
    const units = personalPracticeUnits(personal.active, catalog.units)
    return {
      student, textbook, units, personalUnits: personalPracticeUnits(personal.active),
      textbookIds: [...new Set([textbook.id, ...personal.scopes])],
    }
  }

  return {
    list: (unitId?: string) => listAssessments(getStudentId(), unitId),
    load: (id: string) => readAssessment(getStudentId(), id),
    async available(scope: PracticeScope) {
      const sources = await readSources()
      return practiceAvailability(sources.student, sources, scope)
    },
    async start(scope: PracticeScope, count: number) {
      const sources = await readSources()
      return startAssessment(sources.student, sources.textbook, sources, scope, count)
    },
    startUnitTask(unitId: string) {
      return startUnitTestTask(getStudentId(), getTextbook(), catalog.units, unitId)
    },
    async retry(id: string, wrongOnly = false) {
      const { student, textbook, units } = await readSources()
      return retryAssessment(student, id, textbook, units, wrongOnly)
    },
    submit: (id: string, index: number, value: string) => submitAssessmentAnswer(getStudentId(), id, index, value),
    skip: (id: string, index: number, reason: SkipReason) => skipAssessmentQuestion(getStudentId(), id, index, reason),
    async mistakes() {
      const { student, units } = await readSources()
      return listMistakes(student, units)
    },
    async detections() {
      const { student, units } = await readSources()
      return listDetections(student, units)
    },
  }
})
