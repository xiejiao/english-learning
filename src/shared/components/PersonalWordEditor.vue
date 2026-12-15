<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { PERSONAL_SCOPE, sourceLabels, type PersonalEntry, type PersonalSource, type PersonalWordDetails } from '../../types/personal-vocabulary'

const props = defineProps<{ entry?: PersonalEntry; busy: boolean; saving?: boolean }>()
const emit = defineEmits<{
  add: [word: string, source: PersonalSource]
  save: [details: PersonalWordDetails, sources: PersonalSource[]]
  cancel: []
}>()

const emptySource = (): PersonalSource => ({ type: 'other', title: '', sentence: '', note: '' })
const word = ref('')
const editor = ref<HTMLFormElement>()
const sources = ref(props.entry?.sources.map((source) => ({ ...source })) ?? [emptySource()])
const meanings = ref(props.entry?.details.meanings.map((meaning) => ({ partOfSpeech: meaning.partOfSpeech ?? '', zh: meaning.zh })) ?? [])
const phonetics = ref({ uk: props.entry?.details.phonetics?.uk ?? '', us: props.entry?.details.phonetics?.us ?? '' })
const audio = ref({ uk: props.entry?.details.audios?.uk ?? '', us: props.entry?.details.audios?.us ?? '' })
const phrases = ref((props.entry?.details.phrases ?? []).map((item) => ({ ...item })))
const examples = ref((props.entry?.details.examples ?? []).map((item) => ({ ...item })))
const usage = [{ label: '常见词组', items: phrases }, { label: '例句', items: examples }]

onMounted(() => editor.value?.querySelector<HTMLInputElement>('input')?.focus())

function submit() {
  const cleanSources = sources.value.map(({ type, title, sentence, note }) => ({
    type, title: title.trim(), sentence: sentence.trim(), note: note.trim(),
  }))
  if (!props.entry) {
    emit('add', word.value.trim(), cleanSources[0] ?? emptySource())
    return
  }
  emit('save', {
    meanings: meanings.value.filter((item) => item.zh.trim()).map((item) => ({
      zh: item.zh.trim(), partOfSpeech: item.partOfSpeech.trim() || undefined,
    })),
    phonetics: { uk: phonetics.value.uk.trim() || undefined, us: phonetics.value.us.trim() || undefined },
    audios: { uk: audio.value.uk.trim() || undefined, us: audio.value.us.trim() || undefined },
    phrases: phrases.value.filter((item) => item.en.trim()).map((item) => ({ en: item.en.trim(), zh: item.zh.trim() })),
    examples: examples.value.filter((item) => item.en.trim()).map((item) => ({ en: item.en.trim(), zh: item.zh.trim() })),
  }, cleanSources)
}
</script>

<template>
  <form ref="editor" class="personal-form" @submit.prevent="submit">
    <label v-if="!entry">英文单词
      <input v-model="word" required maxlength="120" spellcheck="false" autocomplete="off" autocapitalize="off" />
    </label>
    <fieldset v-for="(source, index) in sources" :key="index" class="personal-fields">
      <legend>来源{{ sources.length > 1 ? ' ' + (index + 1) : '' }}</legend>
      <label>来源类型
        <select v-model="source.type">
          <option v-for="(label, value) in sourceLabels" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <label>来源名称或文章标题 <input v-model="source.title" /></label>
      <label>阅读原句 <textarea v-model="source.sentence" rows="2" /></label>
      <label>笔记 <textarea v-model="source.note" rows="2" /></label>
      <button v-if="entry && sources.length > 1" class="button secondary" type="button" @click="sources.splice(index, 1)">移除此来源</button>
    </fieldset>
    <template v-if="entry">
      <button class="button secondary" type="button" @click="sources.push(emptySource())">添加来源</button>
      <fieldset class="personal-fields">
        <legend>个人补充资料</legend>
        <p v-if="entry.reference.textbookId !== PERSONAL_SCOPE" class="muted">补充释义会与教材释义一同显示。</p>
        <div v-for="(meaning, index) in meanings" :key="index" class="personal-fields">
          <label>中文释义 {{ index + 1 }} <input v-model="meaning.zh" /></label>
          <label>词性 <input v-model="meaning.partOfSpeech" placeholder="例如 n." /></label>
          <button class="button secondary" type="button" @click="meanings.splice(index, 1)">移除这条释义</button>
        </div>
        <button class="button secondary" type="button" @click="meanings.push({ partOfSpeech: '', zh: '' })">添加释义</button>
        <label>英式音标 <input v-model="phonetics.uk" /></label>
        <label>美式音标 <input v-model="phonetics.us" /></label>
        <label>英式音频地址 <input v-model="audio.uk" /></label>
        <label>美式音频地址 <input v-model="audio.us" /></label>
      </fieldset>
      <fieldset v-for="group in usage" :key="group.label" class="personal-fields">
        <legend>{{ group.label }}</legend>
        <div v-for="(item, index) in group.items.value" :key="index" class="personal-fields">
          <label>英文 <input v-model="item.en" /></label>
          <label>中文 <input v-model="item.zh" /></label>
          <button class="button secondary" type="button" @click="group.items.value.splice(index, 1)">移除</button>
        </div>
        <button class="button secondary" type="button" @click="group.items.value.push({ en: '', zh: '' })">添加{{ group.label }}</button>
      </fieldset>
    </template>
    <div class="actions">
      <button class="button primary" type="submit" :disabled="busy" :aria-busy="saving || undefined">
        {{ saving ? '正在保存…' : entry ? '保存修改' : '添加到生词本' }}
      </button>
      <button class="button secondary" type="button" :disabled="busy" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>
