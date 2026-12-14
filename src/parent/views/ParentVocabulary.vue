<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElInput } from 'element-plus'
import 'element-plus/es/components/input/style/css'
import AppIcon from '../../shared/components/AppIcon.vue'
import TextbookPicker from '../../shared/components/TextbookPicker.vue'
import type { loadTextbook } from '../../services/textbook/catalog'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'

const directory = useTextbookDirectoryStore()
const route = useRoute()
const router = useRouter()
const catalog = shallowRef<Awaited<ReturnType<typeof loadTextbook>>>()
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const selectedBook = computed(() => {
  const index = directory.directory
  if (!index) return undefined
  return index.textbooks.find((book) => book.id === route.query.book)
    ?? index.textbooks.find((book) => book.id === index.defaultTextbookId)
})
const units = computed(() => catalog.value?.units ?? [])
const wordCount = computed(() => units.value.reduce((total, { words }) => total + words.length, 0))
const search = ref('')
const searchInput = ref<InstanceType<typeof ElInput>>()
const isUnitView = computed(() => route.name === 'parent-vocabulary-unit')
const unit = computed(() => units.value.find((entry) => entry.id === route.params.unitId))
const incomingSearch = computed(() => typeof route.query.q === 'string' ? route.query.q.trim() : '')
const query = computed(() => normalize(search.value))
const showUnit = computed(() => isUnitView.value && !query.value)
const activeSearch = computed(() => showUnit.value ? incomingSearch.value : search.value.trim())
const unitListRoute = computed(() => bookRoute(selectedBook.value?.id, activeSearch.value))

function bookRoute(book?: string, q = '') {
  return { name: 'parent-vocabulary', query: { book, q: q || undefined } }
}

function selectBook(id: string) {
  void router.push(bookRoute(id, activeSearch.value))
}

let sequence = 0

async function loadBook() {
  const id = selectedBook.value?.id
  if (!id) return
  const request = ++sequence
  catalog.value = undefined
  status.value = 'loading'
  try {
    const data = await directory.loadBook(id)
    if (request !== sequence || selectedBook.value?.id !== id) return
    catalog.value = data
    status.value = 'ready'
  } catch {
    if (request === sequence && selectedBook.value?.id === id) status.value = 'error'
  }
}

function loadDirectory() {
  void directory.load().catch(() => {})
}

onMounted(loadDirectory)
watch(() => selectedBook.value?.id, loadBook, { immediate: true })

watch([() => route.path, () => route.query.book, incomingSearch], () => {
  search.value = isUnitView.value ? '' : incomingSearch.value
}, { immediate: true })

function normalize(value: string) {
  return value.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim()
}

const groups = computed(() => units.value
  .map((unit) => ({
    id: unit.id,
    title: unit.title,
    words: query.value ? unit.words.filter((word) => normalize(word.word).includes(query.value)) : unit.words,
  }))
  .filter((group) => !query.value || group.words.length > 0))
const resultCount = computed(() => groups.value.reduce((total, group) => total + group.words.length, 0))
const unitQuery = computed(() => normalize(incomingSearch.value))
const unitWords = computed(() => {
  const words = unit.value?.words ?? []
  return unitQuery.value ? words.filter((word) => normalize(word.word).includes(unitQuery.value)) : words
})
const focusedWordId = computed(() => showUnit.value && typeof route.query.word === 'string' ? route.query.word : undefined)

watch([status, () => route.path], ([state]) => {
  if (state === 'ready' && !focusedWordId.value) searchInput.value?.focus()
}, { flush: 'post' })

watch([focusedWordId, unitWords], async ([id, words], _, onCleanup) => {
  if (!id || !words.some((word) => word.id === id)) return
  let current = true
  onCleanup(() => { current = false })
  await nextTick()
  if (current) document.getElementById(`catalog-word-${id}`)?.focus()
}, { immediate: true })

function selectMatchingUnit(event: MouseEvent, unitId: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  if (unitId === unit.value?.id && search.value.trim() === incomingSearch.value) search.value = ''
}

function clearSearch() {
  search.value = ''
  searchInput.value?.focus()
}
</script>

