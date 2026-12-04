import { useEffect, useState } from 'react'
import { api } from '../api'

type Modelo = { id: string; nome: string; nota: string; preco: string }
type Dados = { modelos: Modelo[]; padrao: string; podeEditar: boolean; texto: string | null; marca: string | null; video: string | null }

const ETAPAS = [
  { id: 'texto', nome: 'Textos e peças', dica: 'Estratégia, artigo, carrossel e legendas' },
  { id: 'marca', nome: 'Aprendizado da marca', dica: 'Leitura dos materiais da identidade' },
  { id: 'video', nome: 'Edição de vídeo', dica: 'Plano de cortes e motion do Reels (quando a etapa de vídeo entrar)' },
] as const

// Qual modelo do Claude este cliente usa em cada etapa.
export default function ConfigIA({ empresaId }: { empresaId: string }) {
  const [d, setD] = useState<Dados | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { api<Dados>(`/api/ia/${empresaId}`).then(setD) }, [empresaId])
  if (!d) return null
  const nomePadrao = d.modelos.find((m) => m.id === d.padrao)?.nome ?? d.padrao

  const mudar = async (etapa: string, valor: string) => {
    const novo = { ...d, [etapa]: valor || null }
    setD(novo); setMsg('')
    try { await api(`/api/ia/${empresaId}`, { metodo: 'PUT', corpo: { texto: novo.texto, marca: novo.marca, video: novo.video } }); setMsg('Salvo.') }
    catch (x: any) { setMsg(x.message) }
  }

  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><h2>Inteligência artificial</h2>{msg && <span className="rotulo">{msg}</span>}</div>
      <p className="sub" style={{ fontSize: 14 }}>Escolha o modelo do Claude em cada etapa. Modelos mais capazes custam mais por produção e demoram mais.</p>
      <div className="ia-etapas">
        {ETAPAS.map((e) => (
          <label key={e.id} className="campo">{e.nome}
            <select className="selecao" disabled={!d.podeEditar} value={d[e.id] ?? ''} onChange={(x) => mudar(e.id, x.target.value)}>
              <option value="">Padrão ({nomePadrao})</option>
              {d.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <small className="sub">{e.dica}</small>
          </label>
        ))}
      </div>
      <div className="ia-modelos">
        {d.modelos.map((m) => <div key={m.id}><strong>{m.nome}</strong> <small>{m.preco} por milhão de tokens</small><p>{m.nota}</p></div>)}
      </div>
    </div>
  )
}
