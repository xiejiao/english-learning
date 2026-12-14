import type { TextbookDirectory, TextbookFile, UnitFile } from '../../types/textbook'

const textbooksPath = `${import.meta.env.BASE_URL}data/textbooks/`

async function readJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (!response.ok) throw new Error(`教材文件读取失败（${response.status}）`)
  return response.json()
}

export async function loadTextbookDirectory(signal?: AbortSignal) {
  const index = await readJson<TextbookDirectory>(textbooksPath + 'index.json', signal)
  if (index.schemaVersion !== 1 || !Array.isArray(index.textbooks)
    || !index.textbooks.every((book) => book?.id && book.title && book.grade)
    || new Set(index.textbooks.map((book) => book.id)).size !== index.textbooks.length
    || !index.textbooks.some((book) => book.id === index.defaultTextbookId)) {
    throw new Error('教材目录格式不受支持')
  }
  return index
}

export async function loadTextbook(directory: string, expectedTextbookId?: string, signal?: AbortSignal) {
  const basePath = `${textbooksPath}${encodeURIComponent(directory)}/`
  const catalog = await readJson<TextbookFile>(basePath + 'textbook.json', signal)
  if (catalog.schemaVersion !== 1 || !catalog.textbook?.id || !Array.isArray(catalog.units)
    || (expectedTextbookId && catalog.textbook.id !== expectedTextbookId)) {
    throw new Error('教材格式不受支持')
  }

  const index = [...catalog.units].sort((a, b) => a.sortOrder - b.sortOrder)
  const units = await Promise.all(index.map(async (entry) => {
    const unit = await readJson<UnitFile>(basePath + entry.wordFile, signal)
    if (unit.schemaVersion !== 1 || unit.unitId !== entry.id || !Array.isArray(unit.words)) {
      throw new Error('单元格式不受支持')
    }
    return { ...entry, words: [...unit.words].sort((a, b) => (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0)) }
  }))

  return { textbook: catalog.textbook, units }
}
