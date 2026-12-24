<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { assessmentSetupRoute } from '../../services/assessment/session'
import { rewardRules, unitAssessmentMinimum, unitTestTaskPassPercent } from '../../services/rewards/config'
import ActionLink from '../../shared/components/ActionLink.vue'
import AppIcon from '../../shared/components/AppIcon.vue'
import { watchAssessmentTasks } from '../../storage/repositories/assessments'
import { useFamilyStore } from '../../stores/family'
import { useLearningStore } from '../../stores/learning'
import { useTextbookStore } from '../../stores/textbook'

const family = useFamilyStore()
const learning = useLearningStore()
const catalog = useTextbookStore()
const practiced = ref<boolean>()
const passedUnits = ref<ReadonlySet<string>>(new Set())
const loadError = ref(false)
const retry = ref(0)
const pendingUnits = computed(() => catalog.units.filter((unit) => unit.words.length
  && learning.countInUnit(unit) === unit.words.length && !passedUnits.value.has(unit.id)))

watch([() => family.activeId, () => catalog.textbook, () => learning.today, retry], ([userId, textbook, day], _, onCleanup) => {
  practiced.value = undefined
  passedUnits.value = new Set()
  loadError.value = false
  if (!userId || !textbook || textbook.isDemo) return
  const subscription = watchAssessmentTasks(userId, textbook.id, day).subscribe({
    next(data) {
      practiced.value = data.practiced
      passedUnits.value = data.passedUnits
      loadError.value = false
    },
    error() { loadError.value = true },
  })
  onCleanup(() => subscription.unsubscribe())
}, { immediate: true })
</script>

<template>
  <section v-if="catalog.textbook && !catalog.textbook.isDemo" class="game-panel assessment-tasks" aria-labelledby="assessment-tasks-title">
    <h2 id="assessment-tasks-title"><AppIcon name="target" :size="18" /> 测试任务</h2>
    <div v-if="loadError" role="alert">
      <p>暂时无法读取测试任务。</p>
      <button type="button" class="button game-button" @click="retry++">重新读取</button>
    </div>
    <p v-else-if="practiced === undefined || learning.status === 'loading'" class="muted" role="status">正在读取测试任务…</p>
    <template v-else>
      <div class="task-row">
        <div>
          <strong>每日单元自测</strong>
          <p class="muted">{{ practiced ? '今日经验已领取' : `任选一个单元完成至少 ${unitAssessmentMinimum} 题，获得 ${rewardRules['unit-practice-day'].exp} EXP。` }}</p>
        </div>
        <ActionLink class="button game-button" :to="{ name: 'student-units' }">选择单元</ActionLink>
      </div>
      <div v-if="pendingUnits.length" class="formal-tasks">
        <h3>待完成的单元测试</h3>
        <ul>
          <li v-for="unit in pendingUnits" :key="unit.id" class="task-row">
            <div><strong>{{ unit.title }}</strong><p class="muted">达标线 {{ unitTestTaskPassPercent }}%</p></div>
            <ActionLink class="button game-button primary" :to="assessmentSetupRoute({ type: 'unit', unitId: unit.id }, true)">查看测试任务</ActionLink>
          </li>
        </ul>
      </div>
      <p v-else class="muted">{{ passedUnits.size ? '当前已解锁的单元测试都已完成。' : '学完一个单元的全部词条后解锁正式测试。' }}</p>
    </template>
  </section>
</template>

<style scoped>
.assessment-tasks { display: grid; gap: 8px; padding: 11px; }
.assessment-tasks h2 { display: flex; align-items: center; gap: 5px; font-size: 1rem; color: var(--game-forest); }
.assessment-tasks h3 { font-size: .9rem; }
.assessment-tasks p { margin: 0; font-size: .83rem; }
.formal-tasks ul { display: grid; gap: 6px; margin: 6px 0 0; padding: 0; list-style: none; }
.task-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 5px; }
.task-row .button { padding: 5px 7px; font-size: .83rem; }
</style>
