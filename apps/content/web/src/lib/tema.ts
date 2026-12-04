export type Tema = 'escuro' | 'claro' | 'sistema'

const midia = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: light)') : null
let atual: Tema = 'escuro'

function pintar() {
  const claro = atual === 'claro' || (atual === 'sistema' && !!midia?.matches)
  document.documentElement.dataset.theme = claro ? 'light' : 'dark'
}
midia?.addEventListener('change', () => atual === 'sistema' && pintar())

// Aplica e lembra neste navegador (para não piscar no próximo carregamento).
export function aplicarTema(t: Tema) {
  atual = t
  try { localStorage.setItem('viti_tema', t) } catch { /* sem armazenamento local */ }
  pintar()
}

export function temaSalvo(): Tema {
  try { const t = localStorage.getItem('viti_tema'); if (t === 'claro' || t === 'escuro' || t === 'sistema') return t } catch { /* idem */ }
  return 'escuro'
}
