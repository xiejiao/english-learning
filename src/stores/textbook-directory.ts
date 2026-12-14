import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { loadTextbook, loadTextbookDirectory } from '../services/textbook/catalog'
import { applyTextbookOverride } from '../services/textbook/maintenance'
import { readTextbookOverride } from '../storage/repositories/textbook-overrides'
import type { TextbookDirectory } from '../types/textbook'

export const useTextbookDirectoryStore = defineStore('textbook-directory', () => {
  const directory = shallowRef<TextbookDirectory>()
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const vocabularyRevision = ref(0)
  let request: Promise<TextbookDirectory> | undefined
  const books = new Map<string, ReturnType<typeof loadTextbook>>()

  function load() {
    if (request) return request
    status.value = 'loading'
    request = loadTextbookDirectory().then((index) => {
      directory.value = index
      status.value = 'ready'
      return index
    }).catch((error: unknown) => {
      request = undefined
      status.value = 'error'
      throw error
    })
    return request
  }

  function loadBaseBook(id: string) {
    const existing = books.get(id)
    if (existing) return existing
    const pending = loadTextbook(id, id).catch((error: unknown) => {
      books.delete(id)
      throw error
    })
    books.set(id, pending)
    return pending
  }

  async function loadBookWithOverride(id: string) {
    const [base, override] = await Promise.all([loadBaseBook(id), readTextbookOverride(id)])
    return { book: applyTextbookOverride(base, override), override }
  }

  async function loadBook(id: string) {
    return (await loadBookWithOverride(id)).book
  }

  async function loadBooks() {
    const index = await load()
    return Promise.all(index.textbooks.map(({ id }) => loadBook(id)))
  }

  function invalidateVocabulary() { vocabularyRevision.value++ }

  return { directory, status, vocabularyRevision, load, loadBook, loadBooks, loadBookWithOverride, invalidateVocabulary }
})
