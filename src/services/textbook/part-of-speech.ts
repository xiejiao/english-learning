export function withPartOfSpeech(text: string, partOfSpeech?: string) {
  const label = partOfSpeech?.trim()
  return text && label ? `${text}（${label}）` : text
}
