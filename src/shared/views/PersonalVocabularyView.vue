<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { downloadJson } from '../../services/backup/download'
import { DEFAULT_PERSONAL_DAILY_LIMIT, isPersonalDailyLimit, remembersBoth, studyWordKey } from '../../services/learning/new-words'
import { localReviewDay } from '../../services/review/review-queue'
import {
  normalizePersonalWord, personalFileFormat, readPersonalFile, resolvePersonalEntry,
  type BookVocabulary, type PersonalImportPreview,
} from '../../services/textbook/personal-vocabulary'
import { readPersonalDailyLimit, readPersonalProgress, savePersonalDailyLimit } from '../../storage/repositories/learning'
import { listAssessments } from '../../storage/repositories/assessments'
import { readStudentTextbook } from '../../storage/repositories/family'
import {
  addPersonalWord, archivePersonalEntry, importPersonalEntries, listPersonalEntries, updatePersonalEntry,
} from '../../storage/repositories/personal-vocabulary'
import { readPersonalReviewCards } from '../../storage/repositories/reviews'
import { useFamilyStore } from '../../stores/family'
import { useLearningStore } from '../../stores/learning'
import { usePersonalVocabularyStore } from '../../stores/personal-vocabulary'
import { useTextbookStore } from '../../stores/textbook'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import type { SelfRating, WordProgress } from '../../types/learning'
import type { AssessmentSession, QuestionKind } from '../../types/assessment'
import {
  PERSONAL_SCOPE, sourceLabels, type PersonalEntry, type PersonalImportStrategy, type PersonalSource,
  type PersonalSourceType, type PersonalWordDetails,
} from '../../types/personal-vocabulary'
import type { ReviewCard, ReviewDimension } from '../../types/review'
import ActionLink from '../components/ActionLink.vue'
import PersonalWordEditor from '../components/PersonalWordEditor.vue'

const family = useFamilyStore()
const route = useRoute()
const directory = useTextbookDirectoryStore()
const catalog = useTextbookStore()
const personal = usePersonalVocabularyStore()
const learning = useLearningStore()
const isParent = computed(() => route.meta.role === 'parent')
const student = computed(() => isParent.value
  ? family.managedStudent
  : family.activeMember?.role === 'student' ? family.activeMember : undefined)
