import { useState } from 'react'
import { api } from '../api'

export default function Login({ aoEntrar }: { aoEntrar: () => void }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(''); setEnviando(true)
    try { await api('/api/login', { corpo: { email, senha } }); aoEntrar() }
    catch (x: any) { setErro(x.message) } finally { setEnviando(false) }
  }

  return (
    <div className="login">
      <form onSubmit={entrar} className="cartao">
        <div className="marca" style={{ padding: 0 }}><img src="/marca/viticontent-marca.svg" alt="" /><span className="nome">viti<b>CONTENT</b></span></div>
        <div><div className="eyebrow">VitiCONTENT</div><h1>Entrar no painel</h1></div>
        <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        <input type="password" placeholder="Senha" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        {erro && <div className="erro-msg">{erro}</div>}
        <button className="btn primario" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </div>
  )
}
