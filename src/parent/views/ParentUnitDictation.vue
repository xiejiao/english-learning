<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { withPartOfSpeech } from '../../services/textbook/part-of-speech'
import AppIcon from '../../shared/components/AppIcon.vue'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import type { Unit } from '../../types/textbook'

const directory = useTextbookDirectoryStore()
const route = useRoute()
const sheet = shallowRef<{ bookId: string; bookTitle: string; unit: Unit }>()
const error = ref('')
const loading = ref(true)
const printing = ref(false)
const printError = ref('')
const retry = ref(0)
const questions = computed(() => sheet.value?.unit.words.map(({ id, meanings }) => ({
  id,
  prompt: meanings.map(({ zh, partOfSpeech }) => withPartOfSpeech(zh.trim(), partOfSpeech)).filter(Boolean).join('；'),
})).filter(({ prompt }) => prompt).map((question, index) => ({ ...question, number: index + 1 })) ?? [])
type Question = (typeof questions.value)[number]
const ruler = ref<HTMLOListElement>()
const pages = shallowRef<Question[][][]>([])

function paginate() {
  const list = ruler.value
  if (!list || list.children.length !== questions.value.length) {
    pages.value = []
    return
  }
  const limit = list.getBoundingClientRect().height
  const columns: Question[][] = []
  let column: Question[] = []
  let occupied = 0
  questions.value.forEach((question, index) => {
    const height = list.children[index].getBoundingClientRect().height
    if (column.length && occupied + height > limit) {
      columns.push(column)
      column = []
      occupied = 0
    }
    column.push(question)
    occupied += height
  })
  if (column.length) columns.push(column)
  const result: Question[][][] = []
  for (let index = 0; index < columns.length; index += 2) {
    result.push(columns.slice(index, index + 2))
  }
  pages.value = result
}

watch([questions, ruler], paginate, { flush: 'post' })
const backRoute = computed(() => {
  const book = typeof route.query.book === 'string' ? route.query.book : sheet.value?.bookId
  const q = typeof route.query.q === 'string' ? route.query.q : undefined
  return sheet.value
    ? { name: 'parent-vocabulary-unit', params: { unitId: sheet.value.unit.id }, query: { book, q } }
    : { name: 'parent-vocabulary', query: { book } }
})

