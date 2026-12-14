import { addAssessment, listAssessments, readAssessment, recordAnswer } from '../../storage/repositories/assessments'
import { readProgressForBooks } from '../../storage/repositories/learning'
import type { AssessmentSession, Mistake, PracticeScope, PracticeWord, SkipReason } from '../../types/assessment'
import type { Textbook, Unit } from '../../types/textbook'
import { firstStudyDay, localStudyDay } from '../learning/new-words'
import { countPracticeWords, generateQuestions, gradeAnswer, practiceWordKey, questionKinds } from './questions'

export const DEFAULT_PRACTICE_COUNT = 10

export function assessmentScope(session: AssessmentSession): PracticeScope {
  if (session.scopeType === 'today' || session.scopeType === 'mistakes' || session.scopeType === 'personal') return { type: session.scopeType }
  return { type: 'unit', unitId: session.unitId ?? '' }
}

export function assessmentTitle(session: AssessmentSession) {
  if (session.scopeType === 'today') return '今日新词练习'
  if (session.scopeType === 'mistakes') return '错词练习'
  if (session.scopeType === 'personal') return '生词本练习'
  return session.unitTitle ?? '单元自测'
}

export function assessmentSetupRoute(scope: PracticeScope) {
  return scope.type === 'unit'
    ? { name: 'student-assessment', params: { unitId: scope.unitId }, query: {} }
    : { name: 'student-assessment', params: { unitId: '' }, query: { scope: scope.type } }
}

export function wrongAnswers(session: AssessmentSession) {
  return session.questions.flatMap((question, index) => {
    const answer = session.answers[index]
    return answer && !answer.skipReason && !answer.correct ? [{ question, answer }] : []
  })
}

export function scoreAssessment(session: AssessmentSession) {
  const summarize = (answers: AssessmentSession['answers'], total: number) => {
    const skipped = answers.filter((answer) => answer.skipReason).length
    const submitted = answers.length - skipped
    const correct = answers.filter((answer) => !answer.skipReason && answer.correct).length
    return { total, submitted, correct, wrong: submitted - correct, skipped, percent: submitted ? Math.round(correct / submitted * 100) : undefined }
  }

  const breakdown = questionKinds.flatMap((kind) => {
    const indexes = session.questions.flatMap((question, index) => question.kind === kind ? [index] : [])
    return indexes.length ? [{
      kind,
      ...summarize(indexes.flatMap((index) => session.answers[index] ? [session.answers[index]] : []), indexes.length),
    }] : []
  })
  return { ...summarize(session.answers, session.questions.length), breakdown }
}

function textbookWords(units: Unit[]) {
  return units.flatMap((unit) => unit.words.map((word) => ({ unitId: unit.id, word })))
}

function mistakeHistory(sessions: AssessmentSession[], bank: PracticeWord[]) {
  const existing = new Map(bank.map(({ unitId, word }) => [practiceWordKey(unitId, word.id), word]))
  const mistakes = new Map<string, Mistake>()
  for (const session of sessions) {
    for (const { question, answer } of wrongAnswers(session)) {
      const unitId = question.unitId ?? session.unitId
      if (!unitId) continue
      const key = practiceWordKey(unitId, question.wordId)
      const word = existing.get(key)
      if (!word) continue
      const partOfSpeech = question.partOfSpeech ?? word.meanings.find(({ zh }) => zh.trim() === question.meaning)?.partOfSpeech

      const entry: Mistake = mistakes.get(key) ?? {
        unitId, wordId: question.wordId, word: question.word, meaning: question.meaning, partOfSpeech,
        count: 0, lastWrongAt: answer.answeredAt, byKind: {},
      }
      entry.count++
      entry.byKind[question.kind] = (entry.byKind[question.kind] ?? 0) + 1
      if (answer.answeredAt > entry.lastWrongAt) {
        entry.word = question.word
        entry.meaning = question.meaning
        entry.partOfSpeech = partOfSpeech
        entry.lastWrongAt = answer.answeredAt
      }
      mistakes.set(key, entry)
    }
  }
  return [...mistakes.values()].sort((a, b) => b.lastWrongAt.localeCompare(a.lastWrongAt))
}

export async function listMistakes(userId: string, units: Unit[]) {
  return mistakeHistory(await listAssessments(userId), textbookWords(units))
}

