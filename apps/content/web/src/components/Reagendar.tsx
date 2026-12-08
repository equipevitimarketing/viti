import { useState } from 'react'
import { api } from '../api'

type Pecas = { status: string }[]
export type Agendavel = { id: string; titulo: string; tema: string; status: string; agendadaPara: string | null; criadoEm: string; pecas: Pecas }

// Pode mudar de data enquanto não está sendo preparada nem publicada (o servidor confere de novo).
export function motivoSemReagendar(p: Agendavel): string | null {
  if (p.status === 'publicada' || p.pecas.some((x) => x.status === 'publicada')) return 'Já publicada: a data não muda mais.'
  if (p.status === 'gerando' || p.pecas.some((x) => x.status === 'gerando')) return 'Em preparação agora: espere terminar para mudar a data.'
  return null
}

const doisDig = (n: number) => String(n).padStart(2, '0')
export const diaInput = (d: Date) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`
export const horaInput = (d: Date) => `${doisDig(d.getHours())}:${doisDig(d.getMinutes())}`

export async function salvarAgenda(id: string, quando: Date | null) {
  return api<{ id: string; agendadaPara: string | null; status: string }>(`/api/producoes/${id}/agenda`, {
    metodo: 'PATCH', corpo: { agendadaPara: quando ? quando.toISOString() : null },
  })
}

// Janela para escolher dia e hora. "inicial" vem do arrastar (dia novo com o horário de antes).
export default function Reagendar({ producao, inicial, aviso, aoSalvar, aoFechar }: {
  producao: Agendavel; inicial?: Date; aviso?: string
  aoSalvar: (agendadaPara: string | null) => void; aoFechar: () => void
}) {
  const atual = new Date(producao.agendadaPara ?? producao.criadoEm)
  const base = inicial ?? atual
  const [dia, setDia] = useState(diaInput(base))
  const [hora, setHora] = useState(horaInput(base))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const agendada = producao.status === 'agendada'

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro('')
    const d = new Date(`${dia}T${hora}:00`)
    if (isNaN(d.getTime())) return setErro('Escolha o dia e a hora.')
    if (d.getTime() < Date.now() - 60_000) return setErro('Escolha um horário a partir de agora.')
    setSalvando(true)
    try { const r = await salvarAgenda(producao.id, d); aoSalvar(r.agendadaPara) }
    catch (x: any) { setErro(x.message) } finally { setSalvando(false) }
  }

  return (
    <div className="fundo-modal centro" onClick={aoFechar}>
      <form className="dialogo" onSubmit={salvar} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Alterar agendamento">
        <div className="gaveta-topo">
          <div><div className="eyebrow">Alterar agendamento</div><h2 className="dialogo-titulo">{producao.titulo || producao.tema}</h2></div>
          <button type="button" className="fechar" onClick={aoFechar} aria-label="Fechar">×</button>
        </div>
        <p className="sub" style={{ fontSize: 14, margin: 0 }}>
          Hoje: {atual.toLocaleString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.{' '}
          {agendada ? 'A produção começa sozinha no novo dia e hora.' : 'As peças já estão prontas; muda só a data no cronograma.'}
        </p>
        {aviso && <div className="aviso-msg">{aviso}</div>}
        <div className="dialogo-campos">
          <label className="campo">Dia<input type="date" value={dia} min={diaInput(new Date())} onChange={(e) => setDia(e.target.value)} required /></label>
          <label className="campo">Hora<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} required /></label>
        </div>
        {erro && <div className="erro-msg">{erro}</div>}
        <div className="acoes" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar nova data'}</button>
        </div>
      </form>
    </div>
  )
}
