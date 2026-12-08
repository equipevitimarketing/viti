import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ErroApi } from '../api'
import { CampoTexto } from './Microfone'

type Material = { id: string; papel: string; nome: string; mime: string; tamanho: number; arquivo: string | null }
type Guia = {
  resumo: string; tomDeVoz: string; publico: string; estruturaDosTextos: string; vocabularioUsar: string[]; vocabularioEvitar: string[]
  frasesExemplo: string[]; estiloVisual: string; cores: { nome: string; hex: string }[]; corDestaque: string; fundoPreferido: string
  tipografia: string; regras: string[]; lacunas: string
}
type Dados = { podeEditar: boolean; materiais: Material[]; guia: { status: string; guia: Guia | null; erro: string | null; atualizadoEm: string } | null }

const PAPEIS: { id: string; nome: string; dica: string; aceita: string }[] = [
  { id: 'documento', nome: 'Documentos', dica: 'Manual da marca, apresentação, briefing (PDF, Word, TXT)', aceita: '.pdf,.docx,.txt,.md' },
  { id: 'logo', nome: 'Logo', dica: 'PNG com fundo transparente, versão para fundo escuro', aceita: '.png,.jpg,.jpeg,.webp' },
  { id: 'foto', nome: 'Fotos para os slides', dica: 'Equipe, espaço, produto. Escolhemos entre elas a cada peça', aceita: '.png,.jpg,.jpeg,.webp' },
  { id: 'referencia', nome: 'Peças de referência', dica: 'Posts e carrosséis que o cliente gosta, como imagem ou PDF', aceita: '.png,.jpg,.jpeg,.webp,.pdf' },
]
const NOME_PAPEL: Record<string, string> = { documento: 'Documento', logo: 'Logo', foto: 'Foto', referencia: 'Referência', texto: 'Texto' }
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

