import { createEmptyCard, fsrs, FSRSVersion, Rating, type Card, type Grade } from 'ts-fsrs'
import type { ReviewGrade, ReviewMemory } from '../../types/review'

export const reviewSettings = {
  retention: 0.9,
  sessionLimit: 30,
  schedulerVersion: `ts-fsrs@5.4.2 / ${FSRSVersion}`,
}

const scheduler = fsrs({
  request_retention: reviewSettings.retention,
  enable_fuzz: false,
  enable_short_term: true,
  learning_steps: ['1m', '10m'],
  relearning_steps: ['10m'],
})

const grades: Record<ReviewGrade, Grade> = {
  again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy,
}

function serialize({ due, last_review, ...card }: Card): ReviewMemory {
  return { ...card, due: due.getTime(), last_review: last_review?.getTime() }
}

export function newReviewMemory(now: number) {
  return serialize(createEmptyCard(new Date(now)))
}

export function scheduleReview({ due, last_review, ...memory }: ReviewMemory, grade: ReviewGrade, now: number) {
  const card: Card = { ...memory, due: new Date(due), last_review: last_review === undefined ? undefined : new Date(last_review) }
  return serialize(scheduler.next(card, new Date(now), grades[grade]).card)
}
