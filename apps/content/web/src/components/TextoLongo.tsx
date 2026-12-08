import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// Texto longo recolhido em poucas linhas, com "Ver mais" só quando de fato passa do limite.
export function TextoLongo({ texto, linhas = 5, className = '' }: { texto: string; linhas?: number; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [aberto, setAberto] = useState(false)
  const [passa, setPassa] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => { if (!aberto) setPassa(el.scrollHeight - el.clientHeight > 2) }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [texto, linhas, aberto])

  if (!texto) return null
  return (
    <div className={`texto-longo${aberto ? ' aberto' : ''} ${className}`}>
      <p ref={ref} style={{ ['--linhas' as any]: linhas }}>{texto}</p>
      {(passa || aberto) && (
        <button type="button" className="ver-mais" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? 'Ver menos' : 'Ver mais'}
        </button>
      )}
    </div>
  )
}

// Lista longa: mostra os primeiros itens e o resto num clique.
export function ListaLonga<T>({ itens, mostrar = 4, item, className = '' }: { itens: T[]; mostrar?: number; item: (x: T, i: number) => ReactNode; className?: string }) {
  const [aberto, setAberto] = useState(false)
  const vis = aberto ? itens : itens.slice(0, mostrar)
  return (
    <>
      <ul className={className}>{vis.map(item)}</ul>
      {itens.length > mostrar && (
        <button type="button" className="ver-mais" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? 'Ver menos' : `Ver todos (${itens.length})`}
        </button>
      )}
    </>
  )
}
