import { useEffect, useState } from 'react'
import { api } from '../api'

type Papel = 'root' | 'admin' | 'editor' | 'cliente'
type Usuario = { id: string; email: string; nome: string; papel: Papel; papelEmpresa: 'dono' | 'membro' | null; ativo: boolean; ultimoAcesso: string | null; empresaId: string | null }

const NOME: Record<string, string> = { root: 'Root', admin: 'Admin', editor: 'Editor', dono: 'Dono', membro: 'Membro' }
const DESCRICAO: Record<string, string> = {
  root: 'Tudo, inclusive gerenciar qualquer usuário',
  admin: 'Clientes, aprovações e editores',
  editor: 'Acompanha e ajusta as produções',
  dono: 'Linha editorial, aprovações e usuários do cliente',
  membro: 'Responde as perguntas e envia vídeos',
}

// Sem empresaId: equipe Viti. Com empresaId: usuários daquele cliente.
export default function Usuarios({ meuPapel, meuId, empresaId, embutido }: { meuPapel: Papel; meuId: string; empresaId?: string; embutido?: boolean }) {
  const [lista, setLista] = useState<Usuario[]>([])
  const opcoes = empresaId ? ['dono', 'membro'] : meuPapel === 'root' ? ['root', 'admin', 'editor'] : ['editor']
  const [novo, setNovo] = useState({ nome: '', email: '', senha: '', perfil: opcoes.at(-1)! })
  const [erro, setErro] = useState('')
  const carregar = () => api<Usuario[]>(`/api/usuarios${empresaId ? `?empresaId=${empresaId}` : ''}`)
    .then((u) => setLista(u.filter((x) => (empresaId ? x.empresaId === empresaId : x.papel !== 'cliente'))))
  useEffect(() => { carregar() }, [empresaId])

  const podeMexer = (u: Usuario) => u.id !== meuId && (meuPapel === 'root' || (meuPapel === 'admin' && u.papel !== 'root' && u.papel !== 'admin') || (meuPapel === 'cliente' && u.papel === 'cliente'))
  const tentar = async (f: () => Promise<unknown>) => { setErro(''); try { await f(); await carregar() } catch (x: any) { setErro(x.message) } }

  const criar = (e: React.FormEvent) => {
    e.preventDefault()
    const corpo = empresaId
      ? { nome: novo.nome, email: novo.email, senha: novo.senha, papel: 'cliente', empresaId, papelEmpresa: novo.perfil }
      : { nome: novo.nome, email: novo.email, senha: novo.senha, papel: novo.perfil }
    tentar(async () => { await api('/api/usuarios', { corpo }); setNovo({ nome: '', email: '', senha: '', perfil: opcoes.at(-1)! }) })
  }

  const perfilDe = (u: Usuario) => (u.papel === 'cliente' ? u.papelEmpresa ?? 'membro' : u.papel)
  const mudarPerfil = (u: Usuario, p: string) => api(`/api/usuarios/${u.id}`, { metodo: 'PATCH', corpo: empresaId ? { papelEmpresa: p } : { papel: p } })

  return (
    <>
      {!embutido && <div className="topo"><div><div className="eyebrow">Acesso</div><h1>Equipe Viti</h1>
        <p className="sub">Root gerencia todos. Admin cuida de clientes, aprovações e editores. Editor acompanha e ajusta as produções.</p></div></div>}
      {embutido && <h2 style={{ margin: '8px 0 16px' }}>Usuários do cliente</h2>}
      {erro && <p className="erro-msg">{erro}</p>}
      <div className="tabela-rolagem" style={{ marginBottom: 24 }}><table className="tabela">
        <thead><tr><th>Nome</th><th className="some">E-mail</th><th>Perfil</th><th className="some">Último acesso</th><th></th></tr></thead>
        <tbody>
          {lista.length === 0 && <tr><td colSpan={5} style={{ color: 'var(--texto-3)' }}>Ninguém ainda.</td></tr>}
          {lista.map((u) => (
            <tr key={u.id} style={{ opacity: u.ativo ? 1 : 0.5 }}>
              <td><strong>{u.nome}</strong>{u.id === meuId && <span className="rotulo"> · você</span>}</td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{u.email}</td>
              <td>{podeMexer(u)
                ? <select className="selecao" value={perfilDe(u)} onChange={(e) => tentar(() => mudarPerfil(u, e.target.value))}>{opcoes.map((p) => <option key={p} value={p}>{NOME[p]}</option>)}</select>
                : <span className={`chip papel-${u.papel}`}>{NOME[perfilDe(u)]}</span>}</td>
              <td className="some" style={{ color: 'var(--texto-2)' }}>{u.ultimoAcesso ? new Date(u.ultimoAcesso).toLocaleString('pt-BR') : 'nunca'}</td>
              <td style={{ textAlign: 'right' }}>{podeMexer(u) && <button className="btn pequeno" onClick={() => tentar(() => api(`/api/usuarios/${u.id}`, { metodo: 'PATCH', corpo: { ativo: !u.ativo } }))}>{u.ativo ? 'Desativar' : 'Reativar'}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <form className="cartao" onSubmit={criar} style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
        <h2>{empresaId ? 'Novo usuário do cliente' : 'Novo usuário da equipe'}</h2>
        <input type="text" placeholder="Nome" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} required />
        <input type="email" placeholder="E-mail" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} required />
        <input type="password" placeholder="Senha inicial (mínimo 10 caracteres)" minLength={10} value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} required />
        <div className="grade-redes">
          {opcoes.map((p) => (
            <label key={p} className="rede check" style={{ alignItems: 'flex-start' }}>
              <input type="radio" name={`perfil-${empresaId ?? 'equipe'}`} checked={novo.perfil === p} onChange={() => setNovo({ ...novo, perfil: p })} />
              <span><strong>{NOME[p]}</strong><br /><span className="rotulo" style={{ textTransform: 'none', letterSpacing: 0 }}>{DESCRICAO[p]}</span></span>
            </label>
          ))}
        </div>
        <div><button className="btn primario">Criar usuário</button></div>
      </form>
    </>
  )
}
