import { useEffect, useState } from 'react'
import { api } from '../api'
import { reais } from './Contas'

type Recursos = { identidade?: boolean; video?: boolean; publicacao?: boolean; marcaAgencia?: boolean }
type Plano = { slug: string; nome: string; precoCentavos: number; producoesMes: number; usuarios: number; recursos: Recursos | null; ativo: boolean; ordem: number }

const RECURSOS: [keyof Recursos, string][] = [['identidade', 'Identidade da marca'], ['video', 'Reels editado'], ['publicacao', 'Publicação automática'], ['marcaAgencia', 'Marca da agência']]

// Planos de assinatura. Só o root altera; os limites valem na hora para as contas do plano.
export default function Planos({ podeEditar }: { podeEditar: boolean }) {
  const [lista, setLista] = useState<Plano[]>([])
  const [msg, setMsg] = useState('')
  const carregar = () => api<Plano[]>('/api/planos').then(setLista)
  useEffect(() => { carregar() }, [])

  const salvar = async (p: Plano) => {
    setMsg('')
    const { slug, ...dados } = p
    try { await api(`/api/planos/${slug}`, { metodo: 'PATCH', corpo: { ...dados, recursos: dados.recursos ?? {} } }); setMsg(`${p.nome} salvo.`); carregar() }
    catch (x: any) { setMsg(x.message) }
  }
  const novo = async () => {
    try { await api('/api/planos', { corpo: { nome: `Novo plano ${lista.length + 1}`, precoCentavos: 0, producoesMes: 0, usuarios: 0, recursos: {}, ativo: false, ordem: lista.length } }); carregar() }
    catch (x: any) { setMsg(x.message) }
  }
  const alterar = (slug: string, campo: Partial<Plano>) => setLista((l) => l.map((p) => (p.slug === slug ? { ...p, ...campo } : p)))

  return (
    <>
      <div className="topo"><div><div className="eyebrow">Administração</div><h1>Planos</h1>
        <p className="sub">Preço, limites e recursos de cada plano. Limite 0 significa sem limite. A cobrança automática ainda não está ligada.</p></div>
        {podeEditar && <button className="btn" onClick={novo}>＋ Novo plano</button>}</div>
      {msg && <div className="rotulo" style={{ marginBottom: 12 }}>{msg}</div>}
      <div className="planos">
        {lista.map((p) => (
          <div key={p.slug} className="cartao plano" style={{ opacity: p.ativo ? 1 : 0.6 }}>
            <input type="text" className="plano-nome" value={p.nome} disabled={!podeEditar} onChange={(e) => alterar(p.slug, { nome: e.target.value })} />
            <label className="campo">Preço por mês (R$)
              <input type="number" min={0} value={p.precoCentavos / 100} disabled={!podeEditar} onChange={(e) => alterar(p.slug, { precoCentavos: Math.round(Number(e.target.value) * 100) })} /></label>
            <label className="campo">Produções por mês
              <input type="number" min={0} value={p.producoesMes} disabled={!podeEditar} onChange={(e) => alterar(p.slug, { producoesMes: Number(e.target.value) })} /></label>
            <label className="campo">Usuários do cliente
              <input type="number" min={0} value={p.usuarios} disabled={!podeEditar} onChange={(e) => alterar(p.slug, { usuarios: Number(e.target.value) })} /></label>
            <div className="plano-recursos">
              {RECURSOS.map(([k, nome]) => (
                <label key={k} className="check"><input type="checkbox" disabled={!podeEditar} checked={!!p.recursos?.[k]}
                  onChange={(e) => alterar(p.slug, { recursos: { ...(p.recursos ?? {}), [k]: e.target.checked } })} /> {nome}</label>
              ))}
              <label className="check"><input type="checkbox" disabled={!podeEditar} checked={p.ativo} onChange={(e) => alterar(p.slug, { ativo: e.target.checked })} /> Disponível para novas contas</label>
            </div>
            <div className="acoes"><span className="rotulo">{reais(p.precoCentavos)}/mês</span>{podeEditar && <button className="btn pequeno primario" onClick={() => salvar(p)}>Salvar</button>}</div>
          </div>
        ))}
      </div>
    </>
  )
}