const entries = shallowRef<PersonalEntry[]>([])
const books = shallowRef<BookVocabulary[]>([])
const progress = shallowRef<WordProgress[]>([])
const cards = shallowRef<ReviewCard[]>([])
const assessments = shallowRef<AssessmentSession[]>([])
const parentBook = ref<string>()
const preferredBook = computed(() => isParent.value ? parentBook.value : catalog.textbook?.id)
const loadedStudent = ref('')
const pending = ref<'add' | 'save' | 'archive' | 'limit' | 'export' | 'read' | 'import'>()
const busy = computed(() => !!pending.value)
const loading = ref(false)
const loadError = ref('')
const error = ref('')
const message = ref('')
const showAdd = ref(false)
const selectedWord = ref('')
const editing = ref(false)
const detailHeading = ref<HTMLElement>()
const search = ref('')
const searchInput = ref<HTMLInputElement>()
let searchFocusPending = true
const source = ref<PersonalSourceType | ''>('')
const sort = ref<'newest' | 'oldest'>('newest')
const archived = ref(false)
const limit = ref<number | ''>(DEFAULT_PERSONAL_DAILY_LIMIT)
const preview = shallowRef<PersonalImportPreview>()
const strategy = ref<PersonalImportStrategy>('new')
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const currentEntries = computed(() => loadedStudent.value === student.value?.id ? entries.value : [])
const materials = computed(() => currentEntries.value.map((entry) => resolvePersonalEntry(entry, books.value)))
const active = computed(() => materials.value.filter(({ entry }) => !entry.archivedAt))
const selected = computed(() => materials.value.find(({ entry }) => entry.normalized === selectedWord.value))
const selectedPractice = computed(() => {
  const reference = selected.value?.entry.reference
  const counts = { meaning: { total: 0, correct: 0 }, spelling: { total: 0, correct: 0 } }
  if (!isParent.value || !reference) return counts
  const dimensions: Partial<Record<QuestionKind, keyof typeof counts>> = { 'en-zh': 'meaning', spelling: 'spelling' }
  for (const session of assessments.value) {
    if (session.isDemo) continue
    session.answers.forEach((answer, index) => {
      const question = session.questions[index]
      if (!question || answer.skipReason || (question.unitId ?? session.unitId) !== reference.unitId || question.wordId !== reference.wordId) return
      const dimension = dimensions[question.kind]
      if (dimension) {
        counts[dimension].total++
        if (answer.correct) counts[dimension].correct++
      }
    })
  }
  return counts
})
const progressByWord = computed(() => new Map(progress.value.map((item) => [studyWordKey(item.unitId, item.wordId), item])))
const cardsByWord = computed(() => {
  const index = new Map<string, ReviewCard>()
  for (const card of cards.value) index.set(JSON.stringify([card.unitId, card.wordId, card.dimension]), card)
  return index
})
const dueToday = computed(() => {
  const end = localReviewDay(Date.now()).end
  return active.value.flatMap(({ entry }) => ['meaning', 'spelling'].flatMap((dimension) => {
    const { unitId, wordId } = entry.reference
    const card = cardsByWord.value.get(JSON.stringify([unitId, wordId, dimension]))
    return card && card.dueAt < end ? [card] : []
  }))
})
const mastered = computed(() => active.value.filter(({ entry }) => remembersBoth(progressFor(entry)?.lastRatings)).length)
const waiting = computed(() => active.value.filter(({ entry }) => !progressFor(entry)?.firstLearnedAt).length)
const filtered = computed(() => materials.value
  .filter(({ entry }) => Boolean(entry.archivedAt) === archived.value
    && entry.normalized.includes(normalizePersonalWord(search.value))
    && (!source.value || entry.sources.some((item) => item.type === source.value)))
  .sort((a, b) => sort.value === 'newest'
    ? b.entry.addedAt.localeCompare(a.entry.addedAt) : a.entry.addedAt.localeCompare(b.entry.addedAt)))
const duplicates = computed(() => {
  const existing = new Set(currentEntries.value.map(({ normalized }) => normalized))
  return preview.value?.entries.filter(({ normalized }) => existing.has(normalized)).length ?? 0
})

function progressFor({ reference }: PersonalEntry) {
  return progressByWord.value.get(studyWordKey(reference.unitId, reference.wordId))
}

function ratingText(rating?: SelfRating) {
  return rating === 'remembered' ? '记得' : rating === 'forgotten' ? '没记住' : '未自评'
}

function dueText({ reference }: PersonalEntry, dimension: ReviewDimension) {
  const card = cardsByWord.value.get(JSON.stringify([reference.unitId, reference.wordId, dimension]))
  return card ? dateTime.format(card.dueAt) : '未安排'
}

let readVersion = 0
async function load() {
  const version = ++readVersion
  const userId = student.value?.id
  loadError.value = ''
  loading.value = !!userId
  if (!userId) return
  try {
    const [rows, allBooks, savedLimit, practice, preference] = await Promise.all([
      listPersonalEntries(userId), directory.loadBooks(), readPersonalDailyLimit(userId),
      isParent.value ? listAssessments(userId) : [],
      isParent.value ? readStudentTextbook(userId) : undefined,
    ])
    const [wordProgress, reviewCards] = await Promise.all([
      readPersonalProgress(userId, rows.map((entry) => ({
        ...entry.reference, unitTitle: '', word: resolvePersonalEntry(entry, allBooks).word,
      }))),
      readPersonalReviewCards(userId, rows.map(({ reference }) => reference)),
    ])
    if (version !== readVersion || student.value?.id !== userId) return
    books.value = allBooks
    entries.value = rows
    progress.value = wordProgress
    cards.value = reviewCards
    assessments.value = practice
    parentBook.value = allBooks.find(({ textbook }) => textbook.id === preference)?.textbook.id ?? directory.directory?.defaultTextbookId
    limit.value = savedLimit
    loadedStudent.value = userId
  } catch (cause) {
    if (version === readVersion && student.value?.id === userId) {
      loadError.value = cause instanceof Error ? cause.message : '生词本读取失败，请重试。'
    }
  } finally {
    if (version === readVersion) loading.value = false
  }
}