<template>
  <div class="card vocabulary-search" role="search">
    <label for="vocabulary-search">搜索全册词表</label>
    <div class="search-controls">
      <ElInput
        id="vocabulary-search"
        ref="searchInput"
        v-model="search"
        placeholder="输入英文单词或短语"
        autocomplete="off"
        autocapitalize="off"
        :spellcheck="false"
        :disabled="status !== 'ready'"
      />
      <button class="button secondary" type="button" :disabled="!search" @click="clearSearch">清空</button>
    </div>
    <p v-if="query && status === 'ready'" class="muted" role="status">
      找到 {{ resultCount }} 条词条，分布于 {{ groups.length }} 个单元
    </p>
  </div>
  <div v-if="directory.directory" class="card vocabulary-books">
    <TextbookPicker label="选择教材" :books="directory.directory.textbooks" :selected-id="selectedBook?.id"
      @select="selectBook" />
    <RouterLink class="button secondary" :to="{ name: 'parent-vocabulary-maintenance', query: { book: selectedBook?.id } }">词库维护</RouterLink>
  </div>
  <RouterLink v-if="isUnitView" class="back-link" :to="unitListRoute">
    <AppIcon name="back" :size="17" /> 返回单元列表
  </RouterLink>
  <header class="page-heading">
    <h1>{{ query ? '搜索结果' : showUnit ? unit?.title ?? '单元词表' : '教材词表' }}</h1>
    <p v-if="selectedBook">{{ selectedBook.title }}</p>
    <p v-if="catalog && status === 'ready'" class="muted">
      版次 {{ catalog.textbook.edition || '未注明' }} · {{ units.length }} 个单元 · {{ wordCount }} 个词条
    </p>
    <span v-if="catalog?.textbook.isDemo" class="demo-tag">演示数据</span>
    <div v-if="showUnit && status === 'ready' && unit?.words.length" class="actions unit-print-actions">
      <RouterLink class="button primary" :to="{ name: 'parent-vocabulary-dictation', params: { unitId: unit.id },
        query: { book: selectedBook?.id, q: incomingSearch || undefined } }">
        生成默写卷
      </RouterLink>
    </div>
  </header>

  <div v-if="directory.status === 'error' || status === 'error'" class="card state" role="alert">
    <p>{{ directory.status === 'error' ? '教材目录读取失败。' : '教材词表读取失败。' }}</p>
    <button class="button secondary" type="button" @click="directory.status === 'error' ? loadDirectory() : loadBook()">
      重新加载
    </button>
  </div>
  <div v-else-if="status !== 'ready'" class="card state" role="status">正在读取教材…</div>
  <template v-else>
    <template v-if="!showUnit">
      <p v-if="!units.length" class="card state">这册教材暂无单元。</p>
      <p v-else-if="!groups.length" class="card state">没有匹配的词条。可以试试输入部分拼写。</p>
      <ul v-else class="unit-links">
        <li v-for="group in groups" :key="group.id">
          <RouterLink
            class="card unit-link"
            :to="{ name: 'parent-vocabulary-unit', params: { unitId: group.id },
              query: { book: selectedBook?.id, q: query ? search.trim() : undefined } }"
            @click="selectMatchingUnit($event, group.id)"
          >
            <AppIcon name="book" />
            <strong>{{ group.title }}</strong>
            <span class="muted">{{ query ? '匹配 ' : '' }}{{ group.words.length }} 条</span>
            <span v-if="query" class="matches muted" lang="en">
              {{ group.words.slice(0, 4).map((word) => word.word).join(', ') }}{{ group.words.length > 4 ? ' …' : '' }}
            </span>
          </RouterLink>
        </li>
      </ul>
    </template>
    <p v-else-if="!unit" class="card state">找不到这个单元，请返回单元列表重新选择。</p>
    <p v-else-if="!unit.words.length" class="card state">这个单元暂无词条。</p>
    <section v-else class="card vocabulary-unit" :aria-label="`${unit.title} 词表`">
      <header v-if="unitQuery" class="unit-filter">
        <p>「{{ incomingSearch }}」在本单元匹配 {{ unitWords.length }} 条</p>
        <RouterLink class="button secondary"
          :to="{ name: 'parent-vocabulary-unit', params: { unitId: unit.id }, query: { book: selectedBook?.id } }">
          查看本单元全部
        </RouterLink>
      </header>
      <p v-if="!unitWords.length" class="unit-empty muted">本单元没有匹配的词条。</p>
      <ul v-else class="vocabulary-list">
          <li v-for="word in unitWords" :id="`catalog-word-${word.id}`" :key="word.id" class="vocabulary-entry"
            :tabindex="focusedWordId === word.id ? -1 : undefined" :class="{ 'is-focused-word': focusedWordId === word.id }">
            <div class="vocabulary-word">
              <strong lang="en">{{ word.word }}</strong>
              <p v-if="word.phonetics?.uk || word.phonetics?.us" class="phonetics muted">
                <span v-if="word.phonetics?.uk">{{ word.phonetics.uk }}</span>
                <span v-if="word.phonetics?.us && word.phonetics.us !== word.phonetics.uk">{{ word.phonetics.us }}</span>
              </p>
            </div>
            <ul class="vocabulary-meanings">
              <li v-for="(meaning, index) in word.meanings" :key="index">
                <span v-if="meaning.partOfSpeech" class="meaning-kind">{{ meaning.partOfSpeech }}</span>
                <span v-else-if="word.kind === 'expression'" class="meaning-kind">短语</span>
                {{ meaning.zh }}
              </li>
            </ul>
            <details class="vocabulary-details" :open="focusedWordId === word.id || undefined">
              <summary>词条详情</summary>
              <section v-if="word.phrases?.length">
                <h2>词组</h2>
                <ul><li v-for="(phrase, index) in word.phrases" :key="index"><span lang="en">{{ phrase.en }}</span> {{ phrase.zh }}</li></ul>
              </section>
              <section v-if="word.examples?.length">
                <h2>例句</h2>
                <ul><li v-for="(example, index) in word.examples" :key="index"><span lang="en">{{ example.en }}</span> {{ example.zh }}</li></ul>
              </section>
              <ul v-if="word.audios?.uk || word.audios?.us">
                <li v-if="word.audios?.uk">英式音频 {{ word.audios.uk }}</li>
                <li v-if="word.audios?.us">美式音频 {{ word.audios.us }}</li>
              </ul>
              <p v-if="!word.phrases?.length && !word.examples?.length && !word.audios?.uk && !word.audios?.us" class="muted">此词条暂无词组、例句或音频引用。</p>
            </details>
          </li>
      </ul>
    </section>
  </template>
