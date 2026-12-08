import { lazy, Suspense, useEffect, useState } from 'react'
import { gravarRascunho, lerRascunho } from '../lib/rascunho'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import type { Empresa } from './Clientes'
import Usuarios from './Usuarios'
import { CampoTexto } from '../components/Microfone'
import Marca from '../components/Marca'
import PadraoReels from '../components/PadraoReels'
import Redes from '../components/Redes'
import PadraoCarrossel from '../components/PadraoCarrossel'

// Telas só do root: carregadas à parte, para não irem no pacote que o cliente baixa.
const ConfigIA = lazy(() => import('../components/ConfigIA'))
const ConfigClone = lazy(() => import('../components/Clone'))

const PASSOS = [
  { n: 1, nome: 'Dados e aprovação', dica: 'Site do cliente e como as peças são liberadas' },
  { n: 2, nome: 'Redes', dica: 'Marque os canais e conecte cada um sem sair daqui' },
  { n: 3, nome: 'Linha editorial', dica: 'Tom de voz, público, pilares e CTA de sempre' },
  { n: 4, nome: 'Identidade da marca', dica: 'Padrão de carrossel, documentos, logo, fotos e referências da marca' },
  { n: 5, nome: 'Configuração avançada', dica: 'Ajustes internos da produção. Visível só para o root da Viti', soRoot: true },
  { n: 6, nome: 'Usuários', dica: 'Quem do cliente acessa a plataforma' },
]

