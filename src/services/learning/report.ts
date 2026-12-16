import type { LearningReportHistory } from '../../storage/repositories/learning-report'
import type { QuestionKind } from '../../types/assessment'
import type { RecallRatings } from '../../types/learning'
import { PERSONAL_SCOPE, type PersonalWordReference } from '../../types/personal-vocabulary'
import type { ReviewCard, ReviewDimension, ReviewLog } from '../../types/review'
import type { Word } from '../../types/textbook'
import { localReviewDay, priorityFor } from '../review/review-queue'
import { rewardDay, rewardWordKey, studyStreak } from '../rewards/rules'
import { resolvePersonalEntry, type BookVocabulary } from '../textbook/personal-vocabulary'
import { masteredWords, objectiveDimension } from './mastery'
import { selectNewWords, studyWordKey } from './new-words'

type Source = 'textbook' | 'personal'
export const reportDimensions = ['meaning', 'spelling'] as const
export const reportSourceLabels: Record<Source, string> = { textbook: '教材词库', personal: '个人生词本' }
const wordKey = (ref: PersonalWordReference) => JSON.stringify(rewardWordKey(ref))
const unitKey = (textbookId: string, unitId: string) => JSON.stringify([textbookId, unitId])

interface ReportWord extends PersonalWordReference {
  key: string
  unitKey: string
  unitTitle: string
  bookTitle?: string
  personalQuery?: string
  word: Word
  reviewable: boolean
}

interface WordEvent { word: ReportWord; at: number; source: Source }
interface AnswerEvent extends WordEvent { kind: QuestionKind; correct: boolean }
type ReviewEvent = WordEvent & { log: ReviewLog }

function countDimensions<T extends { dimension: ReviewDimension }>(rows: T[]) {
  const counts = { meaning: 0, spelling: 0 }
  for (const row of rows) counts[row.dimension]++
  return counts
}

function score(rows: AnswerEvent[]) {
  const correct = rows.filter((row) => row.correct).length
  return { count: rows.length, correct, percent: rows.length ? Math.round(correct / rows.length * 100) : undefined }
}