</template>

<style scoped>
.vocabulary-search {
  display: grid;
  justify-items: start;
  gap: 8px;
  margin-bottom: 16px;
}

.vocabulary-search label { font-weight: 700; }
.vocabulary-details { grid-column: 1 / -1; min-width: 0; font-size: .875rem; overflow-wrap: anywhere; }
.vocabulary-entry.is-focused-word { background: var(--color-blue-soft); scroll-margin-block: 20px; }
.vocabulary-details summary { display: list-item; width: fit-content; padding: 6px 2px; cursor: pointer; color: var(--color-primary-strong); }
.vocabulary-details h2 { margin-top: 6px; font-size: .92rem; }
.vocabulary-details ul { margin: 3px 0 5px; padding-inline-start: 20px; }
.vocabulary-books { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 16px; }
.search-controls { display: flex; align-items: center; gap: 8px; width: min(100%, 440px); }
.search-controls .el-input { --el-input-height: 44px; flex: 1; min-width: 0; }
.search-controls .button { flex: none; }
.page-heading .demo-tag { margin-top: 6px; }
.unit-print-actions { margin-top: 12px; }
.unit-links { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.unit-link { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.unit-link:hover { border-color: var(--color-primary); }
.unit-link svg { color: var(--color-primary-strong); }
.unit-link .muted { margin-inline-start: auto; }
.unit-link .matches { flex-basis: 100%; margin-inline-start: 32px; overflow-wrap: anywhere; }
.vocabulary-unit { padding-block: 0; }
.unit-filter { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-block: 10px; border-bottom: 1px solid var(--color-border); }
.unit-empty { padding-block: 12px; }

.vocabulary-list, .vocabulary-meanings { margin: 0; padding: 0; list-style: none; }
.vocabulary-entry {
  display: grid;
  gap: 6px 16px;
  padding-block: 12px;
  overflow-wrap: anywhere;
}

.vocabulary-entry + .vocabulary-entry { border-top: 1px solid var(--color-border); }
.phonetics { display: flex; flex-wrap: wrap; gap: 2px 8px; font-size: .875rem; }
.vocabulary-meanings { display: grid; align-content: start; gap: 4px; }
.meaning-kind {
  display: inline-block;
  margin-inline-end: 4px;
  padding-inline: 5px;
  background: var(--color-blue-soft);
  color: #3d53a0;
  border-radius: 5px;
  font-size: .8125rem;
  font-weight: 700;
}

@media (min-width: 768px) {
  .vocabulary-entry { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
}
</style>
