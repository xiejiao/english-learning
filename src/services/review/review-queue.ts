import type { ReviewCard, ReviewDimension, ReviewMaterial } from '../../types/review'
import type { Unit } from '../../types/textbook'
import { studyWordKey } from '../learning/new-words'

export function reviewCardKey(word: Pick<ReviewCard, 'userId' | 'textbookId' | 'unitId' | 'wordId'>, dimension: ReviewDimension) {
  return JSON.stringify([word.userId, word.textbookId, word.unitId, word.wordId, dimension])
}

export function reviewLogKey(sessionId: string, position: number) {
  return JSON.stringify([sessionId, position])
}

export function localReviewDay(now: number) {
  const date = new Date(now)
  const year = date.getFullYear()
  const month = date.getMonth()
  const day = date.getDate()
  return { start: new Date(year, month, day).getTime(), end: new Date(year, month, day + 1).getTime() }
}

export function reviewVocabulary(units: Unit[]) {
  const words = new Map<string, ReviewMaterial>()
  for (const unit of units) {
    for (const word of unit.words) {
      const meanings = word.meanings?.filter((meaning) => meaning?.zh?.trim()) ?? []
      if (word.id && word.word?.trim() && meanings.length) {
        words.set(studyWordKey(unit.id, word.id), {
          word: word.word,
          audios: word.audios,
          phonetics: word.phonetics,
          meanings: meanings.map(({ zh, partOfSpeech }) => ({ zh, partOfSpeech })),
        })
      }
    }
  }
  return words
}

export function priorityFor(card: ReviewCard, dayStart: number) {
  if (card.memory.reps === 0) return 2
  return card.dueAt < dayStart ? 0 : 1
}
