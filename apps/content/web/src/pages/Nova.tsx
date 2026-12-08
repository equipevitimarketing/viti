import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Eu } from '../api'
import type { Empresa } from './Clientes'
import { CampoTexto } from '../components/Microfone'
import { SoltarArquivos, enviarAnexos, PAPEIS_ANEXO } from '../components/Anexos'
import { FORMATOS } from '../components/PadraoCarrossel'
import { useIntegracoes } from '../lib/integracoes'
import ConviteIntegracao from '../components/ConviteIntegracao'

type Formatos = Record<string, { nome: string; formatos: Record<string, string>; ativo: boolean; motivo?: string }>

const PERGUNTAS = [
  { campo: 'tema', titulo: 'Sobre o que vamos falar?', dica: 'Tema e ângulo. Ex.: como escalar vendas de distribuidora de autopeças sem contratar mais vendedores.' },
  { campo: 'publico', titulo: 'Para quem?', dica: 'Nicho e decisor. Ex.: dono ou diretor comercial de distribuidora de autopeças.' },
  { campo: 'cta', titulo: 'Qual é a chamada final?', dica: 'O padrão é levar ao artigo publicado. Comentar uma palavra só entra se você escolher aqui.' },
  { campo: 'material', titulo: 'Que prova ou material temos?', dica: 'Dados do dashboard, case anonimizado, links de estudos, anotações. Só o que estiver aqui vira número nas peças.' },
] as const

const PADRAO: Record<string, string[]> = { blog: ['artigo'], instagram: ['carrossel'], linkedin: ['imagem'], youtube: [], tiktok: [] }

