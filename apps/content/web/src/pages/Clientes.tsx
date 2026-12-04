import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'

export type Empresa = {
  id: string; nome: string; slug: string; site: string | null; ativa: boolean; plano: string; aprovacao: 'revisar' | 'direto'
  linhaEditorial: { tom?: string; publico?: string; pilares?: string[]; ctaPadrao?: string; evitar?: string; hashtags?: string[] } | null
}

export default function Clientes({ podeCriar }: { podeCriar: boolean }) {
  const [lista, setLista] = useState<Empresa[]>([])
  const [nome, setNome] = useState('')
  const [site, setSite] = useState('')
  const [erro, setErro] = useState('')
  const carregar = () => api<Empresa[]>('/api/empresas').then(setLista)
  useEffect(() => { carregar() }, [])

  const criar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro('')
    try { await api('/api/empresas', { corpo: { nome, site: site || undefined } }); setNome(''); setSite(''); carregar() }
    catch (x: any) { setErro(x.message) }
  }

  return (
    <>
      <div className="topo"><div><div className="eyebrow">Carteira</div><h1>Clientes</h1>
        <p className="sub">Cada cliente tem a própria linha editorial, os próprios usuários e só enxerga o que é dele.</p></div></div>
      <table className="tabela" style={{ marginBottom: 32 }}>
        <thead><tr><th>Cliente</th><th className="some">Site</th><th className="some">Plano</th><th>Aprovação</th></tr></thead>
        <tbody>
          {lista.map((e) => (
            <tr key={e.id} style={{ opacity: e.ativa ? 1 : 0.5 }}>
              <td><Link to={`/clientes/${e.id}`}><strong>{e.nome}</strong></Link></td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{e.site ?? '—'}</td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{e.plano}</td>
              <td><span className={`chip ${e.aprovacao === 'direto' ? 'aprovada' : 'pronta'}`}>{e.aprovacao === 'direto' ? 'Publica direto' : 'Revisa antes'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {podeCriar && (
        <form className="cartao" onSubmit={criar} style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
          <h2>Novo cliente</h2>
          <input type="text" placeholder="Nome do cliente" value={nome} onChange={(e) => setNome(e.target.value)} required />
          <input type="text" placeholder="Site (https://...)" value={site} onChange={(e) => setSite(e.target.value)} />
          {erro && <div className="erro-msg">{erro}</div>}
          <div><button className="btn primario">Criar cliente</button></div>
        </form>
      )}
    </>
  )
}
