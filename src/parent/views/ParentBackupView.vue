<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { downloadJson } from '../../services/backup/download'
import { currentBackupVersion, parseBackup, type BackupFile } from '../../services/backup/format'
import { checkBackupCatalog, loadBackupCatalog } from '../../services/backup/metadata'
import { rewardDay } from '../../services/rewards/rules'
import { exportBackup, markBackupDownload, readLastBackupDownload, readRestoreCheckpoint, restoreBackup } from '../../storage/repositories/backup'

type ParsedBackup = ReturnType<typeof parseBackup>
type Catalog = Awaited<ReturnType<typeof loadBackupCatalog>>
const proposed = shallowRef<ParsedBackup & { name: string; catalog: Catalog; compatibility: ReturnType<typeof checkBackupCatalog> }>()
const previous = shallowRef<ParsedBackup>()
const restored = ref(false)
const confirmed = ref(false)
const acceptedWarnings = ref(false)
const action = ref<'export' | 'read' | 'restore' | 'download'>()
const error = ref('')
const message = ref('')
const lastDownload = ref<string>()
const localNotice = ref('')
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const busy = computed(() => !!action.value)
const canRestore = computed(() => !!proposed.value && confirmed.value
  && (!proposed.value.compatibility.warnings.length || acceptedWarnings.value))

onMounted(async () => {
  const [checkpoint, date] = await Promise.allSettled([readRestoreCheckpoint(), readLastBackupDownload()])
  if (checkpoint.status === 'fulfilled') {
    if (!restored.value) previous.value = checkpoint.value
  } else localNotice.value = '暂时无法读取上次恢复前的快照。'
  if (date.status === 'fulfilled' && !lastDownload.value) lastDownload.value = date.value
})

async function download(backup: BackupFile, filename: string) {
  downloadJson(backup, `${filename}-${rewardDay(new Date(backup.exportedAt))}.json`)
  const at = new Date().toISOString()
  lastDownload.value = at
  message.value = '已发起备份下载。请到浏览器下载列表确认文件保存成功。'
  try { await markBackupDownload(at) } catch {
    localNotice.value = '已发起下载，最近下载时间暂时无法保存。'
  }
}

async function exportData() {
  if (busy.value) return
  action.value = 'export'
  error.value = ''
  message.value = ''
  localNotice.value = ''
  try {
    const catalog = await loadBackupCatalog()
    await download(await exportBackup(catalog.books), 'english-learning-backup')
    if (!catalog.complete) localNotice.value = '部分教材版本未能核对，本次仍已导出本地学习数据。'
  } catch {
    error.value = '备份导出失败，请重试。'
  } finally {
    action.value = undefined
  }
}

function cancelPreview() {
  proposed.value = undefined
  confirmed.value = false
  acceptedWarnings.value = false
}

async function prepare(name: string, read: () => Promise<ParsedBackup>) {
  if (busy.value) return
  cancelPreview()
  action.value = 'read'
  error.value = ''
  message.value = ''
  try {
    const parsed = await read()
    const catalog = await loadBackupCatalog()
    proposed.value = { ...parsed, name, catalog, compatibility: checkBackupCatalog(parsed.backup, catalog) }
  } catch (cause) {
    error.value = cause instanceof SyntaxError ? '所选文件不是有效的 JSON。'
      : cause instanceof Error ? cause.message : '无法读取这份备份。'
  } finally {
    action.value = undefined
  }
}

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void prepare(file.name, async () => parseBackup(await file.text()))
}

function previewPrevious() {
  const saved = previous.value
  if (saved) void prepare('上次恢复前的快照', async () => saved)
}

async function restore() {
  const selected = proposed.value
  if (!selected || !canRestore.value || busy.value) return
  action.value = 'restore'
  error.value = ''
  message.value = ''
  try {
    previous.value = { sourceVersion: currentBackupVersion, backup: await restoreBackup(selected.backup, selected.catalog.books) }
    restored.value = true
    localNotice.value = ''
    cancelPreview()
  } catch {
    error.value = '恢复未完成，浏览器中的原有数据已保留。请检查可用存储空间后重试。'
  } finally {
    action.value = undefined
  }
}

