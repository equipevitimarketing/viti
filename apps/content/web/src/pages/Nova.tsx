import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Eu } from '../api'
import type { Empresa } from './Clientes'

type Formatos = Record<string, { nome: string; formatos: Record<string, string>; ativo: boolean; motivo?: string }>

const PERGUNTAS = [
  { campo: 'tema', titulo: 'Sobre o que vamos falar?', dica: 'Tema e ângulo. Ex.: IA para escalar vendas de distribuidora de autopeças sem contratar mais vendedores.' },
  { campo: 'publico', titulo: 'Para quem?', dica: 'Nicho e decisor. Ex.: dono ou diretor comercial de distribuidora de autopeças.' },
  { campo: 'cta', titulo: 'O que a pessoa deve fazer no fim?', dica: 'Ex.: preencher o formulário do site, chamar no WhatsApp, ler o artigo pelo link da bio.' },
  { campo: 'material', titulo: 'Que prova ou material temos?', dica: 'Dados do dashboard, case anonimizado, links de estudos, anotações. Só o que estiver aqui vira número nas peças.' },
] as const

const PADRAO: Record<string, string[]> = { blog: ['artigo'], instagram: ['carrossel'], linkedin: ['imagem'], youtube: [], tiktok: [] }

export default function Nova({ eu }: { eu: Eu }) {
  const equipe = eu.papel !== 'cliente'
  const [clientes, setClientes] = useState<Empresa[]>([])
  const [empresaId, setEmpresaId] = useState(eu.empresaId ?? '')
  const [quando, setQuando] = useState<'agora' | 'agendar'>('agora')
  const [data, setData] = useState('')
  const [formatos, setFormatos] = useState<Formatos | null>(null)
  const [r, setR] = useState({ tema: '', publico: '', cta: '', material: '' })
  const [escolha, setEscolha] = useState<Record<string, string[]>>(PADRAO)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ir = useNavigate()

  useEffect(() => { api<Formatos>('/api/formatos').then(setFormatos) }, [])
  useEffect(() => { if (equipe) api<Empresa[]>('/api/empresas').then((l) => { const a = l.filter((x) => x.ativa); setClientes(a); if (!empresaId && a[0]) setEmpresaId(a[0].id) }) }, [equipe])

  const alternar = (rede: string, f: string) =>
    setEscolha((e) => ({ ...e, [rede]: e[rede]?.includes(f) ? e[rede].filter((x) => x !== f) : [...(e[rede] ?? []), f] }))

  const gerar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(''); setEnviando(true)
    let agendadaPara: string | undefined
    if (quando === 'agendar') {
      const d = new Date(data)
      if (isNaN(d.getTime()) || d.getTime() < Date.now()) { setErro('Escolha uma data e hora no futuro.'); setEnviando(false); return }
      const off = -d.getTimezoneOffset(), sinal = off >= 0 ? '+' : '-', a = Math.abs(off)
      agendadaPara = `${data.length === 16 ? data + ':00' : data}${sinal}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`
    }
    try {
      const { id } = await api<{ id: string }>('/api/producoes', { corpo: { ...r, formatos: escolha, agendadaPara, empresaId: equipe ? empresaId : undefined } })
      ir(`/producao/${id}`)
    }
    catch (x: any) { setErro(x.message); setEnviando(false) }
  }

  const total = Object.values(escolha).flat().length

  return (
    <form onSubmit={gerar}>
      <div className="topo">
        <div><div className="eyebrow">Nova produção</div><h1>4 perguntas</h1><p className="sub">Responda e escolha os formatos. No dia escolhido o painel gera tudo e, se a revisão estiver ligada, para para você aprovar antes de publicar.</p></div>
      </div>

      <div className="cartao" style={{ marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'end' }}>
        {equipe ? (
          <label className="campo">Cliente
            <select className="selecao" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} required>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        ) : <div className="campo">Cliente<span style={{ fontWeight: 400 }}>{eu.empresa?.nome}</span></div>}
        <label className="campo">Quando produzir
          <select className="selecao" value={quando} onChange={(e) => setQuando(e.target.value as any)}>
            <option value="agora">Agora</option><option value="agendar">Escolher dia e hora</option>
          </select>
        </label>
        {quando === 'agendar' && <label className="campo">Dia e hora<input className="selecao" type="datetime-local" value={data} onChange={(e) => setData(e.target.value)} required /></label>}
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
        <button className="btn primario" disabled={enviando || total === 0}>{enviando ? 'Enviando…' : quando === 'agendar' ? 'Agendar produção' : 'Gerar conteúdo'}</button>
        {erro && <span className="erro-msg">{erro}</span>}
      </div>
    </form>
  )
}
