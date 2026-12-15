<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { downloadJson } from '../../services/backup/download'
import { exportTextbook, findBrokenPersonalLinks, inspectVocabulary, previewTextbookImport, type TextbookImportPreview, type VocabularyIssue } from '../../services/textbook/maintenance'
import TextbookPicker from '../../shared/components/TextbookPicker.vue'
import { listTextbookPersonalLinks } from '../../storage/repositories/personal-vocabulary'
import { readNativePersonalSpellings, saveTextbookImport } from '../../storage/repositories/textbook-overrides'
import { useFamilyStore } from '../../stores/family'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'
import VocabularyIssues from '../components/VocabularyIssues.vue'

const route = useRoute()
const family = useFamilyStore()
const directory = useTextbookDirectoryStore()
const loaded = shallowRef<Awaited<ReturnType<typeof directory.loadBookWithOverride>>>()
const selected = ref(typeof route.query.book === 'string' ? route.query.book : '')
const exportUnit = ref('')
const sourceFile = shallowRef<{ name: string; raw: string; nativeWords: Set<string> }>()
const updateExisting = ref(false)
const confirmedEdition = ref(false)
const preview = shallowRef<TextbookImportPreview>()
const audit = shallowRef<VocabularyIssue[]>()
const action = ref<'check' | 'read' | 'import'>()
const busy = computed(() => !!action.value)
const loading = ref(true)
const error = ref('')
const feedback = ref('')
const request = ref(0)
const bookId = computed(() => directory.directory?.textbooks.find(({ id }) => id === selected.value)?.id ?? directory.directory?.defaultTextbookId)
const book = computed(() => loaded.value?.book)
const versionMismatch = computed(() => !!loaded.value?.override && loaded.value.override.edition !== book.value?.textbook.edition)
const previewErrors = computed(() => preview.value?.issues.filter(({ level }) => level === 'error').length ?? 0)
const auditErrors = computed(() => audit.value?.filter(({ level }) => level === 'error').length ?? 0)
const canApply = computed(() => {
  const plan = preview.value
  return !!book.value && !!plan && !!plan.changes.length && !previewErrors.value && !versionMismatch.value
    && (!plan.usesSelectedEdition || confirmedEdition.value)
})

async function loadDirectory() {
  loading.value = true
  error.value = ''
  try { await directory.load() } catch { error.value = '教材目录读取失败，请重试。'; loading.value = false }
}

