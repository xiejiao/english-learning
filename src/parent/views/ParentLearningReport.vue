<script setup lang="ts">
import ActionLink from '../../shared/components/ActionLink.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { questionLabels } from '../../services/assessment/questions'
import { buildLearningReport, reportDimensions, reportSourceLabels, summarizeReport } from '../../services/learning/report'
import { masteryDays } from '../../services/rewards/config'
import { readStudentTextbook } from '../../storage/repositories/family'
import { readLearningReport } from '../../storage/repositories/learning-report'
import { useFamilyStore } from '../../stores/family'
import { useTextbookDirectoryStore } from '../../stores/textbook-directory'

const family = useFamilyStore()
const directory = useTextbookDirectoryStore()
const report = shallowRef<ReturnType<typeof buildLearningReport>>()
const loading = ref(false)
const error = ref(false)
const refresh = ref(0)
const period = ref(7)
const unitKey = ref('')
const periods = [{ days: 1, label: '今日' }, { days: 7, label: '最近 7 天' }, { days: 30, label: '最近 30 天' }]
const dimensions = { meaning: '词义', spelling: '拼写' } as const
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' })
const fullDate = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' })
const reportTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
const overview = computed(() => report.value?.overview)
const detail = computed(() => report.value ? summarizeReport(report.value, period.value, unitKey.value) : undefined)
const trendMaximum = computed(() => Math.max(1, ...(detail.value?.timeline ?? []).map(({ started, reviews, answers }) => started + reviews + answers)))

watch([() => family.managedStudent?.id, refresh], async ([id], previous, onCleanup) => {
  report.value = undefined
  error.value = false
  loading.value = !!id
  if (id !== previous?.[0]) unitKey.value = ''
  if (!id) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const [index, books, preference, history] = await Promise.all([
      directory.load(), directory.loadBooks(), readStudentTextbook(id), readLearningReport(id),
    ])
    const bookId = index.textbooks.find((book) => book.id === preference)?.id ?? index.defaultTextbookId
    if (current) {
      report.value = buildLearningReport(history, books, bookId)
      if (!report.value.sections.some((book) => book.units.some(({ key }) => key === unitKey.value))) unitKey.value = ''
    }
  } catch {
    if (current) error.value = true
  } finally {
    if (current) loading.value = false
  }
}, { immediate: true })

function accuracy(value?: number) {
  return value === undefined ? '暂无数据' : `${value}%`
}
</script>

