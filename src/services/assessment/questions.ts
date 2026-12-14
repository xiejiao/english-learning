import type { AssessmentQuestion, GenerationIssue, PracticeWord, QuestionKind } from '../../types/assessment'
import type { Accent, Unit, Word } from '../../types/textbook'
import { withPartOfSpeech } from '../textbook/part-of-speech'
import { normalizeSpelling } from '../textbook/spelling'

export const questionLabels: Record<QuestionKind, string> = {
  'en-zh': '英译中',
  'zh-en': '旧版中译英（选词）',
  listening: '听音辨词',
  spelling: '中译英（拼写）',
}

export const questionKinds: QuestionKind[] = ['en-zh', 'zh-en', 'listening', 'spelling']
const generatedKinds = ['en-zh', 'spelling', 'listening'] as const

export function asWrittenTranslation(question: AssessmentQuestion): AssessmentQuestion {
  return question.kind === 'zh-en' ? { ...question, kind: 'spelling', options: [] } : question
}

export function assessmentAnswerLabel(question: AssessmentQuestion, value: string) {
  if (question.kind !== 'en-zh' && question.kind !== 'listening') return value
  const labels = question.optionPartsOfSpeech
  const partOfSpeech = (value === question.correctAnswer ? question.partOfSpeech : undefined)
    ?? (labels && Object.hasOwn(labels, value) ? labels[value] : undefined)
  return withPartOfSpeech(value, partOfSpeech)
}

export function withLegacyPartsOfSpeech(question: AssessmentQuestion, units: Unit[], unitId?: string): AssessmentQuestion {
  const unit = units.find(({ id }) => id === (question.unitId ?? unitId))
  const word = unit?.words.find(({ id, word }) => id === question.wordId && word.trim() === question.word)
  const partOfSpeech = word?.meanings.find(({ zh }) => zh.trim() === question.meaning)?.partOfSpeech
  if (question.kind !== 'en-zh' && question.kind !== 'listening') return { ...question, partOfSpeech }

  const labels = new Map<string, Set<string>>()
  for (const { words } of units) {
    for (const candidate of words) {
      const definition = candidate.meanings.find(({ zh }) => zh.trim())
      if (!definition) continue
      const value = question.kind === 'en-zh' ? definition.zh.trim() : candidate.word.trim()
      if (!question.options.includes(value)) continue
      const parts = labels.get(value) ?? new Set<string>()
      parts.add(definition.partOfSpeech?.trim() ?? '')
      labels.set(value, parts)
    }
  }
  const optionPartsOfSpeech = Object.fromEntries([...labels].flatMap(([value, parts]) => {
    const [part] = parts
    return parts.size === 1 && part ? [[value, part] as const] : []
  }))
  return { ...question, partOfSpeech, optionPartsOfSpeech }
}

function glossParts(word: Word) {
  return (word.meanings ?? []).flatMap((meaning) => (meaning?.zh ?? '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .split(/[，、；,;/]/)
    .map((part) => part.replace(/[\s.。…]/g, ''))
    .filter(Boolean))
}

function hasOverlap(first: string[], second: string[]) {
  return first.some((left) => second.some((right) => left === right
    || (Math.min(left.length, right.length) >= 2 && (left.includes(right) || right.includes(left)))))
}

function shuffle<T>(entries: T[]) {
  const result = [...entries]
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    const entry = result[index]
    result[index] = result[other]
    result[other] = entry
  }
  return result
}

export function practiceWordKey(unitId: string, wordId: string) {
  return JSON.stringify([unitId, wordId])
}

function phoneticKey(word: Word, accent: Accent) {
  const other = accent === 'uk' ? 'us' : 'uk'
  return (word.phonetics?.[accent] || word.phonetics?.[other] || '').replace(/[\/ˈˌ.\s]/g, '').toLowerCase()
}

