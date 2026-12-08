import { useEffect, useState } from 'react'
import { api } from '../api'
import { confirmar } from '../components/Confirmar'

type Plano = { slug: string; nome: string; precoCentavos: number; producoesMes: number; usuarios: number; ativo: boolean }
type Conta = {
  id: string; nome: string; site: string | null; ativa: boolean; plano: string; aprovacao: string
  producoesMes: number; limiteMes: number; producoesTotal: number; ultimaProducao: string | null; usuarios: number
}
type Dados = { contas: Conta[]; planos: Plano[]; resumo: { contasAtivas: number; producoesMes: number; receitaMensalCentavos: number; perto: number } }

export const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

// Área administrativa da equipe Viti: contas, plano de cada uma e uso do mês. Configurar uma conta = entrar nela.
export default function Contas({ podeGerir, aoEntrar }: { podeGerir: boolean; aoEntrar: (c: { id: string; nome: string }) => void }) {
  const [d, setD] = useState<Dados | null>(null)
  const [busca, setBusca] = useState('')
  const [nome, setNome] = useState('')
  const [site, setSite] = useState('')
  const [plano, setPlano] = useState('essencial')
  const [erro, setErro] = useState('')
  const carregar = () => api<Dados>('/api/admin/contas').then(setD)
  useEffect(() => { carregar() }, [])
  if (!d) return null

  const mudar = async (id: string, corpo: object) => {
    setErro('')
    try { await api(`/api/empresas/${id}`, { metodo: 'PATCH', corpo }); carregar() } catch (x: any) { setErro(x.message) }
  }
  const criar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro('')
    try {
      const nova = await api<{ id: string }>('/api/empresas', { corpo: { nome, site: site || undefined } })
      if (plano) await api(`/api/empresas/${nova.id}`, { metodo: 'PATCH', corpo: { plano } })
      setNome(''); setSite(''); carregar()
    } catch (x: any) { setErro(x.message) }
  }
  const lista = d.contas.filter((c) => c.nome.toLowerCase().includes(busca.toLowerCase()))
  const nomePlano = (s: string) => d.planos.find((p) => p.slug === s)?.nome ?? s

  return (
    <>
      <div className="topo"><div><div className="eyebrow">Administração</div><h1>Contas</h1>
        <p className="sub">Plano, situação e uso de cada conta. Para configurar ou produzir, entre na conta.</p></div></div>

      <div className="kpis">
        <div className="kpi"><span>Contas ativas</span><strong>{d.resumo.contasAtivas}</strong></div>
        <div className="kpi"><span>Produções no mês</span><strong>{d.resumo.producoesMes}</strong></div>
        <div className="kpi"><span>Receita mensal dos planos</span><strong>{reais(d.resumo.receitaMensalCentavos)}</strong></div>
        <div className="kpi"><span>Perto do limite</span><strong>{d.resumo.perto}</strong></div>
      </div>

      <input type="text" placeholder="Buscar conta" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ maxWidth: 320, marginBottom: 12 }} />
      {erro && <div className="erro-msg" style={{ marginBottom: 12 }}>{erro}</div>}
      <div className="tabela-rolagem" style={{ marginBottom: 32 }}><table className="tabela">
        <thead><tr><th>Conta</th><th>Plano</th><th className="some">Uso no mês</th><th className="some">Usuários</th><th className="some">Última produção</th><th>Situação</th><th></th></tr></thead>
        <tbody>
          {lista.map((c) => {
            const pct = c.limiteMes ? c.producoesMes / c.limiteMes : 0
            return (
              <tr key={c.id} style={{ opacity: c.ativa ? 1 : 0.55 }}>
                <td><strong>{c.nome}</strong>{c.site && <div className="rotulo" style={{ textTransform: 'none', letterSpacing: 0 }}>{c.site.replace(/^https?:\/\//, '')}</div>}</td>
                <td>{podeGerir
                  ? <select className="selecao" value={c.plano} onChange={(e) => mudar(c.id, { plano: e.target.value })}>
                      {d.planos.filter((p) => p.ativo || p.slug === c.plano).map((p) => <option key={p.slug} value={p.slug}>{p.nome}</option>)}
                    </select>
                  : nomePlano(c.plano)}</td>
                <td className="some">
                  <div className="uso"><span>{c.producoesMes}{c.limiteMes ? ` de ${c.limiteMes}` : ' (sem limite)'}</span>
                    {c.limiteMes > 0 && <i><b style={{ width: `${Math.min(100, pct * 100)}%`, background: pct >= 1 ? 'var(--vermelho)' : pct >= 0.8 ? 'var(--aviso)' : 'var(--ok)' }} /></i>}</div>
                </td>
                <td className="some">{c.usuarios}</td>
                <td className="some" style={{ color: 'var(--texto-2)' }}>{c.ultimaProducao ? new Date(c.ultimaProducao).toLocaleDateString('pt-BR') : 'nenhuma'}</td>
                <td>{podeGerir
                  ? <button className={`chip ${c.ativa ? 'aprovada' : 'erro'}`} style={{ cursor: 'pointer', background: 'none' }} title={c.ativa ? 'Clique para suspender' : 'Clique para reativar'}
                      onClick={async () => (c.ativa ? await confirmar({ eyebrow: 'Contas', titulo: `Suspender ${c.nome}?`, topicos: ['Os usuários desta conta perdem o acesso até reativar.', 'Nada é apagado: produções e configurações ficam guardadas.'], botao: 'Suspender conta', tom: 'perigo' }) : true) && mudar(c.id, { ativa: !c.ativa })}>{c.ativa ? 'Ativa' : 'Suspensa'}</button>
                  : <span className={`chip ${c.ativa ? 'aprovada' : 'erro'}`}>{c.ativa ? 'Ativa' : 'Suspensa'}</span>}</td>
                <td style={{ textAlign: 'right' }}>{c.ativa && <button className="btn pequeno" onClick={() => aoEntrar({ id: c.id, nome: c.nome })}>Entrar na conta</button>}</td>
              </tr>
            )
          })}
        </tbody>
      </table></div>

      {podeGerir && (
        <form className="cartao" onSubmit={criar} style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
          <h2>Nova conta</h2>
          <input type="text" placeholder="Nome da conta (cliente ou marca)" value={nome} onChange={(e) => setNome(e.target.value)} required />
          <input type="text" placeholder="Site (https://...)" value={site} onChange={(e) => setSite(e.target.value)} />
          <label className="campo">Plano
            <select className="selecao" value={plano} onChange={(e) => setPlano(e.target.value)}>
              {d.planos.filter((p) => p.ativo).map((p) => <option key={p.slug} value={p.slug}>{p.nome} · {reais(p.precoCentavos)}/mês</option>)}
            </select>
          </label>
          <div><button className="btn primario">Criar conta</button></div>
          <p className="sub" style={{ fontSize: 13 }}>Depois de criar, entre na conta para configurar a linha editorial, a identidade e os usuários.</p>
        </form>
      )}
    </>
  )
}
