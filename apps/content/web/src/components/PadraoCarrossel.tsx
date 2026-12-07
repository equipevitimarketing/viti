import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Empresa } from '../pages/Clientes'
import { Slide, type DadosSlide, type ModeloCarrossel } from './Slide'

type Cfg = { modelo: ModeloCarrossel; nome: string; arroba: string; verificado: boolean; fotoPerfil: string }
type Foto = { id: string; papel: string; nome: string; arquivo: string | null }

const MODELOS: { id: ModeloCarrossel; nome: string; dica: string }[] = [
  { id: 'tweet', nome: 'Estilo tweet', dica: 'Capa com o rosto do dono. Miolo quase todo branco, com alguns slides escuros de virada, cabeçalho do perfil, destaque em vermelho e prova.' },
  { id: 'escuro', nome: 'Escuro com foto', dica: 'Capa com pessoa e título em caixa alta. Miolo quase todo branco, com alguns escuros, item numerado, prova e foto emoldurada.' },
  { id: 'editorial', nome: 'Editorial Viti', dica: 'O padrão anterior: fundo escuro, linhas finas e mais texto por slide.' },
]
const EXEMPLO: DadosSlide[] = [
  { layout: 'capa', eyebrow: 'Agora', titulo: 'O tráfego pago sozinho não se sustenta', realce: 'não se sustenta', texto: 'o que fazer antes do leilão encarecer', itens: [], numero: '', foto: 'nenhuma', prova: '' },
  { layout: 'afirmacao', eyebrow: '01 · O leilão', titulo: 'Cada clique fica mais caro todo ano', realce: 'mais caro', texto: 'A plataforma usa toda a verba que você deixa. Sem outro canal, o custo só sobe.', itens: [], numero: '', foto: 'nenhuma', prova: 'Fonte: base de clientes do Projeto Smart Jurídico', destaque: '', fundo: 'claro' },
  { layout: 'afirmacao', eyebrow: '02 · A virada', titulo: 'Quem tem dois canais paga menos', realce: 'dois canais', texto: 'Orgânico e indicação baixam o custo médio do cliente.', itens: [], numero: '', foto: 'nenhuma', prova: '', destaque: '', fundo: 'escuro' },
]

// Passo 4: o padrão de carrossel aprovado do cliente. Vale para toda nova produção.
export default function PadraoCarrossel({ e, aoSalvar }: { e: Empresa; aoSalvar: (linha: Record<string, unknown>) => Promise<void> }) {
  const inicial = (e.linhaEditorial as any)?.carrossel as Partial<Cfg> | undefined
  const [c, setC] = useState<Cfg>({ modelo: inicial?.modelo ?? 'tweet', nome: inicial?.nome ?? e.nome, arroba: inicial?.arroba ?? '', verificado: inicial?.verificado ?? false, fotoPerfil: inicial?.fotoPerfil ?? '' })
  const [fotos, setFotos] = useState<Foto[]>([])
  const [msg, setMsg] = useState('')
  const [salvo, setSalvo] = useState(true)
  useEffect(() => { api<{ materiais: Foto[] }>(`/api/marca/${e.id}`).then((d) => setFotos(d.materiais.filter((m) => (m.papel === 'foto' || m.papel === 'logo') && m.arquivo))) }, [e.id])
  const mudar = (x: Partial<Cfg>) => { setC((v) => ({ ...v, ...x })); setSalvo(false) }
  const salvar = async () => {
    setMsg('')
    try { await aoSalvar({ ...(e.linhaEditorial ?? {}), carrossel: { ...c, arroba: c.arroba.replace(/^@/, '') } }); setSalvo(true); setMsg('Padrão salvo. Vale para as próximas produções.') }
    catch (x: any) { setMsg(x.message) }
  }
  const fotoPerfil = fotos.find((f) => f.id === c.fotoPerfil)?.arquivo ?? null
  const temFotoPessoa = fotos.some((f) => f.papel === 'foto')

  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><div className="titulo"><h2>Padrão de carrossel</h2></div></div>
      <p className="sub" style={{ fontSize: 14, margin: 0 }}>Todo carrossel conta uma história, com pouco texto por slide e uma pessoa na capa. A chamada final leva ao artigo, a não ser que a produção peça outra.</p>
      <div className="modelos-carrossel">
        {MODELOS.map((m) => (
          <button type="button" key={m.id} className={`modelo-op${c.modelo === m.id ? ' on' : ''}`} onClick={() => mudar({ modelo: m.id })}>
            <div className="modelo-prev">
              {EXEMPLO.map((s, i) => <Slide key={i} s={s} i={i} total={8} largura={76} modelo={m.id} marca={{ cor: null, logo: null, perfil: { nome: c.nome || e.nome, arroba: c.arroba.replace(/^@/, ''), verificado: c.verificado, foto: fotoPerfil } }} />)}
            </div>
            <strong>{m.nome}</strong><span>{m.dica}</span>
          </button>
        ))}
      </div>
      {c.modelo === 'tweet' && (
        <div className="grade-2">
          <label className="campo">Nome no cabeçalho<input type="text" value={c.nome} onChange={(x) => mudar({ nome: x.target.value })} /></label>
          <label className="campo">@ do perfil<input type="text" value={c.arroba} onChange={(x) => mudar({ arroba: x.target.value })} placeholder="vitimarketing" /></label>
          <label className="campo">Foto do cabeçalho
            <select value={c.fotoPerfil} onChange={(x) => mudar({ fotoPerfil: x.target.value })}>
              <option value="">Logo da marca</option>
              {fotos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </label>
          <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={c.verificado} onChange={(x) => mudar({ verificado: x.target.checked })} /> Mostrar selo de verificado</label>
        </div>
      )}
      {c.modelo !== 'editorial' && !temFotoPessoa && <div className="erro-msg" style={{ fontSize: 13 }}>A capa precisa de uma pessoa. Envie fotos do dono em "Fotos para os slides", logo abaixo, para a IA usar na capa.</div>}
      <div className="acoes"><button type="button" className="btn primario" disabled={salvo} onClick={salvar}>{salvo ? 'Padrão salvo' : 'Salvar padrão'}</button>{msg && <span className="rotulo">{msg}</span>}</div>
    </div>
  )
}