interface PracticeSources {
  units: Unit[]
  personalUnits: Unit[]
  textbookIds: string[]
}

async function scopeWords(userId: string, sources: PracticeSources, scope: PracticeScope) {
  const { units, personalUnits, textbookIds } = sources
  const bank = textbookWords(units)
  if (scope.type === 'unit') return { bank, targets: bank.filter(({ unitId }) => unitId === scope.unitId) }
  if (scope.type === 'personal') return {
    bank, targets: textbookWords(personalUnits).filter(({ word }) => word.meanings.some(({ zh }) => zh.trim())),
  }
  const keys = new Set<string>()
  if (scope.type === 'today') {
    const today = localStudyDay()
    const progress = await readProgressForBooks(userId, textbookIds)
    for (const entry of progress) {
      if (firstStudyDay(entry) === today) keys.add(practiceWordKey(entry.unitId, entry.wordId))
    }
  } else {
    const mistakes = mistakeHistory(await listAssessments(userId), bank)
    for (const word of mistakes) keys.add(practiceWordKey(word.unitId, word.wordId))
  }
  return { bank, targets: bank.filter(({ unitId, word }) => keys.has(practiceWordKey(unitId, word.id))) }
}

export async function practiceAvailability(userId: string, sources: PracticeSources, scope: PracticeScope) {
  const { targets } = await scopeWords(userId, sources, scope)
  return countPracticeWords(targets)
}

async function createSession(
  userId: string, textbook: Textbook, units: Unit[], scope: PracticeScope,
  targets: PracticeWord[], bank: PracticeWord[], count: number, retryOf?: string,
) {
  const requested = Number.isFinite(count) ? Math.max(1, Math.floor(count)) : DEFAULT_PRACTICE_COUNT
  const { questions, generation } = generateQuestions(targets, bank, requested)
  if (!questions.length) return { generation, session: undefined }

  const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
  const now = new Date().toISOString()
  const unit = scope.type === 'unit' ? units.find((entry) => entry.id === scope.unitId) : undefined
  const session: AssessmentSession = {
    schemaVersion: 2,
    id, userId, textbookId: textbook.id, textbookTitle: textbook.title, isDemo: textbook.isDemo,
    scopeType: scope.type, unitId: unit?.id, unitTitle: unit?.title, retryOf, generation,
    createdAt: now, updatedAt: now,
    questions: questions.map((question, index) => ({ ...question, id: `${id}:${index + 1}` })),
    answers: [],
  }
  await addAssessment(session)
  return { generation, session }
}

export async function startAssessment(userId: string, textbook: Textbook, sources: PracticeSources, scope: PracticeScope, count: number) {
  const { bank, targets } = await scopeWords(userId, sources, scope)
  return createSession(userId, textbook, sources.units, scope, targets, bank, count)
}

export async function retryAssessment(userId: string, id: string, textbook: Textbook, units: Unit[], wrongOnly: boolean) {
  const original = await readAssessment(userId, id)
  if (!original?.completedAt || (original.scopeType !== 'personal' && original.textbookId && original.textbookId !== textbook.id)) return undefined
  const questions = wrongOnly ? wrongAnswers(original).map(({ question }) => question) : original.questions
  if (!questions.length) return undefined
  const keys = new Set(questions.map((question) => practiceWordKey(question.unitId ?? original.unitId ?? '', question.wordId)))
  const bank = textbookWords(units)
  const targets = bank.filter(({ unitId, word }) => keys.has(practiceWordKey(unitId, word.id)))
  return createSession(userId, textbook, units, assessmentScope(original), targets, bank, questions.length, original.id)
}

export function submitAssessmentAnswer(userId: string, id: string, index: number, value: string) {
  return recordAnswer(userId, id, index, (question) => {
    const answer = value.trim()
    if (!answer || (question.kind !== 'spelling' && !question.options.includes(answer))) throw new Error('答案无效')
    return { value: answer, correct: gradeAnswer(question, answer), answeredAt: new Date().toISOString() }
  })
}

export function skipAssessmentQuestion(userId: string, id: string, index: number, reason: SkipReason) {
  return recordAnswer(userId, id, index, (question) => ({
    value: '',
    correct: false,
    skipReason: question.kind === 'listening' ? reason : 'student-skipped',
    answeredAt: new Date().toISOString(),
  }))
}