export function buildLearningReport(history: LearningReportHistory, books: BookVocabulary[], currentBookId: string, now = Date.now()) {
  const realBooks = books.filter(({ textbook }) => !textbook.isDemo)
  const current = realBooks.find(({ textbook }) => textbook.id === currentBookId)
  const words = new Map<string, ReportWord>()
  const byUnitWord = new Map<string, ReportWord[]>()
  function addWord(ref: PersonalWordReference, details: Omit<ReportWord, keyof PersonalWordReference | 'key' | 'unitKey'>) {
    const result = { ...ref, ...details, key: wordKey(ref), unitKey: unitKey(ref.textbookId, ref.unitId) }
    words.set(result.key, result)
    const id = studyWordKey(ref.unitId, ref.wordId)
    byUnitWord.set(id, [...(byUnitWord.get(id) ?? []), result])
    return result
  }
  const bookSections = realBooks.map(({ textbook, units }) => ({
    id: textbook.id,
    title: textbook.title,
    units: units.map((unit) => ({
      id: unit.id, key: unitKey(textbook.id, unit.id), title: unit.title,
      words: unit.words.map((word) => addWord({ textbookId: textbook.id, unitId: unit.id, wordId: word.id }, {
        word, unitTitle: unit.title, bookTitle: textbook.title,
        reviewable: !!word.word?.trim() && !!word.meanings?.some(({ zh }) => zh?.trim()),
      })),
    })),
  }))
  const demoIds = new Set(books.filter(({ textbook }) => textbook.isDemo).map(({ textbook }) => textbook.id))
  for (const entry of history.personal) {
    if (entry.reference.textbookId !== PERSONAL_SCOPE) continue
    const { word } = resolvePersonalEntry(entry, books)
    addWord(entry.reference, { word, unitTitle: '个人生词本', personalQuery: entry.normalized,
      reviewable: !entry.archivedAt && !!word.meanings?.some(({ zh }) => zh?.trim()) })
  }
  const progress = new Map(history.progress.map((row) => [wordKey(row), row]))
  const activePersonal = history.personal.filter((entry) => !entry.archivedAt && !demoIds.has(entry.reference.textbookId))
  const sourceFor = (word: ReportWord): Source => word.textbookId === PERSONAL_SCOPE ? 'personal' : 'textbook'
  const started: WordEvent[] = []
  for (const [key, row] of progress) {
    const word = words.get(key)
    const at = row.firstLearnedAt ? Date.parse(row.firstLearnedAt) : NaN
    if (word && Number.isFinite(at)) started.push({ word, at, source: row.firstLearnedFromPersonal ? 'personal' : sourceFor(word) })
  }

  const ratings: (WordEvent & { ratings: RecallRatings })[] = []
  for (const session of history.studies) {
    if (session.isDemo || session.status !== 'completed' || !session.completedAt) continue
    const at = Date.parse(session.completedAt)
    if (!Number.isFinite(at)) continue
    for (const item of session.items) {
      const word = words.get(wordKey({ textbookId: item.textbookId ?? session.textbookId, unitId: item.unitId, wordId: item.word.id }))
      if (word && item.ratings) ratings.push({ word, at, source: item.personal || session.mode === 'personal' ? 'personal' : sourceFor(word), ratings: item.ratings })
    }
  }

  const firstAnswers = new Map<string, AnswerEvent>()
  let lastPracticeAt = 0
  for (const session of history.assessments) {
    if (session.isDemo || (session.textbookId && demoIds.has(session.textbookId))) continue
    session.answers.forEach((answer, index) => {
      const question = session.questions[index]
      const unitId = question?.unitId ?? session.unitId
      const at = Date.parse(answer.answeredAt)
      if (!question || !unitId || answer.skipReason || typeof answer.correct !== 'boolean' || !Number.isFinite(at)) return
      const matches = byUnitWord.get(studyWordKey(unitId, question.wordId)) ?? []
      // A linked personal word can belong to a different book from the practice session.
      const word = matches.find(({ textbookId }) => textbookId === session.textbookId) ?? (matches.length === 1 ? matches[0] : undefined)
      if (!word) return
      if (at <= now) lastPracticeAt = Math.max(lastPracticeAt, at)
      if (session.retryOf) return
      const key = JSON.stringify([word.key, question.kind, rewardDay(new Date(at))])
      const earlier = firstAnswers.get(key)
      if (!earlier || at < earlier.at) firstAnswers.set(key, {
        word, at, source: session.scopeType === 'personal' ? 'personal' : sourceFor(word), kind: question.kind, correct: answer.correct,
      })
    })
  }

  const reviews = history.logs.flatMap((log): ReviewEvent[] => {
    const word = words.get(wordKey(log))
    return word ? [{ word, at: log.reviewedAt, source: sourceFor(word), log }] : []
  })
  const cards = history.cards.flatMap((card) => {
    const word = words.get(wordKey(card))
    return word ? [{ word, card }] : []
  })
  const mastered = masteredWords(history.assessments.filter(({ textbookId }) => !textbookId || !demoIds.has(textbookId)),
    reviews.map(({ log }) => log), cards.map(({ card }) => card), history.progress)
  const legacyToday = history.quests.some((quest) => quest.day === rewardDay(new Date(now)) && !quest.spellingPlan)
  const activeCards = cards.filter(({ card }) => legacyToday || card.dimension === 'spelling')
  const sections = bookSections.map((book) => ({
    ...book, units: book.units.map(({ words: entries, ...unit }) => ({ ...unit, total: entries.length,
      started: entries.filter((word) => !!progress.get(word.key)?.firstLearnedAt).length,
      meaning: entries.filter((word) => mastered.meaning.has(studyWordKey(word.unitId, word.wordId))).length,
      spelling: entries.filter((word) => mastered.spelling.has(studyWordKey(word.unitId, word.wordId))).length,
      both: entries.filter((word) => mastered.both.has(studyWordKey(word.unitId, word.wordId))).length,
    })),
  }))
  const currentUnits = sections.find(({ id }) => id === currentBookId)?.units ?? []
  const active = history.studies.find((session) => session.textbookId === currentBookId && !session.isDemo
    && session.status === 'active' && session.mode !== 'overview')
  const activeUnit = active && active.items[active.position]
  const nextUnit = current && selectNewWords(current.units, history.progress.filter(({ textbookId }) => textbookId === currentBookId), 1)[0]
  const answers = [...firstAnswers.values()]
  const recentAt = [
    lastPracticeAt, ...started.map(({ at }) => at), ...ratings.map(({ at }) => at), ...reviews.map(({ at }) => at),
    ...[...progress].flatMap(([key, row]) => words.has(key) && row.lastLearnedAt ? [Date.parse(row.lastLearnedAt)] : []),
  ].reduce((latest, at) => Number.isFinite(at) && at <= now ? Math.max(latest, at) : latest, 0)
  const currentStats = { total: 0, started: 0, meaning: 0, spelling: 0, both: 0 }
  for (const unit of currentUnits) {
    for (const key of ['total', 'started', 'meaning', 'spelling', 'both'] as const) currentStats[key] += unit[key]
  }
  const streak = studyStreak(history.rewards.filter((entry) => {
    if (entry.kind !== 'daily-goal') return false
    return !demoIds.has(history.questBooks.get(entry.evidenceId) ?? '')
  }), rewardDay(new Date(now)))
  return {
    now, sections, started, ratings, answers, reviews, cards: activeCards, progress,
    overview: { textbook: current?.textbook, unit: activeUnit?.unitTitle ?? nextUnit?.unitTitle, currentStats,
      personalCount: activePersonal.length, recentAt: recentAt || undefined, streak,
      due: countDimensions(activeCards.filter(({ word, card }) => word.reviewable && card.dueAt <= now).map(({ card }) => card)) },
  }
}

