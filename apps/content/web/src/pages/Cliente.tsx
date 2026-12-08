import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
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

// Cada passo é uma página do menu lateral (grupo Configurações), na ordem em que costumam ser feitos.
export const PASSOS = [
  { n: 1, slug: 'dados', nome: 'Dados e aprovação', dica: 'Site do cliente e como as peças são liberadas' },
  { n: 2, slug: 'integracoes', nome: 'Redes e integrações', dica: 'Conecte redes, site e vídeo. O que estiver conectado aparece para publicar na produção' },
  { n: 3, slug: 'linha-editorial', nome: 'Linha editorial', dica: 'Tom de voz, público, pilares e CTA de sempre' },
  { n: 4, slug: 'identidade', nome: 'Identidade da marca', dica: 'Padrão de carrossel, documentos, logo, fotos e referências da marca' },
  { n: 5, slug: 'avancado', nome: 'Configuração avançada', dica: 'Ajustes internos da produção. Visível só para o root da Viti', soRoot: true },
  { n: 6, slug: 'usuarios', nome: 'Usuários', dica: 'Quem do cliente acessa a plataforma' },
]
export const passosVisiveis = (papel: string) => PASSOS.filter((p) => !p.soRoot || papel === 'root')

// Uma página de configuração do cliente. O dono do cliente vê estas mesmas páginas para a própria empresa.
// O passo avançado (modelos, apresentador e voz) só existe para o root da Viti; o servidor também recusa os outros perfis.
export default function Cliente({ idFixo, eu }: { idFixo?: string; eu: { id: string; papel: string } }) {
  const params = useParams()
  const navegar = useNavigate()
  const id = idFixo ?? params.id!
  const [e, setE] = useState<Empresa | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api<Empresa>(`/api/empresas/${id}`).then(setE) }, [id])
  useEffect(() => { setMsg('') }, [params.passo])
  const passos = passosVisiveis(eu.papel)
  const atual = passos.find((p) => p.slug === params.passo)
  if (!atual) return <Navigate to={`/configuracoes/${passos[0].slug}`} replace />
  if (!e) return null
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
    const p = PASSOS.find((x) => x.n === n)
    if (p && p.n !== atual.n) { navegar(`/configuracoes/${p.slug}`); window.scrollTo({ top: 0 }) }
  }
  const continuar = (n: number) => { const p = proximo(n); return p !== undefined && <button type="button" className="btn" onClick={() => ir(p)}>Continuar: {PASSOS.find((x) => x.n === p)!.nome}</button> }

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
    2: <><Redes empresaId={id} eRoot={eu.papel === 'root'} /><div className="acoes">{continuar(2)}</div></>,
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
      <div className="topo"><div><div className="eyebrow">Configurações · {e.nome}</div><h1>{atual.nome}</h1><p className="sub">{atual.dica}</p></div></div>
      <section className="cartao passo-pagina">{corpo[atual.n]}</section>
    </>
  )
}
