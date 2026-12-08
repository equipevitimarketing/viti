import { useState } from 'react'
import type { Empresa } from '../pages/Clientes'

export type ModoReels = 'automatico' | 'clone' | 'narrado' | 'gravado'
export const MODOS_REELS: { id: Exclude<ModoReels, 'automatico'>; nome: string; dica: string }[] = [
  { id: 'clone', nome: 'Opinião com o dono em cena', dica: 'O fato ocupa o fundo e o dono comenta no canto, com legenda. Preferido quando o conteúdo é opinião sobre uma matéria ou decisão.' },
  { id: 'narrado', nome: 'Narrado com motion', dica: 'A voz do dono narra; o print da notícia fica fixado e as animações ilustram a fala.' },
  { id: 'gravado', nome: 'Gravado pelo cliente', dica: 'O cliente grava e envia o vídeo; a edição segue o padrão motion fino.' },
]

// Passo 4: formato do Reels. As cores e os elementos vêm sempre da identidade da marca.
export default function PadraoReels({ e, aoSalvar }: { e: Empresa; aoSalvar: (linha: Record<string, unknown>) => Promise<void> }) {
  const inicial = ((e.linhaEditorial as any)?.reels?.modo ?? 'automatico') as ModoReels
  const [modo, setModo] = useState<ModoReels>(inicial)
  const [salvo, setSalvo] = useState(true)
  const [msg, setMsg] = useState('')
  const salvar = async () => {
    setMsg('')
    try { await aoSalvar({ ...(e.linhaEditorial ?? {}), reels: { modo } }); setSalvo(true); setMsg('Salvo. Vale para as próximas produções.') }
    catch (x: any) { setMsg(x.message) }
  }
  const op = (id: ModoReels, nome: string, dica: string, extra = '') => (
    <button type="button" key={id} className={`modelo-op${extra}${modo === id ? ' on' : ''}`} onClick={() => { setModo(id); setSalvo(false) }}>
      <strong>{nome}</strong><span>{dica}</span>
    </button>
  )
  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><div className="titulo"><h2>Formato do Reels</h2></div></div>
      <p className="sub" style={{ fontSize: 14, margin: 0 }}>O formato é como o vídeo é feito. As cores, a logo e os elementos vêm sempre da identidade da marca, logo abaixo. No automático, a plataforma escolhe a cada produção. Dá para fixar um aqui ou escolher outro em cada nova produção.</p>
      {op('automatico', 'Automático (recomendado)', 'Opinião sobre um fato (com link ou manchete) sai com o dono em cena. Nos outros conteúdos, reveza com o narrado. O gravado entra quando você escolher, porque depende de o cliente gravar.', ' auto')}
      <div className="modelos-carrossel">{MODOS_REELS.map((m) => op(m.id, m.nome, m.dica))}</div>
      <div className="acoes"><button type="button" className="btn primario" disabled={salvo} onClick={salvar}>{salvo ? 'Formato salvo' : 'Salvar formato'}</button>{msg && <span className="rotulo">{msg}</span>}</div>
    </div>
  )
}