type LearningReport = ReturnType<typeof buildLearningReport>

export function summarizeReport(report: LearningReport, dayCount: number, selectedUnit: string) {
  const today = new Date(report.now)
  const days = Array.from({ length: dayCount }, (_, index) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1 - dayCount + index))
  const from = days[0].getTime()
  const inScope = (word: ReportWord) => !selectedUnit || word.unitKey === selectedUnit
  const within = (event: WordEvent) => inScope(event.word) && event.at >= from && event.at <= report.now
  const started = report.started.filter(within)
  const ratings = report.ratings.filter(within)
  const answers = report.answers.filter(within)
  const reviews = report.reviews.filter(within)
  const scopedCards = report.cards.filter(({ word }) => inScope(word) && word.reviewable)
  const { start: todayStart, end: todayEnd } = localReviewDay(report.now)
  const uniqueReviews = new Map(reviews.map((event) => [JSON.stringify([event.log.cardId, rewardDay(new Date(event.at))]), event]))
  const completed = [...uniqueReviews.values()]
  const timeline = days.flatMap((date) => {
    const { start, end } = localReviewDay(date.getTime())
    const matches = (event: WordEvent) => event.at >= start && event.at < end
    const studied = started.filter(matches)
    const recalled = ratings.filter(matches)
    const practiced = answers.filter(matches)
    const reviewed = completed.filter(matches)
    if (!studied.length && !recalled.length && !practiced.length && !reviewed.length) return []
    return [{ day: rewardDay(date), date, started: studied.length, answers: practiced.length, reviews: reviewed.length,
      meaning: new Set(recalled.filter(({ ratings }) => ratings.meaning).map(({ word }) => word.key)).size,
      spelling: new Set(recalled.filter(({ ratings }) => ratings.spelling).map(({ word }) => word.key)).size }]
  })
  const sources = (['textbook', 'personal'] as const).map((source) => ({ source,
    studied: started.filter((event) => event.source === source).length,
    practice: score(answers.filter((event) => event.source === source)),
    reviewed: completed.filter((event) => event.source === source).length,
  }))
  const practice = (['en-zh', 'spelling', 'listening', 'zh-en'] as const).flatMap((kind) => {
    const result = score(answers.filter((event) => event.kind === kind))
    return result.count ? [{ kind, ...result }] : []
  })
  return { timeline, sources, practice, totalPractice: score(answers),
    review: { due: countDimensions(scopedCards.filter(({ card }) => card.dueAt <= report.now).map(({ card }) => card)),
      laterToday: countDimensions(scopedCards.filter(({ card }) => card.dueAt > report.now && card.dueAt < todayEnd).map(({ card }) => card)),
      completed: countDimensions(completed.map(({ log }) => log)) },
    weak: weakWords(report.progress, answers, reviews, scopedCards, todayStart) }
}

function weakWords(progress: LearningReport['progress'], answers: AnswerEvent[], reviews: ReviewEvent[],
  cards: { card: ReviewCard; word: ReportWord }[], todayStart: number) {
  interface WeakWord { word: ReportWord; dimension: ReviewDimension; wrongDates: number[]; overdue: Set<number>; dueAt?: number }
  const weak = new Map<string, WeakWord>()
  function item(word: ReportWord, dimension: ReviewDimension): WeakWord {
    const key = JSON.stringify([word.key, dimension])
    const row = weak.get(key) ?? { word, dimension, wrongDates: [], overdue: new Set<number>() }
    weak.set(key, row)
    return row
  }
  for (const answer of answers) {
    const dimension = objectiveDimension(answer.kind)
    if (dimension && !answer.correct) item(answer.word, dimension).wrongDates.push(answer.at)
  }
  for (const { word, log } of reviews) {
    if (log.before.reps > 0 && log.before.due < localReviewDay(log.reviewedAt).start) item(word, log.dimension).overdue.add(log.before.due)
  }
  for (const { card, word } of cards) {
    if (priorityFor(card, todayStart) !== 0) continue
    const row = item(word, card.dimension)
    row.overdue.add(card.dueAt)
    row.dueAt = card.dueAt
  }
  return [...weak.entries()].flatMap(([key, row]) => {
    const last = progress.get(row.word.key)
    const ratedAt = last?.lastLearnedAt ? Date.parse(last.lastLearnedAt) : NaN
    const wrong = row.wrongDates.length
    const mismatch = last?.lastRatings?.[row.dimension] === 'remembered' && row.wrongDates.filter((at) => at > ratedAt).length >= 2
    if (wrong < 2 && row.overdue.size < 2 && row.dueAt === undefined) return []
    return [{ key, word: row.word, dimension: row.dimension, wrong, overdue: row.overdue.size, dueAt: row.dueAt, mismatch }]
  }).sort((a, b) => b.wrong + b.overdue - a.wrong - a.overdue || a.word.word.word.localeCompare(b.word.word.word))
}