// Configuração do cliente em passos numerados. O dono do cliente vê esta mesma tela para a própria empresa.
// O passo de IA (modelos, apresentador e voz) só existe para o root da Viti; o servidor também recusa os outros perfis.
export default function Cliente({ idFixo, eu }: { idFixo?: string; eu: { id: string; papel: string } }) {
  const params = useParams()
  const id = idFixo ?? params.id!
  const [e, setE] = useState<Empresa | null>(null)
  const [msg, setMsg] = useState('')
  const [aberto, setAbertoBruto] = useState(1)
  const setAberto = (n: number) => { setAbertoBruto(n); gravarRascunho(`passo:${id}`, n) }
  useEffect(() => { const n = lerRascunho<number>(`passo:${id}`); if (n !== null) setAbertoBruto(n) }, [id])
  useEffect(() => { api<Empresa>(`/api/empresas/${id}`).then(setE) }, [id])
  if (!e) return null
  const passos = PASSOS.filter((p) => !p.soRoot || eu.papel === 'root')
  const numero = (n: number) => passos.findIndex((p) => p.n === n) + 1
  const proximo = (n: number) => passos[passos.findIndex((p) => p.n === n) + 1]?.n

  const l = e.linhaEditorial ?? {}
  const setL = (campo: string, valor: unknown) => setE((x) => x && { ...x, linhaEditorial: { ...(x.linhaEditorial ?? {}), [campo]: valor } })

  const salvar = async (proximo: number) => {
    setMsg('')
    try {
      await api(`/api/empresas/${id}`, { metodo: 'PATCH', corpo: { site: e.site ?? undefined, aprovacao: e.aprovacao, linhaEditorial: e.linhaEditorial ?? {} } })
      setMsg('Salvo.'); ir(proximo)
    } catch (x: any) { setMsg(x.message) }
  }
  const ir = (n: number) => {
    setAberto(n)
    requestAnimationFrame(() => document.getElementById(`passo-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const continuar = (n: number) => { const p = proximo(n); return p !== undefined && <button type="button" className="btn" onClick={() => ir(p)}>Continuar para o passo {numero(p)}</button> }

  const salvarLinha = async (linha: Record<string, unknown>) => { await api(`/api/empresas/${id}`, { metodo: 'PATCH', corpo: { linhaEditorial: linha } }); setE((x: any) => ({ ...x, linhaEditorial: linha })) }
  const corpo: Record<number, React.ReactNode> = {
    1: <>
      <label className="campo">Site<input type="text" value={e.site ?? ''} onChange={(x) => setE({ ...e, site: x.target.value })} placeholder="https://" /></label>
      <div>
        <div className="rotulo" style={{ marginBottom: 8 }}>Aprovação</div>
        <div className="acoes">
          <label className="check"><input type="radio" checked={e.aprovacao === 'revisar'} onChange={() => setE({ ...e, aprovacao: 'revisar' })} /> Revisar cada peça antes de publicar</label>
          <label className="check"><input type="radio" checked={e.aprovacao === 'direto'} onChange={() => setE({ ...e, aprovacao: 'direto' })} /> Publicar direto, sem revisão</label>
        </div>
      </div>
      <div className="acoes"><button type="button" className="btn primario" onClick={() => salvar(proximo(1) ?? 1)}>Salvar e continuar</button>{msg && <span className="rotulo">{msg}</span>}</div>
    </>,
    2: <><Redes empresaId={id} />{eu.papel === 'root' && <Suspense fallback={null}><ConfigClone empresaId={id} /></Suspense>}<div className="acoes">{continuar(2)}</div></>,
    3: <>
      <label className="campo">Tom de voz<CampoTexto rows={2} valor={l.tom ?? ''} aoMudar={(v) => setL('tom', v)} placeholder="Ex.: técnico e direto, sem juridiquês, primeira pessoa do plural" /></label>
      <label className="campo">Público de sempre<CampoTexto rows={2} valor={l.publico ?? ''} aoMudar={(v) => setL('publico', v)} /></label>
      <label className="campo">Pilares editoriais (um por linha)<textarea rows={3} value={(l.pilares ?? []).join('\n')} onChange={(x) => setL('pilares', x.target.value.split('\n').filter(Boolean))} /></label>
      <label className="campo">CTA padrão<input type="text" value={l.ctaPadrao ?? ''} onChange={(x) => setL('ctaPadrao', x.target.value)} /></label>
      <label className="campo">Evitar<CampoTexto rows={2} valor={l.evitar ?? ''} aoMudar={(v) => setL('evitar', v)} placeholder="Palavras, promessas ou temas que a marca não usa" /></label>
      <label className="campo">Hashtags da marca (sem #, separadas por espaço)<input type="text" value={(l.hashtags ?? []).join(' ')} onChange={(x) => setL('hashtags', x.target.value.split(/\s+/).filter(Boolean))} /></label>
      <div className="acoes"><button type="button" className="btn primario" onClick={() => salvar(proximo(3) ?? 3)}>Salvar e continuar</button>{msg && <span className="rotulo">{msg}</span>}</div>
    </>,
    4: <><PadraoCarrossel e={e} aoSalvar={salvarLinha} /><PadraoReels e={e} aoSalvar={salvarLinha} /><Marca empresaId={id} /><div className="acoes">{continuar(4)}</div></>,
    5: eu.papel === 'root' && <Suspense fallback={null}><ConfigIA empresaId={id} /><div className="acoes">{continuar(5)}</div></Suspense>,
    6: <Usuarios meuPapel={eu.papel as any} meuId={eu.id} empresaId={id} embutido />,
  }

  return (
    <>
      <div className="topo"><div><div className="eyebrow">{idFixo ? 'Configurações' : 'Cliente'}</div><h1>{e.nome}</h1><p className="sub">Siga os passos na ordem. Tudo é feito aqui dentro, e dá para voltar a qualquer passo depois.</p></div></div>
      <div className="passos-nav">
        {passos.map((p) => <button key={p.n} type="button" className={`passo-nav${aberto === p.n ? ' atual' : ''}`} onClick={() => ir(p.n)}><span className="passo-n">{numero(p.n)}</span>{p.nome}</button>)}
      </div>
      {passos.map((p) => (
        <section key={p.n} id={`passo-${p.n}`} className={`cartao passo${aberto === p.n ? ' aberto' : ''}`}>
          <button type="button" className="passo-cab" onClick={() => setAberto(aberto === p.n ? 0 : p.n)}>
            <span className="passo-n">{numero(p.n)}</span>
            <div style={{ flex: 1 }}><h2>{p.nome}</h2><p className="sub">{p.dica}</p></div>
            <span className="rotulo">{aberto === p.n ? 'Fechar' : 'Abrir'}</span>
          </button>
          {aberto === p.n && <div className="passo-corpo">{corpo[p.n]}</div>}
        </section>
      ))}
    </>
  )
}