watch(() => student.value?.id, () => {
  searchFocusPending = true
  loadedStudent.value = ''
  selectedWord.value = ''
  editing.value = false
  showAdd.value = false
  preview.value = undefined
  message.value = ''
  error.value = ''
  void load()
}, { immediate: true })

watch(searchInput, (input) => {
  if (!input || !searchFocusPending) return
  searchFocusPending = false
  if (!isParent.value || typeof route.query.word !== 'string') input.focus()
}, { flush: 'post' })

async function run(operation: NonNullable<typeof pending.value>, action: (userId: string) => Promise<void>, changed = true) {
  const userId = student.value?.id
  if (!userId || busy.value || loading.value || loadedStudent.value !== userId) return
  pending.value = operation
  error.value = ''
  message.value = ''
  try {
    await action(userId)
    if (changed) {
      if (isParent.value) personal.invalidate(userId)
      else {
        await personal.load(true)
        await learning.load()
      }
      if (student.value?.id === userId) await load()
    }
  } catch (cause) {
    if (student.value?.id === userId) {
      error.value = cause instanceof SyntaxError ? '所选文件不是有效的 JSON。'
        : cause instanceof Error ? cause.message : '操作失败，请重试。'
    }
  } finally {
    pending.value = undefined
  }
}

function add(word: string, source: PersonalSource) {
  void run('add', async (userId) => {
    const created = await addPersonalWord(userId, word, source, books.value, preferredBook.value)
    if (student.value?.id !== userId) return
    showAdd.value = false
    selectedWord.value = created.normalized
    message.value = created.reference.textbookId === PERSONAL_SCOPE
      ? '已添加。补充中文释义后即可安排学习。' : '已添加，并关联教材原词条。'
  })
}

async function showDetails(key: string) {
  selectedWord.value = key
  editing.value = false
  await nextTick()
  detailHeading.value?.focus()
}

watch([() => route.query.word, currentEntries], ([word, rows]) => {
  if (!isParent.value || typeof word !== 'string') return
  const entry = rows.find(({ normalized }) => normalized === word)
  if (entry) {
    archived.value = !!entry.archivedAt
    void showDetails(entry.normalized)
  }
}, { immediate: true })

function save(details: PersonalWordDetails, sources: PersonalSource[]) {
  const key = selected.value?.entry.normalized
  if (!key) return
  void run('save', async (userId) => {
    await updatePersonalEntry(userId, key, details, sources)
    if (student.value?.id !== userId) return
    editing.value = false
    message.value = '已保存个人资料。'
  })
}

function archive(entry: PersonalEntry) {
  void run('archive', async (userId) => {
    await archivePersonalEntry(userId, entry.normalized, !entry.archivedAt)
    if (student.value?.id !== userId) return
    message.value = entry.archivedAt ? '已恢复到生词本。' : '已归档，可以在归档列表恢复。'
  })
}

function saveLimit() {
  if (limit.value === '' || !isPersonalDailyLimit(limit.value)) return
  const value = limit.value
  void run('limit', async (userId) => {
    await savePersonalDailyLimit(userId, value)
    if (student.value?.id !== userId) return
    message.value = '已保存每日个人生词上限。'
  })
}

function exportWords() {
  void run('export', async (userId) => {
    const exportedAt = new Date().toISOString()
    const words = (await listPersonalEntries(userId)).map((record) => {
      const { userId: _, ...entry } = record
      const { unit } = resolvePersonalEntry(record, books.value)
      return { ...entry, textbookWord: unit?.words.find(({ id }) => id === record.reference.wordId) }
    })
    downloadJson({ format: personalFileFormat, schemaVersion: 1, exportedAt, sourceStudentId: userId, entries: words },
      `personal-vocabulary-${userId}-${exportedAt.slice(0, 10)}.json`)
    if (student.value?.id === userId) message.value = '已发起生词本下载。'
  }, false)
}

function previewFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  preview.value = undefined
  if (!file) return
  void run('read', async (userId) => {
    const raw = await file.text()
    if (student.value?.id !== userId) return
    preview.value = readPersonalFile(raw, books.value)
    strategy.value = 'new'
  }, false)
}

function confirmImport() {
  const proposed = preview.value
  if (!proposed?.entries.length || proposed.issues.length) return
  void run('import', async (userId) => {
    const result = await importPersonalEntries(userId, proposed.entries, strategy.value, books.value, preferredBook.value)
    if (student.value?.id !== userId) return
    preview.value = undefined
    message.value = `导入完成。新增 ${result.added} 条，合并 ${result.merged} 条，跳过 ${result.skipped} 条。`
  })
}
</script>

<template>
  <div class="personal-vocabulary">
    <header class="page-heading">
      <h1>{{ isParent ? '学生生词本' : '我的生词本' }}</h1>
      <p v-if="student">{{ student.name }}</p>
    </header>
    <p v-if="!student" class="card state">暂无学生。</p>
    <p v-if="message" class="card state" role="status">{{ message }}</p>
    <div v-if="loadError" class="card state" role="alert">
      <p>{{ loadError }}</p>
      <button class="button secondary" type="button" :disabled="busy || loading" @click="load">重新读取</button>
    </div>
    <p v-if="error" class="card state" role="alert">{{ error }}</p>
    <p v-if="loading" class="card state" role="status">正在读取生词本…</p>
    <template v-else-if="student && loadedStudent === student.id">
      <section class="card personal-panel" aria-label="生词本统计">
        <dl class="stat-grid personal-stats">
          <div><dt>生词总数</dt><dd>{{ active.length }}</dd></div>
          <div><dt>待学习</dt><dd>{{ waiting }}</dd></div>
          <div><dt>今日待复习</dt><dd>{{ dueToday.length }}</dd></div>
          <div><dt>词义和拼写都记得</dt><dd>{{ mastered }}</dd></div>
        </dl>
        <p class="muted">待复习卡片 · 词义 {{ dueToday.filter((card) => card.dimension === 'meaning').length }} · 拼写 {{ dueToday.filter((card) => card.dimension === 'spelling').length }}</p>
        <div class="actions">
          <button class="button primary" type="button" :disabled="busy" @click="showAdd = true">添加生词</button>
          <template v-if="!isParent">
            <RouterLink v-if="learning.canLearnPersonal || learning.personalActive" class="button secondary" :to="{ name: 'student-personal-learn' }">
              {{ learning.personalActive ? '继续学习生词' : '学习生词' }}
            </RouterLink>
            <RouterLink v-if="active.some(({ word }) => word.meanings.length)" class="button secondary"
              :to="{ name: 'student-assessment', params: { unitId: '' }, query: { scope: 'personal' } }">练习生词</RouterLink>
            <RouterLink v-if="dueToday.length" class="button secondary" :to="{ name: 'student-review' }">去复习</RouterLink>
          </template>
        </div>
      </section>
      <section v-if="showAdd" class="card personal-panel">
        <h2>添加生词</h2>
        <PersonalWordEditor :busy="busy" :saving="pending === 'add'" @add="add" @cancel="showAdd = false" />
      </section>
      <section v-if="selected" class="card personal-panel" aria-label="生词详情">
        <header class="metric-row">
          <h2 ref="detailHeading" tabindex="-1" lang="en">{{ selected.word.word }}</h2>
          <button class="button secondary" type="button" @click="selectedWord = ''; editing = false">关闭</button>
        </header>
        <p v-if="selected.entry.reference.textbookId !== PERSONAL_SCOPE">
          教材已有 · {{ selected.textbookTitle ?? '教材暂不可用' }} {{ selected.unit?.title }}
        </p>
        <p class="muted">添加于 {{ dateTime.format(new Date(selected.entry.addedAt)) }}</p>
        <p v-if="selected.word.phonetics?.uk || selected.word.phonetics?.us">{{ selected.word.phonetics?.uk }} {{ selected.word.phonetics?.us }}</p>
        <ul v-if="selected.word.meanings.length">
          <li v-for="(meaning, index) in selected.word.meanings" :key="index">{{ meaning.partOfSpeech }} {{ meaning.zh }}</li>
        </ul>
        <p v-else class="muted">暂无释义。补充后即可安排学习、练习与复习。</p>
        <ul v-if="selected.word.phrases?.length || selected.word.examples?.length">
          <li v-for="(usage, index) in [...(selected.word.phrases ?? []), ...(selected.word.examples ?? [])]" :key="index">{{ usage.en }} {{ usage.zh }}</li>
        </ul>
        <p>词义 {{ ratingText(progressFor(selected.entry)?.lastRatings?.meaning) }} · 下次复习 {{ dueText(selected.entry, 'meaning') }}</p>
        <p>拼写 {{ ratingText(progressFor(selected.entry)?.lastRatings?.spelling) }} · 下次复习 {{ dueText(selected.entry, 'spelling') }}</p>
        <p v-if="isParent" class="muted">
          词义练习 {{ selectedPractice.meaning.total ? `答对 ${selectedPractice.meaning.correct} / ${selectedPractice.meaning.total}` : '暂无作答' }} ·
          拼写练习 {{ selectedPractice.spelling.total ? `答对 ${selectedPractice.spelling.correct} / ${selectedPractice.spelling.total}` : '暂无作答' }}
        </p>
        <ul class="personal-sources">
          <li v-for="(item, index) in selected.entry.sources" :key="index">
            <strong>{{ sourceLabels[item.type] }}</strong> {{ item.title }}
            <p v-if="item.sentence" lang="en">{{ item.sentence }}</p>
            <p v-if="item.note">{{ item.note }}</p>
          </li>
        </ul>
        <PersonalWordEditor v-if="editing" :key="selected.entry.normalized" :entry="selected.entry" :busy="busy" :saving="pending === 'save'"
          @save="save" @cancel="editing = false" />
        <div v-else class="actions">
          <button class="button secondary" type="button" :disabled="busy" @click="editing = true">编辑</button>
          <button class="button secondary" type="button" :disabled="busy" :aria-busy="pending === 'archive' || undefined" @click="archive(selected.entry)">
            {{ pending === 'archive' ? '正在保存…' : selected.entry.archivedAt ? '恢复到生词本' : '归档' }}
          </button>
        </div>
      </section>
      <section class="card personal-panel">
        <h2>生词列表</h2>
        <div class="personal-filters">
          <label>搜索单词 <input ref="searchInput" v-model="search" type="search" /></label>
          <label>来源
            <select v-model="source">
              <option value="">全部来源</option>
              <option v-for="(label, value) in sourceLabels" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <label>添加时间
            <select v-model="sort"><option value="newest">最新在前</option><option value="oldest">最早在前</option></select>
          </label>
          <label class="personal-check"><input v-model="archived" type="checkbox" />查看归档</label>
        </div>
        <ul v-if="filtered.length" class="personal-items">
          <li v-for="{ entry, word, textbookTitle, unit } in filtered" :key="entry.normalized">
            <button class="button secondary" type="button" :aria-expanded="selectedWord === entry.normalized"
              @click="showDetails(entry.normalized)"><strong lang="en">{{ word.word }}</strong></button>
            <p>{{ word.meanings[0]?.zh ?? '待补充释义' }}</p>
            <p class="muted">{{ [...new Set(entry.sources.map((item) => sourceLabels[item.type]))].join(' · ') }}</p>
            <p v-if="textbookTitle" class="muted">教材已有 · {{ textbookTitle }} {{ unit?.title }}</p>
            <p class="muted">词义 {{ ratingText(progressFor(entry)?.lastRatings?.meaning) }} · 拼写 {{ ratingText(progressFor(entry)?.lastRatings?.spelling) }}</p>
          </li>
        </ul>
        <p v-else class="muted">没有符合条件的生词。</p>
      </section>
      <section class="card personal-panel">
        <h2>导入与导出</h2>
        <p class="muted">个人 JSON 保存词条、资料与来源。音频仅保存地址或资源引用，可用浏览器发音。</p>
        <div class="actions">
          <button class="button secondary" type="button" :disabled="busy" :aria-busy="pending === 'export' || undefined" @click="exportWords">
            {{ pending === 'export' ? '正在导出…' : '导出生词本' }}
          </button>
          <label>读取生词本 JSON <input type="file" accept=".json,application/json" :disabled="busy" @change="previewFile" /></label>
        </div>
        <p v-if="pending === 'read'" class="muted" role="status">正在读取生词本文件…</p>
        <div v-if="preview" class="personal-panel">
          <h3>导入预览 · {{ student.name }}</h3>
          <p>总计 {{ preview.total }} · 新增 {{ preview.entries.length - duplicates }} · 重复 {{ duplicates }} · 异常 {{ preview.issues.length }}</p>
          <ul v-if="preview.issues.length" role="alert"><li v-for="issue in preview.issues" :key="issue">{{ issue }}</li></ul>
          <label>重复条目
            <select v-model="strategy">
              <option value="new">仅导入新条目</option>
              <option value="merge">合并来源信息</option>
            </select>
          </label>
          <div class="actions">
            <button class="button primary" type="button" :disabled="busy || !!preview.issues.length || !preview.entries.length"
              :aria-busy="pending === 'import' || undefined" @click="confirmImport">
              {{ pending === 'import' ? '正在导入…' : `确认导入到 ${student.name}` }}
            </button>
            <button class="button secondary" type="button" :disabled="busy" @click="preview = undefined">取消导入</button>
          </div>
        </div>
      </section>
      <section class="card personal-panel">
        <h2>每日个人生词</h2>
        <ActionLink v-if="isParent" class="button secondary" :to="{ name: 'parent-goals' }">设置每日自动加入上限</ActionLink>
        <form v-else class="actions" @submit.prevent="saveLimit">
          <label>每日自动加入上限 <input v-model.number="limit" type="number" min="0" step="1" required /></label>
          <button class="button secondary" type="submit" :disabled="busy" :aria-busy="pending === 'limit' || undefined">
            {{ pending === 'limit' ? '保存中…' : '保存' }}
          </button>
        </form>
        <p class="muted">设为 0 后仍可从生词本手动开始学习。</p>
      </section>
    </template>
  </div>
