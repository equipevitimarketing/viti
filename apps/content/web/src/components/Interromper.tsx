import { useState } from 'react'
import { api, type Peca } from '../api'
import { confirmar } from './Confirmar'

// Para a produção em andamento de uma peça (ex.: pediu para refazer sem querer) e volta para a versão anterior.
export default function BotaoInterromper({ peca, aoMudar }: { peca: Peca; aoMudar: () => void }) {
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const volta = peca.anterior?.versao
  const clicar = async () => {
    const ok = await confirmar({
      eyebrow: 'Produção em andamento',
      titulo: volta ? `Interromper e voltar para a versão ${volta}?` : 'Interromper a produção?',
      topicos: volta
        ? ['A nova versão para de ser feita agora.', `A versão ${volta} volta exatamente como estava, com os botões de antes.`]
        : ['A produção desta peça para agora.', 'Depois, use Tentar de novo ou Refazer quando quiser gerar outra vez.'],
      botao: 'Interromper', cancelar: 'Continuar produzindo',
    })
    if (!ok) return
    setOcupado(true); setErro('')
    try { await api(`/api/pecas/${peca.id}/interromper`, { metodo: 'POST' }); aoMudar() }
    catch (e: any) { setErro(e.message); aoMudar() }
    finally { setOcupado(false) }
  }
  return (
    <div className="acoes">
      {erro && <span className="sub" style={{ fontSize: 13 }}>{erro}</span>}
      <button className="btn pequeno" disabled={ocupado} title={volta ? `Para a produção e volta para a versão ${volta}` : 'Para a produção desta peça'} onClick={clicar}>
        {ocupado ? 'Interrompendo…' : 'Interromper'}
      </button>
    </div>
  )
}
