<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import ActionLink from '../../shared/components/ActionLink.vue'
import { normalizeSpelling } from '../../services/textbook/spelling'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import { localReviewDay } from '../../services/review/review-queue'
import { useReviewStore } from '../../stores/review'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import StudyBanner from '../components/StudyBanner.vue'

const review = useReviewStore()
const directory = useTextbookDirectoryStore()
type Card = Awaited<ReturnType<typeof review.memoryCards>>[number]
const cards = shallowRef<Card[]>([])
const loading = ref(false)
const error = ref(false)
const search = ref('')
const book = ref('')
const unit = ref('')
const filter = ref<Card['status'] | 'today' | ''>('')
const selected = ref('')
const practice = ref(false)
const answer = ref('')
const correct = ref<boolean>()
const limit = ref(30)
const now = computed(() => review.overview?.dayStart ?? localReviewDay(Date.now()).start)
const endsToday = computed(() => localReviewDay(now.value).end)
const status = {
  waiting: { icon: '○', label: '待首次考核' }, practice: { icon: '↻', label: '需要巩固' },
  close: { icon: '★', label: '快掌握了' }, stable: { icon: '✓', label: '稳定掌握' },
} satisfies Record<Card['status'], { icon: string; label: string }>
const date = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const titles = shallowRef(new Map<string, string>())
const bookIds = computed(() => [...new Set(cards.value.map(({ textbookId }) => textbookId))])
const unitIds = computed(() => [...new Set(cards.value.filter(({ textbookId }) => !book.value || textbookId === book.value).map(({ unitId }) => unitId))])
const filtered = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return cards.value.filter((card) => (!book.value || card.textbookId === book.value) && (!unit.value || card.unitId === unit.value)
    && (!filter.value || (filter.value === 'today' ? card.dueAt < endsToday.value : card.status === filter.value))
    && (!query || card.word.toLocaleLowerCase().includes(query) || card.meanings.some(({ zh }) => zh.includes(query))))
})

