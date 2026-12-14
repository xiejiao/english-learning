export function normalizeSpelling(value: string) {
  return value.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ')
}