// Identidade da marca: materiais do cliente e o guia aprendido deles.
export default function Marca({ empresaId }: { empresaId: string }) {
  const [d, setD] = useState<Dados | null>(null)
  const [papel, setPapel] = useState('documento')
  const [msg, setMsg] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [nomeTexto, setNomeTexto] = useState('')
  const [texto, setTexto] = useState('')
  const arquivo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(() => api<Dados>(`/api/marca/${empresaId}`).then(setD), [empresaId])
  useEffect(() => { carregar() }, [carregar])
  const aprendendo = d?.guia?.status === 'aprendendo'
  useEffect(() => {
    if (!aprendendo) return
    const t = setInterval(carregar, 3000)
    return () => clearInterval(t)
  }, [aprendendo, carregar])

  if (!d) return null
  const p = PAPEIS.find((x) => x.id === papel)!

  const enviar = async (lista: FileList | null) => {
    if (!lista?.length) return
    setEnviando(true); setMsg('')
    try {
      const fd = new FormData()
      for (const f of Array.from(lista)) fd.append('arquivos', f)
      const r = await fetch(`/api/marca/${empresaId}/arquivos?papel=${papel}`, { method: 'POST', body: fd, credentials: 'same-origin' })
      const corpo = await r.json().catch(() => ({}))
      if (!r.ok) throw new ErroApi(r.status, corpo.erro ?? 'Não deu para enviar')
      setMsg(`${corpo.enviados} arquivo(s) enviado(s).`)
      await carregar()
    } catch (x: any) { setMsg(x.message) } finally { setEnviando(false); if (arquivo.current) arquivo.current.value = '' }
  }

  const adicionarTexto = async () => {
    setMsg('')
    try { await api(`/api/marca/${empresaId}/textos`, { corpo: { nome: nomeTexto || 'Texto do cliente', texto } }); setTexto(''); setNomeTexto(''); await carregar() }
    catch (x: any) { setMsg(x.message) }
  }
  const apagar = async (id: string) => { await api(`/api/marca/materiais/${id}`, { metodo: 'DELETE' }); carregar() }
  const aprender = async () => {
    setMsg('')
    try { await api(`/api/marca/${empresaId}/aprender`, { metodo: 'POST', corpo: {} }); carregar() } catch (x: any) { setMsg(x.message) }
  }

  const g = d.guia?.guia
  return (
    <div className="cartao peca identidade">
      <div className="peca-topo">
        <div className="titulo"><h2>Identidade da marca</h2>
          {d.guia && <span className={`chip ${d.guia.status === 'pronto' ? 'aprovada' : d.guia.status === 'erro' ? 'erro' : 'gerando'}`}>
            {d.guia.status === 'pronto' ? 'Aprendida' : d.guia.status === 'erro' ? 'Erro' : 'Aprendendo…'}</span>}
        </div>
        {d.podeEditar && <button className="btn pequeno primario" disabled={aprendendo || !d.materiais.length} onClick={aprender}>
          {g ? 'Aprender de novo' : 'Aprender com os materiais'}</button>}
      </div>
      <p className="sub" style={{ fontSize: 14 }}>Envie o manual da marca, o logo, fotos, peças que o cliente gosta e textos escritos por ele. A plataforma estuda tudo e passa a escrever e montar as peças no padrão do cliente: tom, palavras, cores, logo e fotos.</p>

      {d.podeEditar && (
        <div className="marca-envio">
          <div className="marca-papeis">
            {PAPEIS.map((x) => <button key={x.id} type="button" className={`btn pequeno${papel === x.id ? ' ativo' : ''}`} onClick={() => setPapel(x.id)}>{x.nome}</button>)}
          </div>
          <label className={`marca-solta${enviando ? ' ocupado' : ''}`}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); enviar(e.dataTransfer.files) }}>
            <input ref={arquivo} type="file" multiple accept={p.aceita} onChange={(e) => enviar(e.target.files)} hidden />
            <strong>{enviando ? 'Enviando…' : `Enviar ${p.nome.toLowerCase()}`}</strong>
            <span>{p.dica}. Clique ou arraste aqui. Imagens até 5 MB, arquivos até 25 MB.</span>
          </label>
          <div className="marca-texto">
            <input type="text" placeholder="Nome do texto (ex.: post que performou bem, sobre nós do site)" value={nomeTexto} onChange={(e) => setNomeTexto(e.target.value)} />
            <CampoTexto rows={3} valor={texto} aoMudar={setTexto} placeholder="Cole aqui textos do cliente: posts, e-mails, página Sobre, roteiro de vídeo…" />
            <div className="acoes"><button type="button" className="btn pequeno" disabled={texto.trim().length < 10} onClick={adicionarTexto}>Adicionar texto</button></div>
          </div>
          {msg && <div className="rotulo">{msg}</div>}
        </div>
      )}

      {d.materiais.length > 0 ? (
        <div className="marca-lista">
          {d.materiais.map((m) => (
            <div key={m.id} className="marca-item">
              {m.arquivo && m.mime.startsWith('image/')
                ? <img src={m.arquivo} alt="" />
                : <div className="marca-doc">{m.mime === 'application/pdf' ? 'PDF' : m.papel === 'texto' ? 'TXT' : 'DOC'}</div>}
              <div className="marca-nome"><span title={m.nome}>{m.nome}</span><small>{NOME_PAPEL[m.papel]} · {kb(m.tamanho)}</small></div>
              {d.podeEditar && <button type="button" className="marca-x" title="Remover" onClick={() => apagar(m.id)}>×</button>}
            </div>
          ))}
        </div>
      ) : <p className="sub" style={{ fontSize: 14 }}>Nenhum material enviado ainda.</p>}

      {d.guia?.status === 'erro' && <div className="erro-msg">{d.guia.erro}</div>}
      {aprendendo && <div className="carregando">Estudando os materiais. Leva de 1 a 3 minutos.</div>}
      {g && !aprendendo && (
        <div className="guia">
          <div className="rotulo">O que aprendemos da marca</div>
          <p><strong>{g.resumo}</strong></p>
          <div className="guia-grade">
            <div><div className="rotulo">Tom de voz</div><p>{g.tomDeVoz}</p></div>
            <div><div className="rotulo">Público</div><p>{g.publico}</p></div>
            <div><div className="rotulo">Estrutura dos textos</div><p>{g.estruturaDosTextos}</p></div>
            <div><div className="rotulo">Estilo visual</div><p>{g.estiloVisual}</p><p className="sub" style={{ fontSize: 13 }}>Tipografia: {g.tipografia} · Fundo: {g.fundoPreferido}</p></div>
          </div>
          {g.cores.length > 0 && <div className="cores">{g.cores.map((c) => (
            <span key={c.hex + c.nome} className="cor"><i style={{ background: c.hex, outline: c.hex.toLowerCase() === g.corDestaque.toLowerCase() ? '2px solid var(--texto)' : undefined }} />{c.nome} <small>{c.hex}</small></span>
          ))}</div>}
          <div className="guia-grade">
            {g.vocabularioUsar.length > 0 && <div><div className="rotulo">Usa</div><p>{g.vocabularioUsar.join(' · ')}</p></div>}
            {g.vocabularioEvitar.length > 0 && <div><div className="rotulo">Evita</div><p>{g.vocabularioEvitar.join(' · ')}</p></div>}
          </div>
          {g.frasesExemplo.length > 0 && <><div className="rotulo">Frases da marca</div><ul>{g.frasesExemplo.map((f) => <li key={f}>“{f}”</li>)}</ul></>}
          {g.regras.length > 0 && <><div className="rotulo">Regras</div><ul>{g.regras.map((r) => <li key={r}>{r}</li>)}</ul></>}
          {g.lacunas && <p className="sub" style={{ fontSize: 13 }}>Faltou no material: {g.lacunas}</p>}
        </div>
      )}
    </div>
  )
}
