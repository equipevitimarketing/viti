import { useEffect, useRef, useState, type ReactNode } from 'react'

// Popup de confirmação da plataforma, no lugar das caixas do navegador.
// Uso: if (!(await confirmar({ titulo: 'Publicar o artigo?', topicos: [...], botao: 'Publicar agora' }))) return
export type Pedido = {
  titulo: string
  eyebrow?: string
  texto?: ReactNode
  // Endereço, nome da conta ou outro dado que a pessoa precisa conferir antes de confirmar.
  destaque?: { rotulo: string; valor: string }
  topicos?: ReactNode[]
  // Trecho longo (legenda etc.) mostrado em caixa rolável.
  previa?: { rotulo: string; texto: string }
  botao?: string
  cancelar?: string
  // perigo: ação destrutiva (apagar, desconectar, suspender, descartar)
  tom?: 'normal' | 'perigo'
}
type Aberto = Pedido & { resolver: (ok: boolean) => void }

let abrir: ((p: Aberto) => void) | null = null

export function confirmar(p: Pedido): Promise<boolean> {
  return new Promise((resolver) => {
    if (!abrir) return resolver(window.confirm(p.titulo))
    abrir({ ...p, resolver })
  })
}

export function RaizConfirmacao() {
  const [p, setP] = useState<Aberto | null>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const cancelar = useRef<HTMLButtonElement>(null)
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => { abrir = setP; return () => { abrir = null } }, [])

  const fechar = (ok: boolean) => { if (!p) return; p.resolver(ok); setP(null) }

  useEffect(() => {
    if (!p) return
    const antes = document.activeElement as HTMLElement | null
    // Ação destrutiva começa no "Cancelar"; as outras no botão principal.
    ;(p.tom === 'perigo' ? cancelar : botao).current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); fechar(false) }
      if (e.key === 'Tab' && caixa.current) {
        const foco = Array.from(caixa.current.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])'))
        const i = foco.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && i <= 0) { e.preventDefault(); foco[foco.length - 1]?.focus() }
        else if (!e.shiftKey && i === foco.length - 1) { e.preventDefault(); foco[0]?.focus() }
      }
    }
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('keydown', tecla); antes?.focus?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p])

  if (!p) return null
  const perigo = p.tom === 'perigo'
  return (
    <div className="confirma-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(false) }}>
      <div ref={caixa} className={`confirma${perigo ? ' perigo' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby="confirma-titulo" aria-describedby="confirma-corpo">
        <div className="confirma-faixa" aria-hidden="true" />
        <div className="confirma-cab">
          {p.eyebrow && <div className="eyebrow">{p.eyebrow}</div>}
          <h2 id="confirma-titulo">{p.titulo}</h2>
        </div>
        <div id="confirma-corpo" className="confirma-corpo">
          {p.texto && <p className="confirma-texto">{p.texto}</p>}
          {p.destaque && (
            <div className="confirma-destaque"><small>{p.destaque.rotulo}</small><span>{p.destaque.valor}</span></div>
          )}
          {p.topicos && p.topicos.length > 0 && (
            <ul className="confirma-topicos">{p.topicos.map((t, i) => <li key={i}>{t}</li>)}</ul>
          )}
          {p.previa && (
            <div className="confirma-previa"><small>{p.previa.rotulo}</small><p>{p.previa.texto}</p></div>
          )}
        </div>
        <div className="confirma-acoes">
          <button ref={cancelar} type="button" className="btn" onClick={() => fechar(false)}>{p.cancelar ?? 'Cancelar'}</button>
          <button ref={botao} type="button" className={`btn primario${perigo ? ' perigo' : ''}`} onClick={() => fechar(true)}>{p.botao ?? 'Confirmar'}</button>
        </div>
      </div>
    </div>
  )
}
