import { useEffect, useRef, useState } from 'react'

// Ditado por voz com o reconhecimento de fala do navegador (Chrome, Edge e Safari), em português.
// O texto falado é somado ao que já está no campo.
const Reconhecimento: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined
export const temMicrofone = !!Reconhecimento

export function Microfone({ valor, aoMudar, aoUsar }: { valor: string; aoMudar: (v: string) => void; aoUsar?: () => void }) {
  const [ouvindo, setOuvindo] = useState(false)
  const [parcial, setParcial] = useState('')
  const [erro, setErro] = useState('')
  const rec = useRef<any>(null)
  const base = useRef('')

  useEffect(() => () => rec.current?.abort(), [])

  if (!temMicrofone) return null

  const iniciar = () => {
    setErro('')
    const r = new Reconhecimento()
    r.lang = 'pt-BR'; r.continuous = true; r.interimResults = true
    base.current = valor
    r.onresult = (ev: any) => {
      let finais = '', temp = ''
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript
        if (ev.results[i].isFinal) finais += t; else temp += t
      }
      if (finais) {
        base.current = (base.current ? base.current.replace(/\s*$/, ' ') : '') + finais.trim()
        aoMudar(base.current)
      }
      setParcial(temp)
    }
    r.onerror = (ev: any) => setErro(ev.error === 'not-allowed' ? 'Libere o microfone no navegador' : 'Não consegui ouvir, tente de novo')
    r.onend = () => { setOuvindo(false); setParcial('') }
    rec.current = r
    r.start(); setOuvindo(true); aoUsar?.()
  }
  const parar = () => rec.current?.stop()

  return (
    <div className="microfone">
      <button type="button" className={`btn-mic${ouvindo ? ' ouvindo' : ''}`} onClick={ouvindo ? parar : iniciar}
        title={ouvindo ? 'Parar de gravar' : 'Responder falando'} aria-label={ouvindo ? 'Parar de gravar' : 'Responder falando'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg>
        <span>{ouvindo ? 'Parar' : 'Falar'}</span>
      </button>
      {ouvindo && <span className="mic-status">{parcial || 'Ouvindo…'}</span>}
      {erro && <span className="mic-status erro-msg">{erro}</span>}
    </div>
  )
}

// Campo de texto com o botão de microfone embutido.
export function CampoTexto({ valor, aoMudar, aoUsarMic, ...resto }: { valor: string; aoMudar: (v: string) => void; aoUsarMic?: () => void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  return (
    <div className="campo-texto">
      <textarea {...resto} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      <Microfone valor={valor} aoMudar={aoMudar} aoUsar={aoUsarMic} />
    </div>
  )
}
