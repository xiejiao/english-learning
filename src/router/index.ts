import { createRouter, createWebHashHistory } from 'vue-router'
import { pinia } from '../app/pinia'
import { useFamilyStore } from '../stores/family'
import type { Role } from '../types/family'
import { trackNavigation } from './navigation-feedback'

declare module 'vue-router' {
  interface RouteMeta {
    role?: Role
  }
}

export const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  scrollBehavior: () => ({ top: 0 }),
  routes: [
    {
      path: '/',
      name: 'family',
      component: () => import('../shared/views/FamilyView.vue'),
    },
    {
      path: '/student',
      component: () => import('../student/StudentLayout.vue'),
      redirect: { name: 'student-home' },
      meta: { role: 'student' },
      children: [
        { path: 'home', name: 'student-home', component: () => import('../student/views/StudentHome.vue') },
        { path: 'learning', name: 'student-learning', component: () => import('../student/views/StudentLearning.vue') },
        { path: 'personal-vocabulary', name: 'student-personal-vocabulary', component: () => import('../shared/views/PersonalVocabularyView.vue') },
        { path: 'personal-vocabulary/learn', name: 'student-personal-learn', component: () => import('../student/views/LearnView.vue') },
        { path: 'units', name: 'student-units', component: () => import('../student/views/UnitsView.vue') },
        { path: 'learn/:unitId?', name: 'student-learn', component: () => import('../student/views/LearnView.vue') },
        { path: 'browse/:unitId', name: 'student-unit-overview', component: () => import('../student/views/LearnView.vue') },
        { path: 'learning-result/:sessionId', name: 'student-learning-result', component: () => import('../student/views/LearningResult.vue') },
        { path: 'assessment/:unitId?', name: 'student-assessment', component: () => import('../student/views/AssessmentView.vue') },
        { path: 'detection/:unitId?', name: 'student-detection', component: () => import('../student/views/DetectionView.vue') },
        { path: 'mistakes', name: 'student-mistakes', component: () => import('../student/views/MistakesView.vue') },
        { path: 'practice/:sessionId', name: 'student-practice', component: () => import('../student/views/PracticeView.vue') },
        { path: 'result/:sessionId', name: 'student-result', component: () => import('../student/views/AssessmentResult.vue') },
        { path: 'review', name: 'student-review', component: () => import('../student/views/ReviewView.vue') },
        { path: 'memory-cards', name: 'student-memory-cards', component: () => import('../student/views/MemoryCardsView.vue') },
        { path: 'review/session/:sessionId', name: 'student-review-session', component: () => import('../student/views/ReviewSessionView.vue') },
        { path: 'review/result/:sessionId', name: 'student-review-result', component: () => import('../student/views/ReviewResultView.vue') },
      ],
    },
    {
      path: '/parent',
      component: () => import('../parent/ParentLayout.vue'),
      redirect: { name: 'parent-home' },
      meta: { role: 'parent' },
      children: [
        { path: 'home', name: 'parent-home', component: () => import('../parent/views/ParentHome.vue') },
        { path: 'learning-report', name: 'parent-learning-report', component: () => import('../parent/views/ParentLearningReport.vue') },
        { path: 'students', name: 'parent-students', component: () => import('../parent/views/ParentStudents.vue') },
        { path: 'goals', name: 'parent-goals', component: () => import('../parent/views/ParentGoals.vue') },
        { path: 'personal-vocabulary', name: 'parent-personal-vocabulary', component: () => import('../shared/views/PersonalVocabularyView.vue') },
        { path: 'vocabulary', name: 'parent-vocabulary', component: () => import('../parent/views/ParentVocabulary.vue') },
        { path: 'vocabulary/maintenance', name: 'parent-vocabulary-maintenance', component: () => import('../parent/views/ParentTextbookMaintenance.vue') },
        { path: 'vocabulary/:unitId', name: 'parent-vocabulary-unit', component: () => import('../parent/views/ParentVocabulary.vue') },
        { path: 'vocabulary/:unitId/dictation', name: 'parent-vocabulary-dictation', component: () => import('../parent/views/ParentUnitDictation.vue') },
        { path: 'backup', name: 'parent-backup', component: () => import('../parent/views/ParentBackupView.vue') },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: { name: 'family' } },
  ],
})

export const navigationFeedback = trackNavigation(router)

router.beforeEach(async (to) => {
  const family = useFamilyStore(pinia)
  await family.initialize()
  const studentApp = navigator.userAgent.includes(' EnglishLearningStudent/1')
  if ((to.meta.role === 'student' && family.activeMember?.role !== 'student')
    || (to.meta.role === 'parent' && studentApp)) {
    return { name: 'family' }
  }
})
