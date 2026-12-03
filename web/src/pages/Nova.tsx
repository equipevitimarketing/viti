import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

type Formatos = Record<string, { nome: string; formatos: Record<string, string>; ativo: boolean; motivo?: string }>

const PERGUNTAS = [
  { campo: 'tema', titulo: 'Sobre o que vamos falar?', dica: 'Tema e ângulo. Ex.: IA para escalar vendas de distribuidora de autopeças sem contratar mais vendedores.' },
  { campo: 'publico', titulo: 'Para quem?', dica: 'Nicho e decisor. Ex.: dono ou diretor comercial de distribuidora de autopeças.' },
  { campo: 'cta', titulo: 'O que a pessoa deve fazer no fim?', dica: 'Ex.: preencher o formulário do site, chamar no WhatsApp, ler o artigo pelo link da bio.' },
  { campo: 'material', titulo: 'Que prova ou material temos?', dica: 'Dados do dashboard, case anonimizado, links de estudos, anotações. Só o que estiver aqui vira número nas peças.' },
] as const

const PADRAO: Record<string, string[]> = { blog: ['artigo'], instagram: ['carrossel'], linkedin: ['imagem'], youtube: [], tiktok: [] }

export default function Nova() {
  const [formatos, setFormatos] = useState<Formatos | null>(null)
  const [r, setR] = useState({ tema: '', publico: '', cta: '', material: '' })
  const [escolha, setEscolha] = useState<Record<string, string[]>>(PADRAO)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ir = useNavigate()

  useEffect(() => { api<Formatos>('/api/formatos').then(setFormatos) }, [])

  const alternar = (rede: string, f: string) =>
    setEscolha((e) => ({ ...e, [rede]: e[rede]?.includes(f) ? e[rede].filter((x) => x !== f) : [...(e[rede] ?? []), f] }))

  const gerar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(''); setEnviando(true)
    try { const { id } = await api<{ id: string }>('/api/producoes', { corpo: { ...r, formatos: escolha } }); ir(`/producao/${id}`) }
    catch (x: any) { setErro(x.message); setEnviando(false) }
  }

  const total = Object.values(escolha).flat().length

  return (
    <form onSubmit={gerar}>
      <div className="topo">
        <div><div className="eyebrow">Nova produção</div><h1>4 perguntas</h1><p className="sub">Responda e escolha os formatos. O painel gera tudo e para na revisão: nada é publicado sem a sua aprovação.</p></div>
      </div>

      <div className="cartao" style={{ marginBottom: 24 }}>
        {PERGUNTAS.map((p, i) => (
          <div className="pergunta" key={p.campo}>
            <div className="n">{i + 1}</div>
            <div>
              <label htmlFor={p.campo}>{p.titulo}</label>
              <div className="dica">{p.dica}</div>
              <textarea id={p.campo} rows={p.campo === 'material' ? 6 : 2} value={r[p.campo]} required={p.campo !== 'material'}
                onChange={(e) => setR({ ...r, [p.campo]: e.target.value })} />
            </div>
          </div>
        ))}
      </div>

      <div className="cartao" style={{ marginBottom: 24 }}>
        <h2 style={{ marginBottom: 4 }}>Formatos por rede</h2>
        <p className="sub" style={{ marginBottom: 20 }}>O vídeo usa o bruto que você enviar depois, na tela da produção.</p>
        <div className="grade-redes">
          {formatos && Object.entries(formatos).map(([rede, info]) => (
            <div key={rede} className={`rede${info.ativo ? '' : ' desligada'}`}>
              <h3>{info.nome}</h3>
              {Object.entries(info.formatos).map(([f, nome]) => (
                <label key={f} className="check">
                  <input type="checkbox" disabled={!info.ativo} checked={escolha[rede]?.includes(f) ?? false} onChange={() => alternar(rede, f)} />
                  {nome}
                </label>
              ))}
              {info.motivo && <div className="motivo">{info.motivo}</div>}
            </div>
          ))}
        </div>
      </div>

      <div className="acoes">
        <button className="btn primario" disabled={enviando || total === 0}>{enviando ? 'Enviando…' : 'Gerar conteúdo'}</button>
        {erro && <span className="erro-msg">{erro}</span>}
      </div>
    </form>
  )
}