watch([bookId, request], async ([id], _, onCleanup) => {
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  loading.value = true
  loaded.value = undefined
  audit.value = undefined
  preview.value = undefined
  sourceFile.value = undefined
  confirmedEdition.value = false
  exportUnit.value = ''
  error.value = ''
  try {
    const data = await directory.loadBookWithOverride(id)
    if (current) loaded.value = data
  } catch {
    if (current) error.value = '教材词库读取失败，请重试。'
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

void loadDirectory()

function changeBook(id: string) {
  feedback.value = ''
  updateExisting.value = false
  selected.value = id
}

function retry() {
  if (directory.status === 'error') void loadDirectory()
  else request.value++
}

async function check() {
  const target = book.value
  const index = directory.directory
  if (!target || !index || busy.value) return
  action.value = 'check'
  error.value = ''
  audit.value = undefined
  try {
    const [issues, links] = await Promise.all([
      inspectVocabulary(target), listTextbookPersonalLinks(target.textbook.id, index.textbooks.map(({ id }) => id)),
    ])
    const names = new Map(family.students.map(({ id, name }) => [id, name]))
    const broken = findBrokenPersonalLinks(target, links, index.textbooks.map(({ id }) => id))
    for (const entry of broken) {
      issues.push({ level: 'error', location: `${names.get(entry.userId) ?? entry.userId}的生词本 · ${entry.word}`,
        message: `找不到对应词条，或拼写已不一致（${entry.reference.textbookId} / ${entry.reference.unitId} / ${entry.reference.wordId}）。` })
    }
    audit.value = issues.sort((a, b) => a.level.localeCompare(b.level))
  } catch {
    error.value = '资料检查未完成，请重试。'
  } finally {
    action.value = undefined
  }
}

function downloadBook() {
  if (!book.value) return
  downloadJson(exportTextbook(book.value, exportUnit.value || undefined), `${book.value.textbook.id}${exportUnit.value ? '-' + exportUnit.value : ''}.json`)
}

function makePreview() {
  confirmedEdition.value = false
  if (!book.value || !sourceFile.value) return
  try {
    preview.value = previewTextbookImport(sourceFile.value.raw, book.value, updateExisting.value, sourceFile.value.nativeWords)
  } catch (cause) {
    preview.value = { additions: 0, updates: 0, skipped: 0, changes: [], addedWords: [], usesSelectedEdition: false,
      issues: [{ level: 'error', location: sourceFile.value.name,
        message: cause instanceof SyntaxError ? '所选文件不是有效的 JSON。' : '无法解析这份教材文件。' }] }
  }
}

watch(updateExisting, makePreview)

async function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !book.value || busy.value) return
  action.value = 'read'
  error.value = ''
  feedback.value = ''
  preview.value = undefined
  sourceFile.value = undefined
  try {
    const [raw, nativeWords] = await Promise.all([file.text(), readNativePersonalSpellings()])
    sourceFile.value = { raw, nativeWords, name: file.name }
    makePreview()
  } catch {
    error.value = '无法读取所选文件，请重试。'
  } finally {
    action.value = undefined
  }
}

async function applyImport() {
  const target = book.value
  const plan = preview.value
  if (!target || !plan || !canApply.value || busy.value) return
  action.value = 'import'
  error.value = ''
  try {
    await saveTextbookImport(target.textbook.id, target.textbook.edition, loaded.value?.override, plan.changes, plan.addedWords)
    feedback.value = `导入成功。新增 ${plan.additions} 条，更新 ${plan.updates} 条，跳过 ${plan.skipped} 条。`
    directory.invalidateVocabulary()
    request.value++
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '导入失败，原资料已保留。'
  } finally {
    action.value = undefined
  }
}
</script>

<template>
  <header class="page-heading">
    <ActionLink class="back-link" :to="{ name: 'parent-vocabulary', query: { book: bookId } }">返回教材词表</ActionLink>
    <h1>词库维护</h1>
  </header>
  <div class="vocabulary-maintenance">
    <section v-if="directory.directory" class="card maintenance-panel">
      <TextbookPicker label="选择教材" :books="directory.directory.textbooks" :selected-id="bookId" :disabled="busy" @select="changeBook" />
      <p v-if="book" class="muted">版次 {{ book.textbook.edition }} · {{ book.units.length }} 个单元</p>
      <p v-if="versionMismatch" class="assessment-error" role="alert">保存的本地资料属于 {{ loaded?.override?.edition }} 版，当前使用 {{ book?.textbook.edition }} 版。请先确认教材版本。</p>
    </section>
    <p v-if="loading" class="card state" role="status">正在读取教材…</p>
    <div v-if="error" class="card state" role="alert">
      <p>{{ error }}</p>
      <button v-if="!loaded || preview" class="button secondary" type="button" :disabled="busy" @click="retry">重新读取教材</button>
    </div>
    <p v-if="feedback" class="card state" role="status">{{ feedback }}</p>
    <template v-if="book && !loading">
      <section class="card maintenance-panel">
        <h2>检查词库资料</h2>
        <p class="muted">检查 {{ book.textbook.title }} 的词条和全家生词本中相关的教材引用。音频检查只访问本站可验证的文件。</p>
        <div class="actions">
          <button class="button primary" type="button" :disabled="busy" :aria-busy="action === 'check' || undefined" @click="check">
            {{ action === 'check' ? '正在检查…' : '开始检查' }}
          </button>
        </div>
        <template v-if="audit">
          <p role="status">{{ audit.length ? `发现 ${auditErrors} 项错误、${audit.length - auditErrors} 项资料提示。` : '未发现资料问题。' }}</p>
          <VocabularyIssues :issues="audit" :filename="`${bookId}-检查明细.json`" />
        </template>
      </section>

      <section class="card maintenance-panel">
        <h2>导出词库 JSON</h2>
        <label>导出范围
          <select v-model="exportUnit" :disabled="busy">
            <option value="">整册教材</option>
            <option v-for="unit in book.units" :key="unit.id" :value="unit.id">{{ unit.title }}</option>
          </select>
        </label>
        <div class="actions"><button class="button secondary" type="button" :disabled="busy" @click="downloadBook">下载词库 JSON</button></div>
      </section>

      <section class="card maintenance-panel">
        <h2>导入词库 JSON</h2>
        <p class="muted">支持本站导出的教材包，或当前教材的原始单元 JSON。导入应用于此浏览器，用于给现有单元补充词条或资料。</p>
        <label class="maintenance-check"><input v-model="updateExisting" type="checkbox" :disabled="busy || versionMismatch" /> 更新已有词条资料</label>
        <p class="muted">可先下载单元 JSON，编辑资料后再导入。勾选更新后，可修改释义、词性、音标、音频、词组和例句，保留原 ID、拼写、所属单元和排序。</p>
        <label>选择 JSON 文件<input type="file" accept=".json,application/json" :disabled="busy || versionMismatch" @change="selectFile" /></label>
        <p v-if="action === 'read'" class="muted" role="status">正在读取导入文件…</p>
        <template v-if="preview && sourceFile">
          <h3>导入预览</h3>
          <p>{{ sourceFile.name }} · {{ book.textbook.title }} · {{ book.textbook.edition }}</p>
          <p role="status">新增 {{ preview.additions }} 条 · 更新 {{ preview.updates }} 条 · 跳过 {{ preview.skipped }} 条 · 错误 {{ previewErrors }} 项</p>
          <p v-if="!preview.changes.length && !previewErrors" class="muted">没有待导入的变更。</p>
          <VocabularyIssues :issues="preview.issues" :filename="`${bookId}-导入问题.json`" />
          <label v-if="preview.usesSelectedEdition" class="maintenance-check">
            <input v-model="confirmedEdition" type="checkbox" :disabled="busy || !!previewErrors" /> 原始单元文件没有版次字段，我确认它属于当前所选教材及版次。
          </label>
          <p v-if="previewErrors" class="assessment-error">请修正文件中的错误，再重新选择文件。</p>
          <div class="actions">
            <button class="button primary" type="button" :disabled="busy || !canApply" :aria-busy="action === 'import' || undefined" @click="applyImport">
              {{ action === 'import' ? '正在导入…' : '确认导入' }}
            </button>
            <button class="button secondary" type="button" :disabled="busy" @click="sourceFile = undefined; preview = undefined">取消</button>
          </div>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.vocabulary-maintenance, .maintenance-panel { display: grid; gap: 12px; min-width: 0; }
.maintenance-panel label { display: grid; gap: 4px; justify-items: start; min-width: 0; }
.maintenance-panel select, .maintenance-panel input[type='file'] { max-width: 100%; min-height: 44px; }
.maintenance-panel select { padding: 6px 9px; border-radius: 8px; border: 1px solid var(--color-border); background: white; color: inherit; }
.maintenance-panel .maintenance-check { display: flex; align-items: center; gap: 8px; min-height: 44px; }
</style>