</template>

<style>
.personal-vocabulary { display: grid; gap: 14px; overflow-wrap: anywhere; }
.personal-vocabulary .personal-panel, .personal-vocabulary .personal-form, .personal-vocabulary .personal-fields { display: grid; gap: 10px; min-width: 0; }
.personal-vocabulary .personal-fields { border: 1px solid var(--color-border); border-radius: 10px; padding: 12px; margin: 0; }
.personal-vocabulary label { display: grid; gap: 4px; min-width: 0; }
.personal-vocabulary input:not([type="checkbox"]), .personal-vocabulary select, .personal-vocabulary textarea {
  width: 100%; min-width: 0; max-width: 100%; min-height: 42px; border: 1px solid var(--color-border);
  border-radius: 8px; padding: 7px 9px; background: #fff; color: inherit; font: inherit;
}
.personal-vocabulary .personal-filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
.personal-vocabulary .personal-check { display: flex; align-items: center; min-height: 42px; }
.personal-vocabulary .personal-items, .personal-vocabulary .personal-sources { list-style: none; margin: 0; padding: 0; }
.personal-vocabulary .personal-items li, .personal-vocabulary .personal-sources li { padding: 10px 0; border-top: 1px solid var(--color-border); }
.personal-vocabulary .personal-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (min-width: 600px) {
  .personal-vocabulary .personal-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
</style>
