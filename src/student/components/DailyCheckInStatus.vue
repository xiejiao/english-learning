<script setup lang="ts">
import { computed } from 'vue'
import { useLearningStore } from '../../stores/learning'
import AppIcon from '../../shared/components/AppIcon.vue'

const learning = useLearningStore()
const plan = computed(() => learning.quest)
const work = computed(() => plan.value?.reviewWork)
const newRemaining = computed(() => {
  const current = plan.value
  return current ? current.quest.words.length - current.progress.textbook - current.progress.personal : 0
})
const reviewRemaining = computed(() => {
  const current = plan.value
  return work.value?.pending ?? (current
    ? current.quest.review.length - current.progress.meaning - current.progress.spelling : 0)
})
const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
const nextTime = computed(() => work.value?.nextAt === undefined ? '' : time.format(work.value.nextAt))
</script>

<template>
  <div v-if="plan?.goalCompleted" class="check-in-status check-in-complete" role="status">
    <strong><AppIcon name="check" :size="18" /> 今日已打卡</strong>
  </div>
  <div v-else-if="newRemaining || reviewRemaining" class="check-in-status" role="status">
    <strong><AppIcon name="clock" :size="18" /> 今日任务还没完成</strong>
    <p>
      <span v-if="newRemaining">还要学习 {{ newRemaining }} 个新词。</span>
      <span v-if="reviewRemaining">
        还有 {{ reviewRemaining }} 个词待考核<span v-if="work?.followUp">，其中 {{ work.followUp }} 个待巩固</span>。
      </span>
    </p>
    <p v-if="work?.ready">现在可以考核 {{ work.ready }} 个词。</p>
    <p v-else-if="nextTime">下一批 {{ nextTime }} 开始可做。今日任务全部完成后才能打卡。</p>
  </div>
</template>

<style scoped>
.check-in-status {
  display: grid;
  gap: 4px;
  padding: 9px 11px;
  border: 1px solid #c89a3e;
  border-radius: 8px;
  background: #fff3cf;
  color: #67440b;
}
.check-in-status strong { display: flex; gap: 6px; align-items: center; }
.check-in-status p { margin: 0; font-size: .875rem; }
.check-in-status p span + span { margin-inline-start: .25em; }
.check-in-complete { border-color: #8daf87; background: #eef7e7; color: #254a2c; }
</style>
