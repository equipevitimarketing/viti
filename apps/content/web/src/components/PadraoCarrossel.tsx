import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import type { Empresa } from '../pages/Clientes'
import { Slide, type DadosSlide, type ModeloCarrossel } from './Slide'

type Cfg = { modelo: ModeloCarrossel | 'automatico'; nome: string; arroba: string; verificado: boolean; fotoPerfil: string; pessoasPublicas: boolean }
type Foto = { id: string; papel: string; nome: string; arquivo: string | null }

export const FORMATOS: { id: ModeloCarrossel; nome: string; dica: string }[] = [
  { id: 'tweet', nome: 'Estilo tweet', dica: 'Capa com o dono ou a pessoa que combina com o assunto. Miolo com cabeçalho do perfil, título com destaque, prova e cartão de imagem.' },
  { id: 'escuro', nome: 'Escuro com foto', dica: 'Capa com pessoa e título em caixa alta. Miolo com item numerado, prova e foto emoldurada.' },
  { id: 'editorial', nome: 'Editorial', dica: 'Linhas finas, blocos de destaque e números grandes, com as cores da sua marca.' },
]
const EXEMPLO: DadosSlide[] = [
  { layout: 'capa', eyebrow: 'Agora', titulo: 'O tráfego pago sozinho não se sustenta', realce: 'não se sustenta', texto: 'o que fazer antes do leilão encarecer', itens: [], numero: '', foto: 'nenhuma', prova: '' },
  { layout: 'afirmacao', eyebrow: '01 · O leilão', titulo: 'Cada clique fica mais caro todo ano', realce: 'mais caro', texto: 'A plataforma usa toda a verba que você deixa. Sem outro canal, o custo só sobe.', itens: [], numero: '', foto: 'nenhuma', prova: 'Fonte: base de clientes do Projeto Smart Jurídico', destaque: '', fundo: 'claro' },
  { layout: 'afirmacao', eyebrow: '02 · A virada', titulo: 'Quem tem dois canais paga menos', realce: 'dois canais', texto: 'Orgânico e indicação baixam o custo médio do cliente.', itens: [], numero: '', foto: 'nenhuma', prova: '', destaque: '', fundo: 'escuro' },
]

// Passo 4: o padrão de carrossel aprovado do cliente. Vale para toda nova produção.
export default function PadraoCarrossel({ e, aoSalvar }: { e: Empresa; aoSalvar: (linha: Record<string, unknown>) => Promise<void> }) {
  // Prévia com as cores da identidade do cliente.
  const [marca, setMarca] = useState<{ cor: string | null; logo: string | null; claro?: string | null; escuro?: string | null }>({ cor: null, logo: null })
  useEffect(() => { api(`/api/marca/${e.id}/visual`).then(setMarca).catch(() => {}) }, [e.id])
  const inicial = (e.linhaEditorial as any)?.carrossel as Partial<Cfg> | undefined
  const [c, setC] = useState<Cfg>({ modelo: inicial?.modelo ?? 'automatico', nome: inicial?.nome ?? e.nome, arroba: inicial?.arroba ?? '', verificado: inicial?.verificado ?? false, fotoPerfil: inicial?.fotoPerfil ?? '', pessoasPublicas: inicial?.pessoasPublicas ?? true })
  const [fotos, setFotos] = useState<Foto[]>([])
  const [msg, setMsg] = useState('')
  const [salvo, setSalvo] = useState(true)
  useEffect(() => { api<{ materiais: Foto[] }>(`/api/marca/${e.id}`).then((d) => setFotos(d.materiais.filter((m) => (m.papel === 'foto' || m.papel === 'logo') && m.arquivo))) }, [e.id])
  const mudar = (x: Partial<Cfg>) => { setC((v) => ({ ...v, ...x })); setSalvo(false) }
  const salvar = async () => {
    setMsg('')
    try { await aoSalvar({ ...(e.linhaEditorial ?? {}), carrossel: { ...c, arroba: c.arroba.replace(/^@/, '') } }); setSalvo(true); setMsg('Salvo. Vale para as próximas produções.') }
    catch (x: any) { setMsg(x.message) }
  }
  const fotoPerfil = fotos.find((f) => f.id === c.fotoPerfil)?.arquivo ?? null
  const temFotoPessoa = fotos.some((f) => f.papel === 'foto')

  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><div className="titulo"><h2>Formato do carrossel</h2></div></div>
      <p className="sub" style={{ fontSize: 14, margin: 0 }}>O formato é como o carrossel é montado: a ordem da história, onde fica a foto e a chamada final. As cores, a fonte e os elementos vêm da identidade da marca, logo abaixo. No automático, a plataforma alterna os formatos a cada produção. Dá para fixar um aqui ou escolher outro em cada nova produção.</p>
      <button type="button" className={`modelo-op auto${c.modelo === 'automatico' ? ' on' : ''}`} onClick={() => mudar({ modelo: 'automatico' })}>
        <strong>Automático (recomendado)</strong><span>Alterna estilo tweet, escuro com foto e editorial, um a cada carrossel, sempre com a identidade do cliente.</span>
      </button>
      <div className="modelos-carrossel">
        {FORMATOS.map((m) => (
          <button type="button" key={m.id} className={`modelo-op${c.modelo === m.id ? ' on' : ''}`} onClick={() => mudar({ modelo: m.id })}>
            <Previa>{(largura) => EXEMPLO.map((s, i) => <Slide key={i} s={s} i={i} total={8} largura={largura} modelo={m.id} marca={{ ...marca, perfil: { nome: c.nome || e.nome, arroba: c.arroba.replace(/^@/, ''), verificado: c.verificado, foto: fotoPerfil } }} />)}</Previa>
            <strong>{m.nome}</strong><span>{m.dica}</span>
          </button>
        ))}
      </div>
      {(c.modelo === 'tweet' || c.modelo === 'automatico') && (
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
      {(c.modelo === 'tweet' || c.modelo === 'escuro' || c.modelo === 'automatico') && (
        <div className="capa-auto">
          <strong>Pessoa da capa: automática</strong>
          <span>A cada produção, a VitiCONTENT escolhe quem aparece na capa pelo assunto: {temFotoPessoa ? 'as fotos do dono e da equipe quando o conteúdo é a voz da marca' : 'as fotos do dono e da equipe, quando você enviar em "Fotos para os slides"'}, uma pessoa pública quando o post é sobre ela, ou uma foto de banco de imagens com licença para uso comercial que combine com o tema.</span>
          <label className="check"><input type="checkbox" checked={c.pessoasPublicas} onChange={(x) => mudar({ pessoasPublicas: x.target.checked })} /> Usar pessoas públicas quando o conteúdo for sobre elas (notícia, fala pública, livro)</label>
          <small>Pessoa pública só entra com foto de licença livre, com o crédito do autor na capa e sem sugerir que ela indica a sua marca.</small>
        </div>
      )}
      <div className="acoes"><button type="button" className="btn primario" disabled={salvo} onClick={salvar}>{salvo ? 'Formato salvo' : 'Salvar formato'}</button>{msg && <span className="rotulo">{msg}</span>}</div>
    </div>
  )
}

// Três miniaturas que cabem na largura do cartão, em qualquer tela.
function Previa({ children }: { children: (largura: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(70)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => setLargura(Math.max(40, Math.floor((el.clientWidth - 12) / 3)))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div className="modelo-prev" ref={ref}>{children(largura)}</div>
}