async function load() {
  loading.value = true
  error.value = false
  try {
    const [items, books] = await Promise.all([review.memoryCards(), directory.loadBooks()])
    cards.value = items
    titles.value = new Map(books.flatMap(({ textbook, units }) => [[textbook.id, textbook.title] as const,
      ...units.map(({ id, title }) => [id, title] as const)]))
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

function toggle(id: string) {
  selected.value = selected.value === id ? '' : id
  practice.value = false
  answer.value = ''
  correct.value = undefined
}

function check(card: Card) {
  if (answer.value.trim()) correct.value = normalizeSpelling(answer.value) === normalizeSpelling(card.word)
}

onMounted(load)
</script>

<template>
  <div class="study-flow memory-page">
    <StudyBanner title="我的记忆词卡" icon="book" />
    <div class="actions"><ActionLink class="button secondary" :to="{ name: 'student-review' }">今日考核</ActionLink></div>
    <p v-if="loading" class="card state" role="status">正在读取词卡…</p>
    <div v-else-if="error" class="card state" role="alert">
      <p>暂时无法读取词卡。</p><button class="button secondary" type="button" @click="load">重新读取</button>
    </div>
    <template v-else>
      <div class="card memory-filters">
        <label>搜索 <input v-model="search" placeholder="英文或中文" @input="limit = 30" /></label>
        <label>状态 <select v-model="filter" @change="limit = 30">
          <option value="">全部</option><option value="today">今天待考核</option>
          <option v-for="(info, key) in status" :key="key" :value="key">{{ info.label }}</option>
        </select></label>
        <label>教材 <select v-model="book" @change="unit = ''; limit = 30">
          <option value="">全部教材</option>
          <option v-for="id in bookIds" :key="id" :value="id">{{ titles.get(id) ?? '我的生词本' }}</option>
        </select></label>
        <label>单元 <select v-model="unit" @change="limit = 30">
          <option value="">全部单元</option>
          <option v-for="id in unitIds" :key="id" :value="id">{{ titles.get(id) ?? '我的生词本' }}</option>
        </select></label>
      </div>
      <p v-if="!filtered.length" class="card state">{{ cards.length ? '没有符合条件的词卡。' : '学过新词后，这里会出现记忆词卡。' }}</p>
      <ul v-else class="memory-list">
        <li v-for="card in filtered.slice(0, limit)" :key="card.id" class="card memory-card">
          <button class="memory-row" type="button" :aria-expanded="selected === card.id" @click="toggle(card.id)">
            <span class="memory-word"><strong lang="en">{{ practice && selected === card.id ? '自主巩固' : card.word }}</strong>
              <span>{{ card.meanings.map(({ zh, partOfSpeech }) => withPartOfSpeech(zh, partOfSpeech)).join('；') }}</span>
            </span>
            <span class="memory-status"><b :class="card.status" aria-hidden="true">{{ status[card.status].icon }}</b> {{ status[card.status].label }}
              <span v-if="card.status === 'close' || card.status === 'stable'">{{ card.count }}/2</span>
            </span>
            <span class="memory-time">{{ card.dueAt < now ? '已到期' : date.format(card.dueAt) }}</span>
          </button>
          <div v-if="selected === card.id" class="memory-detail">
            <p>下次考核 {{ date.format(card.dueAt) }}<span v-if="card.status === 'close'"> · 下个考核日首答正确可点亮</span></p>
            <p v-if="card.outcomes.length">最近考核 {{ card.outcomes.map(({ day, correct: passed }) => `${day} ${passed ? '正确' : '待巩固'}`).join(' · ') }}</p>
            <button v-if="!practice" class="button secondary" type="button" @click="practice = true">自主巩固</button>
            <form v-else class="actions" @submit.prevent="check(card)">
              <label>试着拼写 <input v-model="answer" lang="en" spellcheck="false" autocomplete="off" @input="correct = undefined" /></label>
              <button class="button secondary" type="submit" :disabled="!answer.trim()">核对</button>
              <p v-if="correct !== undefined" role="status">{{ correct ? '拼写正确' : `正确拼写为 ${card.word}` }}</p>
            </form>
          </div>
        </li>
      </ul>
      <button v-if="filtered.length > limit" class="button secondary" type="button" @click="limit += 30">显示更多</button>
    </template>
  </div>
</template>

<style scoped>
.memory-page { grid-template-columns: minmax(0, 1fr); }
.memory-filters, .memory-list, .memory-detail { display: grid; gap: 10px; }
.memory-filters { grid-template-columns: repeat(auto-fit, minmax(min(100%, 125px), 1fr)); }
.memory-filters label, .memory-word { display: grid; }
.memory-filters :is(input, select), .memory-detail input { min-height: 42px; min-width: 0; padding: 5px; }
.memory-list { grid-template-columns: minmax(0, 1fr); container-type: inline-size; margin: 0; padding: 0; list-style: none; }
.memory-page .memory-list > .memory-card { padding: 0; }
.memory-row {
  display: grid; grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: 'word word' 'status time'; align-items: baseline; gap: 5px 10px;
  width: 100%; min-width: 0; padding: 10px 12px; border: 0;
  background: transparent; color: var(--color-text); text-align: left;
}
.memory-word { grid-area: word; min-width: 0; gap: 2px; overflow-wrap: anywhere; }
.memory-word strong { font-size: 1.1rem; }
.memory-status { grid-area: status; min-width: 0; font-size: .8rem; overflow-wrap: anywhere; }
.memory-status b { font-size: 1.2em; }
.waiting { color: #66766e; } .practice { color: #a34b06; } .close { color: #946600; } .stable { color: #166444; }
.memory-time { grid-area: time; font-size: .8rem; text-align: end; }
.memory-detail { padding: 0 12px 12px; justify-items: start; }
@container (min-width: 620px) {
  .memory-row { grid-template-columns: minmax(0, 1fr) max-content max-content; grid-template-areas: 'word status time'; }
}
</style>
