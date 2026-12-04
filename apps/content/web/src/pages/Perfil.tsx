import { useState } from 'react'
import { api, type Eu } from '../api'
import { aplicarTema, type Tema } from '../lib/tema'
import MinhaSenha from './MinhaSenha'

const TEMAS: { id: Tema; nome: string; dica: string }[] = [
  { id: 'escuro', nome: 'Escuro', dica: 'Padrão Viti' },
  { id: 'claro', nome: 'Claro', dica: 'Fundo branco' },
  { id: 'sistema', nome: 'Automático', dica: 'Segue o computador' },
]

export default function Perfil({ eu, aoMudar }: { eu: Eu; aoMudar: (e: Eu) => void }) {
  const [msg, setMsg] = useState('')

  const escolher = async (t: Tema) => {
    aplicarTema(t); aoMudar({ ...eu, tema: t }); setMsg('')
    try { await api('/api/eu', { metodo: 'PATCH', corpo: { tema: t } }); setMsg('Aparência salva na sua conta.') }
    catch (x: any) { setMsg(x.message) }
  }

  return (
    <>
      <div className="topo"><div><div className="eyebrow">Meu perfil</div><h1>{eu.nome}</h1><p className="sub">{eu.email}</p></div></div>
      <div className="cartao peca" style={{ display: 'grid', gap: 14 }}>
        <h2>Aparência</h2>
        <div className="opcoes-tema" role="radiogroup" aria-label="Aparência">
          {TEMAS.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={eu.tema === t.id} className={`opcao-tema${eu.tema === t.id ? ' ativa' : ''}`} onClick={() => escolher(t.id)}>
              <div className={`amostra ${t.id}`} />
              <div><strong>{t.nome}</strong><div className="rotulo" style={{ textTransform: 'none', letterSpacing: 0 }}>{t.dica}</div></div>
            </button>
          ))}
        </div>
        {msg && <div className="rotulo" style={{ textTransform: 'none', letterSpacing: 0 }}>{msg}</div>}
      </div>
      <MinhaSenha embutido />
    </>
  )
}
