import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { withLegacyPartsOfSpeech } from '../../services/assessment/questions'
import { personalPracticeUnits } from '../../services/textbook/personal-vocabulary'
import { useAssessmentStore } from '../../stores/assessment'
import { usePersonalVocabularyStore } from '../../stores/personal-vocabulary'
import { useTextbookStore } from '../../stores/textbook'
import type { AssessmentQuestion, AssessmentSession } from '../../types/assessment'

export function useAssessmentSession() {
  const route = useRoute()
  const assessment = useAssessmentStore()
  const catalog = useTextbookStore()
  const personal = usePersonalVocabularyStore()
  const units = computed(() => personalPracticeUnits(personal.active, catalog.units))
  const session = ref<AssessmentSession>()
  const loading = ref(true)
  const loadError = ref(false)

  async function load() {
    loading.value = true
    loadError.value = false
    try {
      session.value = await assessment.load(String(route.params.sessionId))
    } catch {
      loadError.value = true
    } finally {
      loading.value = false
    }
  }

  function displayQuestion(question: AssessmentQuestion) {
    const round = session.value
    if (!round || (round.textbookId && round.textbookId !== catalog.textbook?.id)) return question
    if (question.partOfSpeech !== undefined || question.optionPartsOfSpeech !== undefined) return question
    return withLegacyPartsOfSpeech(question, units.value, round.unitId)
  }

  return { assessment, session, loading, loadError, load, displayQuestion }
}