const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function Nova({ eu, conta, comConfig = false }: { eu: Eu; conta?: { id: string; nome: string } | null; comConfig?: boolean }) {
  // Com a conta de um cliente aberta, a produção é sempre desse cliente.
  const equipe = eu.papel !== 'cliente' && !conta
  const [params] = useSearchParams()
  const diaPedido = params.get('data')
  const agendarDia = !!diaPedido && diaPedido > hojeLocal()
  const [clientes, setClientes] = useState<Empresa[]>([])
  const [empresaId, setEmpresaId] = useState(conta?.id ?? eu.empresaId ?? '')
  const [quando, setQuando] = useState<'agora' | 'agendar'>(agendarDia ? 'agendar' : 'agora')
  const [data, setData] = useState(agendarDia ? `${diaPedido}T09:00` : '')
  const [usouAudio, setUsouAudio] = useState(false)
  const [formatos, setFormatos] = useState<Formatos | null>(null)
  const [r, setR] = useState({ tema: '', publico: '', cta: '', material: '' })
  const [escolha, setEscolha] = useState<Record<string, string[]>>(PADRAO)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  // Material só desta produção: arquivos esperando o envio e instruções.
  const [papelAnexo, setPapelAnexo] = useState('midia')
  const [pendentes, setPendentes] = useState<{ papel: string; arquivo: File }[]>([])
  const [instrucoes, setInstrucoes] = useState('')
  // Vídeo: com o apresentador (opinião), narrado (voz + motion + print fixado) ou gravado pelo cliente
  const [videoModo, setVideoModo] = useState<'automatico' | 'clone' | 'narrado' | 'gravado'>('automatico')
  const [formatoCarrossel, setFormatoCarrossel] = useState('automatico')
  const [fonte, setFonte] = useState({ url: '', veiculo: '', titulo: '', data: '' })
  const ir = useNavigate()
  // O que a empresa já integrou: decide os modos de vídeo oferecidos e onde dá para publicar direto.
  const { d: integ } = useIntegracoes(empresaId || null)
  const video = integ?.libera.video ?? { emCena: false, narrado: false }
  const modoOk = (m: string) => m === 'gravado' || (m === 'clone' ? video.emCena : video.narrado)
  useEffect(() => { if (integ && !modoOk(videoModo)) setVideoModo(video.narrado ? 'automatico' : 'gravado') }, [integ])
  // rede dos formatos -> integração
  const integDe = (rede: string) => integ?.integracoes.find((x) => x.id === (rede === 'blog' ? 'site' : rede))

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
      const aguardarAnexos = pendentes.length > 0
      const { id } = await api<{ id: string }>('/api/producoes', { corpo: { ...r, formatos: escolha, agendadaPara, videoModo: temVideo ? videoModo : undefined, formatoCarrossel: formatoCarrossel !== 'automatico' ? formatoCarrossel : undefined, fonte: Object.values(fonte).some(Boolean) ? fonte : undefined, respostaEmAudio: usouAudio, instrucoes: instrucoes || undefined, aguardarAnexos, empresaId: eu.papel !== 'cliente' ? empresaId : undefined } })
      if (aguardarAnexos) {
        try {
          for (const { id: papel } of PAPEIS_ANEXO) {
            const fs = pendentes.filter((x) => x.papel === papel).map((x) => x.arquivo)
            if (fs.length) await enviarAnexos(id, papel, fs)
          }
        } finally { await api(`/api/producoes/${id}/iniciar`, { metodo: 'POST', corpo: {} }) }
      }
      ir(`/producao/${id}`)
    }
    catch (x: any) { setErro(x.message); setEnviando(false) }
  }

  const total = Object.values(escolha).flat().length
  const temCarrossel = !!escolha.instagram?.includes('carrossel')
  const temVideo = !!(escolha.instagram?.includes('reels') || escolha.youtube?.includes('shorts') || escolha.tiktok?.includes('video'))

  return (
    <form onSubmit={gerar}>
      <div className="topo">
        <div><div className="eyebrow">Nova produção</div><h1>4 perguntas</h1><p className="sub">Responda escrevendo ou falando (botão Falar) e escolha os formatos. No dia escolhido o painel gera tudo e, se a revisão estiver ligada, para para você aprovar antes de publicar.</p></div>
      </div>

      <div className="cartao" style={{ marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'end' }}>
        {equipe ? (
          <label className="campo">Cliente
            <select className="selecao" value={empresaId} onChange={(e) => setEmpresaId(e.target.value)} required>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
        ) : <div className="campo">Cliente<span style={{ fontWeight: 400 }}>{conta?.nome ?? eu.empresa?.nome}</span></div>}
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
              {p.campo === 'cta'
                ? <Chamada temArtigo={(escolha.blog ?? []).includes('artigo')} aoMudar={(v) => setR((x) => ({ ...x, cta: v }))} />
                : <CampoTexto id={p.campo} rows={p.campo === 'material' ? 6 : 2} valor={r[p.campo]} required={p.campo !== 'material'}
                    aoMudar={(v) => setR((x) => ({ ...x, [p.campo]: v }))} aoUsarMic={() => setUsouAudio(true)} />}
            </div>
          </div>
        ))}
      </div>

      <div className="cartao identidade" style={{ marginBottom: 24 }}>
        <div><h2 style={{ marginBottom: 4 }}>Material desta produção <span className="sub" style={{ fontSize: 14, fontWeight: 400 }}>(opcional)</span></h2>
          <p className="sub" style={{ fontSize: 14 }}>Sem nada aqui, as peças seguem a identidade do cliente. O que você enviar vale só para esta produção e passa na frente do padrão.</p></div>
        <label className="campo">Instruções para esta produção
          <CampoTexto rows={3} valor={instrucoes} aoMudar={setInstrucoes} placeholder="Ex.: Reels com cortes rápidos e números na tela, usar a foto enviada na capa, tom mais provocativo." />
        </label>
        <SoltarArquivos papel={papelAnexo} setPapel={setPapelAnexo} aoEscolher={(fs) => setPendentes((l) => [...l, ...fs.map((arquivo) => ({ papel: papelAnexo, arquivo }))])} ocupado={enviando} />
        {pendentes.length > 0 && <ul className="pub-lista">{pendentes.map((x, k) => (
          <li key={k}><span>{x.arquivo.name}</span><span className="pub-chips"><span className="chip">{PAPEIS_ANEXO.find((p) => p.id === x.papel)?.nome}</span>
            <button type="button" className="marca-x" style={{ position: 'static' }} onClick={() => setPendentes((l) => l.filter((_, j) => j !== k))}>×</button></span></li>
        ))}</ul>}
      </div>

      <div className="cartao" style={{ marginBottom: 24 }}>
        <h2 style={{ marginBottom: 4 }}>Formatos por rede</h2>
        <p className="sub" style={{ marginBottom: 20 }}>Reels, Shorts e vídeo do TikTok usam o mesmo vídeo 9:16. Escolha abaixo como ele é feito.</p>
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
              {info.ativo && integ && (() => {
                const x = integDe(rede)
                if (!x) return null
                return x.publica
                  ? <div className="rede-publica" title={x.conta ?? ''}>● Publica direto{x.conta ? ` em ${x.conta}` : ''}</div>
                  : <div className="rede-publica nao">Gera o conteúdo para você baixar</div>
              })()}
            </div>
          ))}
        </div>
      </div>

      {temCarrossel && (
        <div className="cartao" style={{ marginBottom: 24 }}>
          <h2 style={{ marginBottom: 4 }}>Formato do carrossel</h2>
          <p className="sub" style={{ marginBottom: 16, fontSize: 14 }}>No automático, o painel reveza os formatos a cada carrossel. As cores e os elementos vêm sempre da identidade da sua marca.</p>
          <div className="modos-video">
            {[{ id: 'automatico', nome: 'Automático', dica: 'Segue o padrão das Configurações, que por padrão reveza os formatos.' }, ...FORMATOS].map((m) => (
              <label key={m.id} className={`modo-video${formatoCarrossel === m.id ? ' ativo' : ''}`}>
                <input type="radio" name="formatoCarrossel" checked={formatoCarrossel === m.id} onChange={() => setFormatoCarrossel(m.id)} />
                <strong>{m.nome}</strong><small>{m.dica}</small>
              </label>
            ))}
          </div>
        </div>
      )}

      {temVideo && (
        <div className="cartao identidade" style={{ marginBottom: 24 }}>
          <div><h2 style={{ marginBottom: 4 }}>Vídeo</h2>
            <p className="sub" style={{ fontSize: 14 }}>O roteiro sai das suas respostas e o vídeo 9:16 chega montado, com narração, legenda palavra por palavra, motion e o print do fato com crédito.</p></div>
          <div className="modos-video">
            {([
              ['automatico', 'Automático', video.emCena ? 'Segue o padrão das Configurações: opinião sobre um fato sai com você em cena; nos outros, reveza com o narrado.' : 'Segue o padrão das Configurações, com a sua voz narrando.'],
              ['clone', 'Opinião com você em cena', 'O fato ocupa o fundo e você comenta, recortado no canto, com legenda.'],
              ['narrado', 'Narrado com motion', 'Sua voz narra; o print da notícia fica fixado e as animações ilustram a fala.'],
              ['gravado', 'Vou gravar e enviar', 'Você envia o vídeo bruto depois, na tela da produção.'],
            ] as const).filter(([id]) => !integ || id === 'gravado' || (id === 'clone' ? video.emCena : video.narrado)).map(([id, nome, dica]) => (
              <label key={id} className={`modo-video${videoModo === id ? ' ativo' : ''}`}>
                <input type="radio" name="videoModo" checked={videoModo === id} onChange={() => setVideoModo(id)} />
                <strong>{nome}</strong><small>{dica}</small>
              </label>
            ))}
          </div>
          {integ && !video.emCena && <ConviteIntegracao ids={['video']} empresaId={empresaId} comLink={comConfig}
            texto={video.narrado ? 'Quer o Reels com você em cena, comentando o fato? Ative em Integrações, no Estúdio de vídeo.' : 'Reels com você em cena ou narrado com a sua voz: ative em Integrações, no Estúdio de vídeo.'} />}
          {videoModo !== 'gravado' && <>
            <label className="campo">Link do fato comentado (matéria, decisão, publicação)
              <input className="selecao" type="url" placeholder="https://..." value={fonte.url} onChange={(e) => setFonte((f) => ({ ...f, url: e.target.value }))} />
              <small className="sub">O vídeo mostra o print da página original com o nome do veículo. Fotos de terceiros só entram se você enviar com licença em "Material desta produção".</small>
            </label>
            <div className="fonte-extra">
              <label className="campo">Veículo<input className="selecao" placeholder="Ex.: Conjur, STJ, g1" value={fonte.veiculo} onChange={(e) => setFonte((f) => ({ ...f, veiculo: e.target.value }))} /></label>
              <label className="campo">Data<input className="selecao" placeholder="05/12/2026" value={fonte.data} onChange={(e) => setFonte((f) => ({ ...f, data: e.target.value }))} /></label>
              <label className="campo" style={{ flex: 2 }}>Manchete (se o link não abrir)<input className="selecao" value={fonte.titulo} onChange={(e) => setFonte((f) => ({ ...f, titulo: e.target.value }))} /></label>
            </div>
          </>}
        </div>
      )}

      <div className="acoes">
        <button className="btn primario" disabled={enviando || total === 0 || !r.cta.trim()} title={!r.cta.trim() ? 'Escolha a chamada final' : undefined}>{enviando ? 'Enviando…' : quando === 'agendar' ? 'Agendar produção' : 'Gerar conteúdo'}</button>
        {erro && <span className="erro-msg">{erro}</span>}
      </div>
    </form>
  )
}