<template>
  <header class="page-heading">
    <div class="metric-row">
      <h1>学习报告</h1>
      <button v-if="family.managedStudent" class="button secondary" type="button" :disabled="loading" :aria-busy="loading || undefined" @click="refresh++">
        {{ loading ? '正在读取…' : '刷新报告' }}
      </button>
    </div>
    <p v-if="family.managedStudent">{{ family.managedStudent.name }}<span v-if="report"> · 截至 {{ reportTime.format(report.now) }}</span></p>
  </header>
  <p v-if="!family.managedStudent" class="card state">暂无学生。</p>
  <p v-else-if="loading" class="card state" role="status">正在读取学习记录…</p>
  <p v-else-if="error" class="card state" role="alert">学习报告读取失败，请刷新报告重试。</p>
  <div v-else-if="report && overview && detail" class="learning-report">
    <section class="card report-section">
      <h2>当前学习概况</h2>
      <p v-if="overview.textbook">{{ overview.textbook.title }}<span v-if="overview.unit"> · {{ overview.unit }}</span></p>
      <p v-else class="muted">当前没有可统计的正式教材。</p>
      <dl class="stat-grid report-metrics">
        <template v-if="overview.textbook">
          <div><dt>本册词条数</dt><dd>{{ overview.currentStats.total }}</dd></div>
          <div><dt>本册已开始学习</dt><dd>{{ overview.currentStats.started }}</dd></div>
          <div><dt>本册词义掌握</dt><dd>{{ overview.currentStats.meaning }}</dd></div>
          <div><dt>本册拼写掌握</dt><dd>{{ overview.currentStats.spelling }}</dd></div>
          <div><dt>本册两项均掌握</dt><dd>{{ overview.currentStats.both }}</dd></div>
        </template>
        <div><dt>词义现已到期</dt><dd>{{ overview.due.meaning }}</dd></div>
        <div><dt>拼写现已到期</dt><dd>{{ overview.due.spelling }}</dd></div>
        <div><dt>个人生词</dt><dd>{{ overview.personalCount }}</dd></div>
      </dl>
      <p class="muted">最近学习 {{ overview.recentAt ? fullDate.format(overview.recentAt) : '暂无记录' }} ·
        连续达标 {{ overview.streak.current }} 天 · 最长 {{ overview.streak.longest }} 天</p>
      <p class="muted">开始学习按首次提交自评计数。掌握沿用成长规则：对应复习卡已进入 FSRS 复习阶段，至少在 {{ masteryDays }} 个不同日期客观答对，最近一次有效结果为答对。已浏览和自评记得分别记录。</p>
    </section>

    <section class="card report-section" aria-label="报告筛选">
      <div class="report-filters">
        <label>统计范围
          <select v-model.number="period"><option v-for="item in periods" :key="item.days" :value="item.days">{{ item.label }}</option></select>
        </label>
        <label>教材单元
          <select v-model="unitKey">
            <option value="">全部单元与个人生词</option>
            <optgroup v-for="book in report.sections" :key="book.id" :label="book.title">
              <option v-for="unit in book.units" :key="unit.key" :value="unit.key">{{ unit.title }}</option>
            </optgroup>
          </select>
        </label>
      </div>
      <p class="muted">以下活动按本地日期统计。单元筛选按词条所属单元，累计单元进度独立显示。</p>
    </section>

    <section class="card report-section">
      <h2>每日学习活动</h2>
      <p v-if="!detail.timeline.length" class="muted">这个范围内暂无学习、作答或复习记录。</p>
      <template v-else>
        <p class="report-key"><span class="activity-new">首次学习</span><span class="activity-practice">练习作答</span><span class="activity-review">复习完成</span></p>
        <div class="report-table-scroll" role="region" aria-label="每日活动明细" tabindex="0">
          <table class="report-table trend-table">
            <thead><tr><th scope="col">日期</th><th scope="col">首次学习</th><th scope="col">词义自评</th><th scope="col">拼写自评</th><th scope="col">练习</th><th scope="col">复习</th><th scope="col" aria-label="活动量"></th></tr></thead>
            <tbody>
              <tr v-for="day in detail.timeline" :key="day.day">
                <th scope="row"><time :datetime="day.day">{{ shortDate.format(day.date) }}</time></th><td>{{ day.started }}</td>
                <td>{{ day.meaning }}</td><td>{{ day.spelling }}</td><td>{{ day.answers }}</td><td>{{ day.reviews }}</td>
                <td aria-hidden="true"><div class="activity-bars">
                  <span v-for="(count, index) in [day.started, day.answers, day.reviews]" :key="index"
                    :class="['activity-new', 'activity-practice', 'activity-review'][index]" :style="{ width: `${count * 100 / trendMaximum}%` }"></span>
                </div></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted">自评维度按已完成学习轮次的完成日统计，同一天每词每维度计一次。复习按每天完成的不同卡片计数。</p>
      </template>
    </section>

    <section class="card report-section">
      <h2>练习与复习</h2>
      <p>练习首次答对率 {{ accuracy(detail.totalPractice.percent) }}<span v-if="detail.totalPractice.count">（{{ detail.totalPractice.correct }} / {{ detail.totalPractice.count }}）</span></p>
      <ul v-if="detail.practice.length" class="report-rows">
        <li v-for="row in detail.practice" :key="row.kind"><strong>{{ questionLabels[row.kind] }}</strong><span>{{ row.correct }} / {{ row.count }} · {{ accuracy(row.percent) }}</span></li>
      </ul>
      <p class="muted">练习按同一词条、同一题型在每个本地日的首次有效作答计数，跳过和重做轮次不计。旧版选词单独列出。</p>
      <ul class="report-rows">
        <li v-for="dimension in reportDimensions" :key="dimension">
          <strong>{{ dimensions[dimension] }}复习</strong>
          <span>现已到期 {{ detail.review.due[dimension] }} · 今日稍后到期 {{ detail.review.laterToday[dimension] }} · 期间完成 {{ detail.review.completed[dimension] }}</span>
        </li>
      </ul>
    </section>

    <section class="card report-section">
      <h2>教材与生词本对比</h2>
      <p v-if="detail.sources.every((row) => !row.studied && !row.practice.count && !row.reviewed)" class="muted">这个范围内暂无可对比的记录。</p>
      <ul v-else class="report-rows">
        <li v-for="row in detail.sources" :key="row.source">
          <strong>{{ reportSourceLabels[row.source] }}</strong>
          <span>首次学习 {{ row.studied }} · 练习正确率 {{ accuracy(row.practice.percent) }} · 复习完成 {{ row.reviewed }}</span>
        </li>
      </ul>
      <p class="muted">学习按首次学习来源归类，练习按出题来源归类。关联教材的生词复用教材复习卡，复习计入教材。</p>
    </section>

    <section class="card report-section">
      <h2>需要加强的词</h2>
      <p v-if="!detail.weak.length" class="muted">这个范围内暂无多次答错或逾期的项目。</p>
      <template v-else>
        <p class="muted">列出统计期间同一维度至少两天首次答错、复习多次迟于到期日，或目前仍逾期的词。自评后至少两天首次答错才标记差异。</p>
        <ul class="report-weak-list">
          <li v-for="row in detail.weak" :key="row.key">
            <details>
              <summary>
                <strong lang="en">{{ row.word.word.word }}</strong>
                <span class="report-dimension" :data-dimension="row.dimension">{{ dimensions[row.dimension] }}</span>
                <span v-if="row.wrong" class="muted">答错 {{ row.wrong }} 天</span>
                <span v-if="row.dueAt !== undefined" class="muted">当前逾期</span>
                <span v-if="row.overdue > 1" class="muted">{{ row.overdue }} 次逾期</span>
              </summary>
              <div class="report-word-detail">
                <p>{{ [row.word.bookTitle, row.word.unitTitle].filter(Boolean).join(' · ') }}</p>
                <ul v-if="row.word.word.meanings?.length">
                  <li v-for="(meaning, index) in row.word.word.meanings" :key="index">{{ meaning.partOfSpeech }} {{ meaning.zh }}</li>
                </ul>
                <p v-else class="muted">暂无释义。</p>
                <p v-if="row.mismatch">该维度自评为「记得」后，至少两天首次作答答错。</p>
                <p v-if="row.dueAt !== undefined">到期日 {{ fullDate.format(row.dueAt) }}</p>
                <ActionLink v-if="row.word.bookTitle" class="button secondary"
                  :to="{ name: 'parent-vocabulary-unit', params: { unitId: row.word.unitId }, query: { book: row.word.textbookId, word: row.word.wordId } }">打开教材词条</ActionLink>
                <ActionLink v-else-if="row.word.personalQuery" class="button secondary"
                  :to="{ name: 'parent-personal-vocabulary', query: { word: row.word.personalQuery } }">打开生词详情</ActionLink>
              </div>
            </details>
          </li>
        </ul>
      </template>
    </section>

    <section class="card report-section">
      <h2>累计单元进度</h2>
      <p v-if="!report.sections.length" class="muted">暂无教材单元。</p>
      <template v-for="book in report.sections" :key="book.id">
        <div v-if="book.units.some(({ key }) => !unitKey || unitKey === key)" class="report-section">
          <h3>{{ book.title }}</h3>
          <div class="report-table-scroll" role="region" :aria-label="book.title + '单元进度'" tabindex="0">
            <table class="report-table">
              <thead><tr><th scope="col">单元</th><th scope="col">已开始学习</th><th scope="col">词义掌握</th><th scope="col">拼写掌握</th><th scope="col">两项均掌握</th></tr></thead>
              <tbody>
                <tr v-for="unit in book.units.filter(({ key }) => !unitKey || key === unitKey)" :key="unit.key">
                  <th scope="row"><ActionLink :to="{ name: 'parent-vocabulary-unit', params: { unitId: unit.id }, query: { book: book.id } }">{{ unit.title }}</ActionLink></th>
                  <td>{{ unit.total ? `${unit.started} / ${unit.total}` : '暂无词条' }}</td><td>{{ unit.meaning }}</td><td>{{ unit.spelling }}</td><td>{{ unit.both }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.learning-report, .report-section { display: grid; gap: 10px; min-width: 0; }
.learning-report { gap: 14px; }
.report-metrics { grid-template-columns: repeat(auto-fit, minmax(min(100%, 120px), 1fr)); margin: 0; }
.report-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 8px 14px; }
.report-filters label { display: grid; min-width: 0; gap: 4px; font-weight: 650; }
.report-filters select { width: 100%; min-width: 0; min-height: 44px; padding: 6px; border: 1px solid var(--color-border); border-radius: 8px; background: white; color: inherit; }
.report-table-scroll { max-width: 100%; overflow-x: auto; }
.report-table { width: 100%; border-collapse: collapse; font-size: .875rem; }
.report-table :is(th, td) { text-align: start; white-space: nowrap; padding: 7px 8px; border-bottom: 1px solid var(--color-border); }
.report-table a { color: var(--color-primary-strong); text-decoration: underline; }
.activity-bars { display: flex; width: clamp(52px, 12vw, 140px); height: 7px; overflow: hidden; border-radius: 4px; }
.report-key { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .85rem; }
.report-key span { display: inline-flex; align-items: center; gap: 5px; }
.report-key span::before { content: ''; width: 9px; height: 9px; border-radius: 2px; background: var(--series-color); }
.activity-bars span { background: var(--series-color); }
.activity-new { --series-color: #28816c; } .activity-practice { --series-color: #5666ba; } .activity-review { --series-color: #9652a7; }
.report-rows, .report-weak-list { display: grid; list-style: none; margin: 0; padding: 0; }
.report-rows li { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--color-border); }
.report-weak-list li { min-width: 0; overflow-wrap: anywhere; }
.report-weak-list > li { border-bottom: 1px solid var(--color-border); }
.report-weak-list summary { cursor: pointer; padding: 9px 0; }
.report-weak-list summary span { margin-inline-start: 6px; }
.report-dimension { display: inline-block; padding: 2px 6px; border-radius: 5px; color: #344ba2; background: #e9edff; font-size: .8rem; }
.report-dimension[data-dimension='spelling'] { color: #235c4d; background: #e0f4ea; }
.report-word-detail { display: grid; gap: 6px; padding: 3px 0 12px 16px; }
.report-word-detail ul { margin: 0; padding-inline-start: 18px; }
.report-word-detail .button { justify-self: start; }
</style>
