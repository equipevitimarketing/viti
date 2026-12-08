import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, NOME_REDE, NOME_STATUS } from '../api'

type Linha = { empresaNome?: string; agendadaPara: string | null; id: string; titulo: string; tema: string; status: string; criadoEm: string; formatos: Record<string, string[]> }

export default function Producoes({ verCliente, empresaId }: { verCliente: boolean; empresaId?: string }) {
  const [lista, setLista] = useState<Linha[] | null>(null)
  const ir = useNavigate()
  useEffect(() => { api<Linha[]>(`/api/producoes${empresaId ? `?empresaId=${empresaId}` : ''}`).then(setLista) }, [empresaId])

  return (
    <>
      <div className="topo">
        <div><div className="eyebrow">Acervo</div><h1>Produções</h1><p className="sub">Cada produção nasce de 4 respostas e vira artigo, carrossel, legendas e vídeo.</p></div>
        <Link to="/nova" className="btn primario">＋ Nova produção</Link>
      </div>
      {lista && lista.length === 0 && (
        <div className="cartao vazio"><h2>Nenhuma produção ainda</h2><p>Responda as 4 perguntas para gerar a primeira.</p><Link to="/nova" className="btn primario">Começar</Link></div>
      )}
      {lista && lista.length > 0 && (
        <div className="tabela-rolagem"><table className="tabela">
          <thead><tr><th>Produção</th>{verCliente && <th>Cliente</th>}<th className="some">Redes</th><th className="some">Data</th><th>Status</th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id} className="link" onClick={() => ir(`/producao/${p.id}`)}>
                <td><strong>{p.titulo || p.tema}</strong></td>{verCliente && <td style={{ color: 'var(--texto-2)' }}>{p.empresaNome}</td>}
                <td className="some" style={{ color: 'var(--texto-2)' }}>{Object.keys(p.formatos).filter((r) => p.formatos[r].length).map((r) => NOME_REDE[r]).join(', ')}</td>
                <td className="some" style={{ color: 'var(--texto-2)' }}>{new Date(p.agendadaPara ?? p.criadoEm).toLocaleDateString('pt-BR')}</td>
                <td><span className={`chip ${p.status}`}>{NOME_STATUS[p.status] ?? p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  )
}
