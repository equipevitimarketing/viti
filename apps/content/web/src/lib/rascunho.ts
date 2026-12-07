// Rascunho na aba (sessionStorage): sobrevive quando o Chrome descarta a aba em segundo plano e recarrega ao voltar.
// Nunca guarde chaves ou senhas aqui.
export function lerRascunho<T>(chave: string): T | null {
  try { const v = sessionStorage.getItem(`viti-rascunho:${chave}`); return v ? (JSON.parse(v) as T) : null } catch { return null }
}
export function gravarRascunho(chave: string, valor: unknown) {
  try { valor === null ? sessionStorage.removeItem(`viti-rascunho:${chave}`) : sessionStorage.setItem(`viti-rascunho:${chave}`, JSON.stringify(valor)) } catch { /* sem armazenamento */ }
}
