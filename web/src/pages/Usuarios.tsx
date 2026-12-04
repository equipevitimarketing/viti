import { useEffect, useState } from 'react'
import { api } from '../api'

type Usuario = { id: string; email: string; nome: string; papel: Papel; ativo: boolean; ultimoAcesso: string | null }
type Papel = 'root' | 'admin' | 'editor'

const NOME_PAPEL: Record<Papel, string> = { root: 'Root', admin: 'Admin', editor: 'Editor' }
const DESCRICAO: Record<Papel, string> = {
  root: 'Tudo, inclusive gerenciar qualquer usuário',
  admin: 'Aprova, publica e gerencia editores',
  editor: 'Cria produções e pede ajustes',
}

export default function Usuarios({ meuPapel, meuId }: { meuPapel: Papel; meuId: string }) {
  const [lista, setLista] = useState<Usuario[]>([])
  const [novo, setNovo] = useState({ nome: '', email: '', senha: '', papel: 'editor' as Papel })
  const [erro, setErro] = useState('')
  const carregar = () => api<Usuario[]>('/api/usuarios').then(setLista)
  useEffect(() => { carregar() }, [])

  const papeisPermitidos: Papel[] = meuPapel === 'root' ? ['root', 'admin', 'editor'] : ['editor']
  const podeMexer = (u: Usuario) => meuPapel === 'root' || u.papel === 'editor'

  const tentar = async (f: () => Promise<unknown>) => {
    setErro('')
    try { await f(); await carregar() } catch (x: any) { setErro(x.message) }
  }

  const criar = (e: React.FormEvent) => {
    e.preventDefault()
    tentar(async () => { await api('/api/usuarios', { corpo: novo }); setNovo({ nome: '', email: '', senha: '', papel: 'editor' }) })
  }

  return (
    <>
      <div className="topo">
        <div><div className="eyebrow">Acesso</div><h1>Usuários</h1>
          <p className="sub">Root gerencia todos. Admin aprova, publica e gerencia editores. Editor cria produções e pede ajustes, mas não aprova.</p></div>
      </div>
      {erro && <p className="erro-msg">{erro}</p>}
      <table className="tabela" style={{ marginBottom: 32 }}>
        <thead><tr><th>Nome</th><th className="some">E-mail</th><th>Perfil</th><th className="some">Último acesso</th><th></th></tr></thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} style={{ opacity: u.ativo ? 1 : 0.5 }}>
              <td><strong>{u.nome}</strong>{u.id === meuId && <span className="rotulo"> · você</span>}</td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{u.email}</td>
              <td>
                {podeMexer(u) && u.id !== meuId
                  ? <select className="selecao" value={u.papel} onChange={(e) => tentar(() => api(`/api/usuarios/${u.id}`, { metodo: 'PATCH', corpo: { papel: e.target.value } }))}>
                      {papeisPermitidos.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
                    </select>
                  : <span className={`chip papel-${u.papel}`}>{NOME_PAPEL[u.papel]}</span>}
              </td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{u.ultimoAcesso ? new Date(u.ultimoAcesso).toLocaleString('pt-BR') : 'nunca'}</td>
              <td style={{ textAlign: 'right' }}>
                {podeMexer(u) && u.id !== meuId && (
                  <button className="btn pequeno" onClick={() => tentar(() => api(`/api/usuarios/${u.id}`, { metodo: 'PATCH', corpo: { ativo: !u.ativo } }))}>
                    {u.ativo ? 'Desativar' : 'Reativar'}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <form className="cartao" onSubmit={criar} style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
        <h2>Novo usuário</h2>
        <input type="text" placeholder="Nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required />
        <input type="email" placeholder="E-mail" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} required />
        <input type="password" placeholder="Senha inicial (mínimo 10 caracteres)" minLength={10} value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} required />
        <div className="grade-redes">
          {papeisPermitidos.map((p) => (
            <label key={p} className="rede check" style={{ alignItems: 'flex-start' }}>
              <input type="radio" name="papel" checked={novo.papel === p} onChange={() => setNovo({ ...novo, papel: p })} />
              <span><strong>{NOME_PAPEL[p]}</strong><br /><span className="rotulo" style={{ textTransform: 'none', letterSpacing: 0 }}>{DESCRICAO[p]}</span></span>
            </label>
          ))}
        </div>
        <div><button className="btn primario">Criar usuário</button></div>
      </form>
    </>
  )
}