async function downloadPrevious() {
  if (!previous.value || busy.value) return
  action.value = 'download'
  error.value = ''
  try { await download(previous.value.backup, 'english-learning-before-restore') } catch {
    error.value = '恢复前快照下载失败，请重试。'
  } finally {
    action.value = undefined
  }
}

function reload() {
  window.location.reload()
}
</script>

<template>
  <header class="page-heading">
    <h1>备份与恢复</h1>
    <p>家庭数据保存在当前浏览器。请定期下载备份，换设备或清理浏览器前留一份。文件包含孩子的学习资料，请妥善保管。</p>
  </header>

  <div class="backup-page">
    <p v-if="error" class="card assessment-error" role="alert">{{ error }}</p>
    <p v-if="message" class="card" role="status">{{ message }}</p>
    <p v-if="localNotice" class="muted" role="status">{{ localNotice }}</p>

    <section v-if="restored" class="card backup-section">
      <h2>家庭备份已恢复</h2>
      <p>本机已自动保存替换前的快照。重新载入后可查看恢复的数据。</p>
      <div class="actions">
        <button class="button secondary" type="button" :disabled="busy" :aria-busy="action === 'download' || undefined" @click="downloadPrevious">
          {{ action === 'download' ? '正在准备下载…' : '下载恢复前的快照' }}
        </button>
        <button class="button primary" type="button" :disabled="busy" @click="reload">重新载入</button>
      </div>
    </section>

    <template v-else>
      <section class="card backup-section">
        <h2>导出完整家庭备份</h2>
        <p>包含成员与设置、两项记忆维度、练习、FSRS、个人生词、任务、奖励、背包、家园和本地教材补充资料。</p>
        <p class="muted">最近发起下载 {{ lastDownload ? dateTime.format(new Date(lastDownload)) : '暂无记录' }}</p>
        <div class="actions">
          <button class="button primary" type="button" :disabled="busy" :aria-busy="action === 'export' || undefined" @click="exportData">
            {{ action === 'export' ? '正在生成…' : '下载 JSON 备份' }}
          </button>
          <button v-if="previous" class="button secondary" type="button" :disabled="busy" :aria-busy="action === 'download' || undefined" @click="downloadPrevious">
            {{ action === 'download' ? '正在准备下载…' : '下载上次恢复前的快照' }}
          </button>
        </div>
      </section>

      <section class="card backup-section">
        <h2>完整恢复家庭数据</h2>
        <p>完整恢复会覆盖本浏览器中全家成员及其学习、奖励和家园数据，并替换本地教材补充资料。确认后会先自动保存当前数据快照。</p>
        <label for="backup-file">选择家庭备份 JSON</label>
        <input id="backup-file" class="backup-file" type="file" accept=".json,application/json" :disabled="busy" @change="selectFile" />
        <div v-if="previous" class="actions">
          <button class="button secondary" type="button" :disabled="busy" @click="previewPrevious">预览上次恢复前的快照</button>
        </div>
        <p v-if="action === 'read'" class="muted" role="status">正在校验备份并核对教材…</p>
        <template v-if="proposed">
          <div class="backup-preview">
            <h3>恢复预览</h3>
            <p>{{ proposed.name }} · V{{ proposed.sourceVersion }}<span v-if="proposed.backup.metadata.appVersion"> · 应用 {{ proposed.backup.metadata.appVersion }}</span></p>
            <p class="muted">导出于 {{ dateTime.format(new Date(proposed.backup.exportedAt)) }}</p>
            <p v-if="proposed.backup.metadata.fsrs" class="muted">复习调度 {{ proposed.backup.metadata.fsrs.schedulerVersion }} · 目标留存率 {{ Math.round(proposed.backup.metadata.fsrs.retention * 100) }}%</p>
            <p><strong>{{ proposed.backup.summary.familyMembers }} 位成员</strong> · {{ proposed.backup.data.familyMembers.map(({ name }) => name).join('、') }}</p>
            <dl class="backup-counts">
              <div><dt>学习</dt><dd>{{ proposed.backup.summary.wordProgress }} 条词条进度 · {{ proposed.backup.summary.studySessions }} 轮学习 · {{ proposed.backup.summary.practiceRecords }} 轮练习</dd></div>
              <div><dt>FSRS</dt><dd>{{ proposed.backup.summary.reviewCards }} 张复习卡 · {{ proposed.backup.summary.reviewLogs }} 条复习日志 · {{ proposed.backup.summary.reviewSessions }} 轮复习</dd></div>
              <div><dt>生词与设置</dt><dd>{{ proposed.backup.summary.personalVocabulary }} 条个人生词 · {{ proposed.backup.summary.userSettings }} 项设置 · {{ proposed.backup.summary.textbookOverrides }} 册教材补充资料</dd></div>
              <div><dt>成长与家园</dt><dd>{{ proposed.backup.summary.rewardEntries }} 条奖励与消费流水 · {{ proposed.backup.summary.dailyQuests }} 份每日任务 · {{ proposed.backup.summary.rewardAchievements }} 枚勋章 · {{ proposed.backup.summary.homeStates }} 座家园 · {{ proposed.backup.summary.homeInventory }} 项背包记录 · {{ proposed.backup.summary.homePets }} 份宠物设置</dd></div>
            </dl>
            <details v-if="proposed.compatibility.textbooks.length" class="backup-textbooks">
              <summary>教材版本与关联</summary>
              <p class="muted">静态教材随网站提供。备份保存教材引用和自行导入的补充词条。</p>
              <ul>
                <li v-for="book in proposed.compatibility.textbooks" :key="book.id">
                  <strong>{{ book.title ?? book.installedTitle ?? book.id }}</strong>
                  <p>备份版次 {{ book.edition ?? '未记录' }}<span v-if="book.catalogSchemaVersion"> · schema {{ book.catalogSchemaVersion }}</span> · 本站版次 {{ book.installedEdition ?? '未读取' }}</p>
                </li>
              </ul>
            </details>
            <div v-if="proposed.compatibility.warnings.length" class="backup-warning">
              <h3>教材或复习配置有差异</h3>
              <ul><li v-for="note in proposed.compatibility.warnings" :key="note">{{ note }}</li></ul>
              <label class="backup-confirm">
                <input v-model="acceptedWarnings" type="checkbox" :disabled="busy" />
                我已了解上述差异，仍要恢复这份备份
              </label>
            </div>
            <label class="backup-confirm">
              <input v-model="confirmed" type="checkbox" :disabled="busy" />
              确认用这份备份覆盖本浏览器的全部家庭数据
            </label>
            <div class="actions">
              <button class="button primary" type="button" :disabled="busy || !canRestore" :aria-busy="action === 'restore' || undefined" @click="restore">
                {{ action === 'restore' ? '正在保存快照并恢复…' : '确认覆盖并恢复' }}
              </button>
              <button class="button secondary" type="button" :disabled="busy" @click="cancelPreview">取消</button>
            </div>
          </div>
        </template>
      </section>

      <section class="card backup-section">
        <h2>仅导入个人生词本</h2>
        <p>为指定学生导入生词，可选择只新增或合并来源。家庭数据和其他学生的记录照常保留。</p>
        <div class="actions">
          <ActionLink class="button secondary" :to="{ name: 'parent-personal-vocabulary' }">前往学生生词本</ActionLink>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.backup-page, .backup-section, .backup-preview { display: grid; gap: 12px; min-width: 0; }
.backup-file { max-width: 100%; min-height: 44px; }
.backup-preview { padding-top: 12px; border-top: 1px solid var(--color-border); overflow-wrap: anywhere; }
.backup-counts { display: grid; gap: 6px; margin: 0; }
.backup-counts div { padding: 7px 10px; background: var(--color-page); border-radius: 6px; }
.backup-counts dt { font-weight: 700; }
.backup-counts dd { margin: 0; color: var(--color-text-secondary); }
.backup-textbooks summary { cursor: pointer; color: var(--color-primary-strong); padding-block: 6px; }
.backup-textbooks ul, .backup-warning ul { margin: 4px 0; padding-inline-start: 20px; }
.backup-textbooks li + li, .backup-warning li + li { margin-top: 4px; }
.backup-warning { padding: 10px; border-radius: 6px; background: #fff1d6; color: #693d0e; }
.backup-confirm { display: flex; align-items: center; gap: 8px; min-height: 44px; }
.backup-confirm input { flex: none; }
</style>
