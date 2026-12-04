import { useState } from 'react'
import { api } from '../api'

export default function MinhaSenha({ embutido }: { embutido?: boolean }) {
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await api('/api/eu/senha', { corpo: { atual, nova } }); setMsg({ ok: true, texto: 'Senha trocada.' }); setAtual(''); setNova('') }
    catch (x: any) { setMsg({ ok: false, texto: x.message }) }
  }

  return (
    <>
      {!embutido && <div className="topo"><div><div className="eyebrow">Conta</div><h1>Trocar senha</h1></div></div>}
      <form className="cartao" onSubmit={salvar} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
        {embutido && <h2>Trocar senha</h2>}
        <input type="password" placeholder="Senha atual" value={atual} onChange={(e) => setAtual(e.target.value)} required />
        <input type="password" placeholder="Nova senha (mínimo 10 caracteres)" minLength={10} value={nova} onChange={(e) => setNova(e.target.value)} required />
        {msg && <div className={msg.ok ? 'rotulo' : 'erro-msg'} style={msg.ok ? { color: 'var(--ok)' } : undefined}>{msg.texto}</div>}
        <div><button className="btn primario">Salvar</button></div>
      </form>
    </>
  )
}
