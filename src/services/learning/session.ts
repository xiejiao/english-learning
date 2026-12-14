import { openStudySession, readDailyWordGoal, readPersonalProgress } from '../../storage/repositories/learning'
import type { SelfRating, StudyMode, StudySession, StudyWord } from '../../types/learning'
import { PERSONAL_SCOPE } from '../../types/personal-vocabulary'
import type { Textbook, Unit } from '../../types/textbook'
import { hasStudyRating, needsStudyPractice, newPersonalWords, remembersBoth, selectNewWords, selectUnitOverview } from './new-words'

export async function startStudy(
  userId: string, textbook: Textbook, units: Unit[], unitId: string | undefined, mode: StudyMode,
  personal: StudyWord[], tracked: StudyWord[], planned: StudyWord[], dailyAssignment?: StudySession['dailyAssignment'],
) {
  const unit = units.find((entry) => entry.id === unitId)
  if ((unitId || mode === 'overview') && !unit) return undefined
  const dailyGoal = await readDailyWordGoal(userId)
  const textbookId = mode === 'personal' ? PERSONAL_SCOPE : textbook.id
  return openStudySession(userId, textbookId, mode, unit?.id, dailyAssignment, async (progress) => {
    const personalProgress = mode === 'personal' || !unit ? await readPersonalProgress(userId, tracked) : []
    const items = mode === 'personal' ? newPersonalWords(personal, personalProgress).slice(0, dailyGoal)
      : unit ? (mode === 'overview' ? selectUnitOverview(unit) : selectNewWords([unit], progress, dailyGoal))
        : newPersonalWords(planned, [...progress, ...personalProgress])
    if (!items.length) return undefined

    return {
      id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      userId,
      textbookId,
      isDemo: mode !== 'personal' && textbook.isDemo,
      unitId,
      ...(dailyAssignment ? { dailyAssignment } : {}),
      mode,
      createdAt: new Date().toISOString(),
      status: 'active',
      position: 0,
      ...(mode === 'overview' && { furthestPosition: 0 }),
      items: items.map(({ word, ...item }) => ({ ...item, word: JSON.parse(JSON.stringify(word)) })),
    }
  })
}

export function studyResult(session: StudySession) {
  function summarize(ratings: (SelfRating | undefined)[]) {
    const remembered = ratings.filter((rating) => rating === 'remembered').length
    const forgotten = ratings.filter((rating) => rating === 'forgotten').length
    return { remembered, forgotten, unrated: ratings.length - remembered - forgotten }
  }

  return {
    learned: session.items.filter(hasStudyRating).length,
    meaning: summarize(session.items.map(({ ratings }) => ratings?.meaning)),
    spelling: summarize(session.items.map(({ ratings }) => ratings?.spelling)),
    bothRemembered: session.items.filter(({ ratings }) => remembersBoth(ratings)).length,
    pending: session.items.filter(({ ratings, rating }) => needsStudyPractice(ratings, rating)).length,
    legacy: summarize(session.items.map(({ rating }) => rating)),
  }
}