// Chamada final. Com artigo na produção, o padrão é levar a ele; sem artigo, o cliente escolhe.
const CHAMADAS = [
  { id: 'artigo', nome: 'Ler o artigo' },
  { id: 'palavra', nome: 'Comentar uma palavra' },
  { id: 'link', nome: 'Acessar um link' },
  { id: 'seguir', nome: 'Seguir o perfil' },
  { id: 'livre', nome: 'Texto livre' },
] as const
function Chamada({ temArtigo, aoMudar }: { temArtigo: boolean; aoMudar: (texto: string) => void }) {
  const [tipo, setTipo] = useState<string>(temArtigo ? 'artigo' : '')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  useEffect(() => { if (!temArtigo && tipo === 'artigo') setTipo(''); if (temArtigo && !tipo) setTipo('artigo') }, [temArtigo])
  useEffect(() => {
    aoMudar(
      tipo === 'artigo' ? 'Levar ao artigo publicado: convidar a ler na íntegra pelo link.'
      : tipo === 'palavra' ? (a.trim() ? `Comentar a palavra "${a.trim().toUpperCase()}"${b.trim() ? ` para receber ${b.trim()}` : ''}.` : '')
      : tipo === 'link' ? (a.trim() ? `Acessar o link ${a.trim()}${b.trim() ? ` (${b.trim()})` : ''}.` : '')
      : tipo === 'seguir' ? 'Seguir o perfil para receber os próximos conteúdos.'
      : tipo === 'livre' ? a.trim() : '')
  }, [tipo, a, b])
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="escolha-chips">
        {CHAMADAS.map((c) => (
          <button type="button" key={c.id} disabled={c.id === 'artigo' && !temArtigo} title={c.id === 'artigo' && !temArtigo ? 'Marque o artigo no Blog para usar esta chamada' : undefined}
            className={`chip-slide${tipo === c.id ? ' on' : ''}`} onClick={() => { setTipo(c.id); setA(''); setB('') }}>{c.nome}{c.id === 'artigo' && temArtigo ? ' (padrão)' : ''}</button>
        ))}
      </div>
      {tipo === 'palavra' && <div className="grade-2">
        <input type="text" required value={a} onChange={(e) => setA(e.target.value)} placeholder="Palavra. Ex.: GUIA" />
        <input type="text" value={b} onChange={(e) => setB(e.target.value)} placeholder="O que a pessoa recebe. Ex.: o checklist no direct" />
      </div>}
      {tipo === 'link' && <div className="grade-2">
        <input type="text" required value={a} onChange={(e) => setA(e.target.value)} placeholder="https://" />
        <input type="text" value={b} onChange={(e) => setB(e.target.value)} placeholder="O que tem no link. Ex.: agendar consulta" />
      </div>}
      {tipo === 'livre' && <input type="text" required value={a} onChange={(e) => setA(e.target.value)} placeholder="Ex.: chamar no WhatsApp para uma análise gratuita" />}
      {!tipo && <div className="dica" style={{ color: 'var(--vermelho-claro)' }}>Esta produção não tem artigo. Escolha a chamada final.</div>}
    </div>
  )
}