function containsAnswer(clue: string, answer: string) {
  const words = normalizeSpelling(clue).split(/[^a-z'-]+/).filter(Boolean).join(' ')
  return ` ${words} `.includes(` ${answer} `)
}

export function countPracticeWords(words: PracticeWord[]) {
  return new Set(words.map(({ word }) => normalizeSpelling(word.word ?? '')).filter(Boolean)).size
}

export function generateQuestions(targets: PracticeWord[], bank: PracticeWord[], requested: number) {
  const issues: Partial<Record<GenerationIssue, number>> = {}
  const report = (issue: GenerationIssue) => { issues[issue] = (issues[issue] ?? 0) + 1 }
  const targetKeys = new Set(targets.map(({ unitId, word }) => practiceWordKey(unitId, word.id)))
  const entries = shuffle(bank).flatMap(({ unitId, word }) => {
    const key = practiceWordKey(unitId, word.id)
    const definition = word.meanings?.find((value) => value?.zh?.trim())
    const meaning = definition?.zh.trim()
    if (!word.id || !word.word?.trim() || !meaning) {
      if (targetKeys.has(key)) report('missing-data')
      return []
    }
    const text = word.word.trim()
    return [{ key, unitId, word, text, spelling: normalizeSpelling(text), meaning,
      partOfSpeech: definition?.partOfSpeech?.trim(), glosses: glossParts(word) }]
  })

  const candidates = entries.filter(({ key }) => targetKeys.has(key)).map((entry) => {
    const others = entries.filter((candidate) => candidate.key !== entry.key)
    const meaningOverlap = (candidate: typeof entry) => candidate.meaning === entry.meaning || hasOverlap(entry.glosses, candidate.glosses)
    const sameSpelling = others.some((candidate) => candidate.spelling === entry.spelling && candidate.meaning !== entry.meaning)
    const ambiguousClue = containsAnswer(entry.meaning, entry.spelling)
      || others.some((candidate) => candidate.spelling !== entry.spelling && meaningOverlap(candidate))
    const accent: Accent = entry.word.audios?.uk || (!entry.word.audios?.us && entry.word.phonetics?.uk) ? 'uk' : 'us'
    const sound = phoneticKey(entry.word, accent)
    const ordered = [
      ...others.filter((candidate) => candidate.unitId === entry.unitId),
      ...others.filter((candidate) => candidate.unitId !== entry.unitId),
    ]
    const translationOptions: typeof entries = []
    const listeningOptions: typeof entries = []
    for (const candidate of ordered) {
      if (candidate.spelling === entry.spelling) continue
      if (translationOptions.length < 3 && !meaningOverlap(candidate)
        && !translationOptions.some((chosen) => chosen.spelling === candidate.spelling || chosen.meaning === candidate.meaning
          || hasOverlap(chosen.glosses, candidate.glosses))) translationOptions.push(candidate)
      if (listeningOptions.length < 3 && candidate.word.kind !== 'expression'
        && (!sound || phoneticKey(candidate.word, accent) !== sound)
        && !listeningOptions.some((chosen) => chosen.spelling === candidate.spelling)) listeningOptions.push(candidate)
      if (translationOptions.length === 3 && listeningOptions.length === 3) break
    }
    if (sameSpelling || ambiguousClue) report('ambiguous')
    if (!translationOptions.length || (entry.word.kind !== 'expression' && !listeningOptions.length)) report('insufficient-options')

    return { entry, accent, translationOptions, listeningOptions, available: {
      'en-zh': !sameSpelling && translationOptions.length > 0,
      listening: entry.word.kind !== 'expression' && listeningOptions.length > 0,
      spelling: !ambiguousClue && entry.word.kind !== 'expression',
    } }
  })

  const questions: AssessmentQuestion[] = []
  const used = new Set<string>()
  for (let index = 0; index < requested; index++) {
    const desired = index % generatedKinds.length
    const kinds = [...generatedKinds.slice(desired), ...generatedKinds.slice(0, desired)]
    const next = kinds
      .map((kind) => ({ kind, candidate: candidates.find(({ entry, available }) => !used.has(entry.spelling) && available[kind]) }))
      .find(({ candidate }) => candidate)
    if (!next?.candidate) break
    const { kind, candidate: { entry, accent, translationOptions, listeningOptions } } = next
    const distractors = kind === 'listening' ? listeningOptions : translationOptions
    const optionValue = (candidate: typeof entry) => kind === 'en-zh' ? candidate.meaning : candidate.text
    const correctAnswer = optionValue(entry)
    const choices = kind === 'spelling' ? [] : [entry, ...distractors]
    questions.push({
      wordId: entry.word.id,
      unitId: entry.unitId,
      word: entry.text,
      meaning: entry.meaning,
      ...(entry.partOfSpeech && { partOfSpeech: entry.partOfSpeech }),
      ...(choices.length && { optionPartsOfSpeech: Object.fromEntries(choices.flatMap((candidate) =>
        candidate.partOfSpeech ? [[optionValue(candidate), candidate.partOfSpeech] as const] : [])) }),
      kind,
      prompt: kind === 'en-zh' ? entry.text : kind === 'listening' ? '' : entry.meaning,
      correctAnswer,
      options: shuffle(choices.map(optionValue)),
      ...(kind === 'listening' && {
        audio: {
          accent,
          sources: entry.word.audios ? { ...entry.word.audios } : undefined,
        },
      }),
    })
    used.add(entry.spelling)
  }

  return { questions, generation: { requested, issues } }
}

export function gradeAnswer(question: AssessmentQuestion, value: string): boolean {
  if (question.kind === 'spelling') return normalizeSpelling(value) === normalizeSpelling(question.correctAnswer)
  return value === question.correctAnswer
}