watch([() => route.params.unitId, () => route.query.book, retry], async ([unitId, bookId], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  sheet.value = undefined
  loading.value = true
  error.value = ''
  printError.value = ''

  try {
    const index = await directory.load()
    if (!current) return
    const selectedId = typeof bookId === 'string' && bookId ? bookId : index.defaultTextbookId
    if (!index.textbooks.some(({ id }) => id === selectedId)) {
      error.value = '找不到这册教材，请返回教材词表重新选择。'
      return
    }
    const { textbook, units } = await directory.loadBook(selectedId)
    if (!current) return
    const unit = units.find(({ id }) => id === unitId)
    if (!unit) {
      error.value = '在这册教材里找不到这个单元，请返回教材词表重新选择。'
      return
    }
    sheet.value = { bookId: textbook.id, bookTitle: textbook.title, unit }
  } catch {
    if (current) error.value = '暂时无法读取教材，请重试。'
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

async function printSheet() {
  if (printing.value || !pages.value.length) return
  const currentSheet = sheet.value
  printing.value = true
  printError.value = ''
  try {
    await document.fonts.ready
    if (!ruler.value || sheet.value !== currentSheet) return
    paginate()
    await nextTick()
    if (ruler.value && sheet.value === currentSheet && pages.value.length) window.print()
  } catch {
    printError.value = '暂时无法打开打印预览，请重试。'
  } finally {
    printing.value = false
  }
}
</script>

<template>
  <div class="dictation-view">
    <div class="dictation-toolbar">
      <ActionLink class="button secondary" :to="backRoute">
        <AppIcon name="back" :size="17" /> {{ sheet ? '返回单元词表' : '返回教材词表' }}
      </ActionLink>
      <button class="button primary" type="button" :disabled="printing || !pages.length" :aria-busy="printing || undefined" @click="printSheet">
        {{ printing ? '正在准备打印…' : '打印默写卷' }}
      </button>
    </div>
    <p v-if="printError" class="card state dictation-message" role="alert">{{ printError }}</p>
    <p v-if="loading" class="card state dictation-message" role="status">正在生成默写卷…</p>
    <div v-else-if="error" class="card state dictation-message" role="alert">
      <p>{{ error }}</p>
      <button class="button secondary" type="button" @click="retry++">重新读取</button>
    </div>
    <p v-else-if="!questions.length" class="card state dictation-message">这个单元暂无可用于默写的中文释义。</p>
    <template v-else-if="sheet">
      <ol ref="ruler" class="dictation-ruler question-list" aria-hidden="true">
        <li v-for="question in questions" :key="question.id" class="question-layout question-row">
          <span class="question-number">{{ question.number }}</span>
          <span class="question-prompt">{{ question.prompt }}</span>
          <span class="answer-line"></span>
        </li>
      </ol>
      <div v-if="pages.length" class="dictation-pages" aria-labelledby="dictation-title">
        <article v-for="(columns, pageIndex) in pages" :key="columns[0]?.[0]?.id" class="dictation-paper">
          <header v-if="pageIndex === 0" class="dictation-heading">
            <div class="dictation-heading-row">
              <h1 id="dictation-title">{{ sheet.bookTitle }} · {{ sheet.unit.title }}</h1>
              <div class="dictation-date">日期 <span></span></div>
            </div>
            <p class="dictation-instruction">根据中文释义，在横线上写出对应的英文单词或短语。共 {{ questions.length }} 题。</p>
          </header>
          <div class="dictation-columns">
            <div v-for="column in columns" :key="column[0]?.id">
              <div class="question-layout column-heading" aria-hidden="true">
                <span>题号</span><span>中文释义</span><span>写出英文</span>
              </div>
              <ol class="question-list" :start="column[0]?.number">
                <li v-for="question in column" :key="question.id" class="question-layout question-row">
                  <span class="question-number">{{ question.number }}</span>
                  <span class="question-prompt">{{ question.prompt }}</span>
                  <span class="answer-line" aria-hidden="true"></span>
                </li>
              </ol>
            </div>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dictation-view { --column-gap: 6mm; max-width: 790px; margin-inline: auto; }
.dictation-pages { display: grid; gap: 14px; }
.dictation-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.dictation-toolbar { justify-content: space-between; margin-bottom: 14px; }
.dictation-paper {
  padding: clamp(12px, 4vw, 36px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: #fff;
  color: #17202d;
}
.dictation-heading { display: grid; gap: 5px; margin-bottom: 10px; }
.dictation-heading-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 10px; }
.dictation-heading h1 { font-size: 1rem; }
.dictation-date { display: flex; align-items: baseline; gap: 5px; white-space: nowrap; }
.dictation-date span { width: clamp(50px, 14vw, 100px); border-bottom: 1px solid currentColor; }
.dictation-instruction { text-align: left; font-size: .9rem; }
.dictation-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--column-gap); }
.question-list { margin: 0; padding: 0; list-style: none; }
.dictation-ruler {
  position: fixed;
  inset: 0 auto auto -10000px;
  width: calc((182mm - var(--column-gap)) / 2);
  height: 245mm;
  visibility: hidden;
  pointer-events: none;
}
.question-layout {
  display: grid;
  grid-template-columns: 2em minmax(0, 1fr) minmax(0, 1.08fr);
  align-items: center;
  gap: .35em;
  font-size: 10.5pt;
  line-height: 1.5;
}
.question-row { padding-block: 2.5mm; }
.column-heading { padding-block: 1mm; font-weight: 700; border-bottom: 1px solid #797f88; }
.question-number { text-align: center; font-variant-numeric: tabular-nums; }
.question-prompt { overflow-wrap: anywhere; }
.answer-line { display: block; min-height: 5.6mm; border-bottom: 1px solid #323841; }

@media screen and (max-width: 900px) {
  .dictation-columns { grid-template-columns: minmax(0, 1fr); }
  .column-heading { display: none; }
}

@page dictation-sheet { size: A4 portrait; margin: 0 14mm; }

@media print {
  .dictation-toolbar, .dictation-message, .dictation-ruler { display: none; }
  .dictation-view { max-width: none; margin: 0; }
  .dictation-pages { display: block; }
  .dictation-paper { page: dictation-sheet; padding: 10mm 0; border: 0; color: #000; background: #fff; break-inside: avoid; }
  .dictation-paper:not(:last-child) { break-after: page; }
  .dictation-heading { gap: 1mm; margin-bottom: 2mm; }
  .dictation-heading h1 { font-size: 11pt; }
  .dictation-date span { width: 29mm; }
  .answer-line { border-color: #000; }
}
</style>
