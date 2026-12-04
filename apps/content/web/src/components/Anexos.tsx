import { useCallback, useEffect, useState } from 'react'
import { api, ErroApi } from '../api'
import { CampoTexto } from './Microfone'

export const PAPEIS_ANEXO = [
  { id: 'midia', nome: 'Mídias para usar', dica: 'Fotos e vídeos que devem entrar na peça ou no Reels', aceita: 'image/*,video/mp4,video/quicktime,video/webm' },
  { id: 'referencia', nome: 'Referências', dica: 'Posts, vídeos ou peças que mostram o estilo que você quer', aceita: 'image/*,.pdf,video/mp4,video/quicktime' },
  { id: 'instrucao', nome: 'Instruções e skills', dica: 'Briefing, roteiro ou skill (.md, .txt, PDF, Word)', aceita: '.md,.txt,.pdf,.docx' },
] as const
const NOME: Record<string, string> = { midia: 'Mídia', referencia: 'Referência', instrucao: 'Instrução' }
const tam = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

export async function enviarAnexos(producaoId: string, papel: string, arquivos: File[]) {
  const fd = new FormData()
  for (const f of arquivos) fd.append('arquivos', f)
  const r = await fetch(`/api/producoes/${producaoId}/anexos?papel=${papel}`, { method: 'POST', body: fd, credentials: 'same-origin' })
  const corpo = await r.json().catch(() => ({}))
  if (!r.ok) throw new ErroApi(r.status, corpo.erro ?? 'Não deu para enviar')
  return corpo.enviados as number
}

// Seletor de tipo + área de soltar arquivos. Usado na Nova produção (antes de criar) e na página da produção.
export function SoltarArquivos({ papel, setPapel, aoEscolher, ocupado }: {
  papel: string; setPapel: (p: string) => void; aoEscolher: (f: File[]) => void; ocupado?: boolean
}) {
  const p = PAPEIS_ANEXO.find((x) => x.id === papel)!
  return (
    <>
      <div className="marca-papeis">
        {PAPEIS_ANEXO.map((x) => <button key={x.id} type="button" className={`btn pequeno${papel === x.id ? ' ativo' : ''}`} onClick={() => setPapel(x.id)}>{x.nome}</button>)}
      </div>
      <label className={`marca-solta${ocupado ? ' ocupado' : ''}`}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); aoEscolher(Array.from(e.dataTransfer.files)) }}>
        <input type="file" multiple accept={p.aceita} hidden onChange={(e) => { aoEscolher(Array.from(e.target.files ?? [])); e.target.value = '' }} />
        <strong>{ocupado ? 'Enviando…' : `Enviar ${p.nome.toLowerCase()}`}</strong>
        <span>{p.dica}. Imagens até 5 MB, vídeos até 500 MB, documentos até 25 MB.</span>
      </label>
    </>
  )
}

type Anexo = { id: string; papel: string; nome: string; mime: string; tamanho: number; arquivo: string | null; trecho: string | null }

// Cartão na página da produção: o que foi enviado só para ela.
export default function AnexosProducao({ producaoId }: { producaoId: string }) {
  const [d, setD] = useState<{ instrucoes: string; anexos: Anexo[] } | null>(null)
  const [papel, setPapel] = useState('midia')
  const [instr, setInstr] = useState('')
  const [salvo, setSalvo] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState('')
  const [aberto, setAberto] = useState(false)

  const carregar = useCallback(() => api(`/api/producoes/${producaoId}/anexos`).then((x) => { setD(x); setInstr(x.instrucoes) }), [producaoId])
  useEffect(() => { carregar() }, [carregar])
  if (!d) return null

  const enviar = async (fs: File[]) => {
    if (!fs.length) return
    setOcupado(true); setMsg('')
    try { await enviarAnexos(producaoId, papel, fs); await carregar() } catch (x: any) { setMsg(x.message) } finally { setOcupado(false) }
  }
  const salvar = async () => { await api(`/api/producoes/${producaoId}/instrucoes`, { metodo: 'PATCH', corpo: { instrucoes: instr } }); setSalvo(true) }
  const apagar = async (id: string) => { await api(`/api/anexos/${id}`, { metodo: 'DELETE' }); carregar() }
  const qtd = d.anexos.length + (d.instrucoes ? 1 : 0)

  return (
    <div className="cartao peca identidade">
      <div className="peca-topo">
        <div className="titulo"><h2>Material desta produção</h2>{qtd > 0 && <span className="chip">{qtd} item(s)</span>}</div>
        <button className="btn pequeno" onClick={() => setAberto((v) => !v)}>{aberto ? 'Fechar' : qtd ? 'Ver e adicionar' : 'Adicionar'}</button>
      </div>
      {!aberto && <p className="sub" style={{ fontSize: 14 }}>Por padrão as peças seguem a identidade do cliente. Mídias, referências e instruções enviadas aqui valem só para esta produção e passam na frente do padrão. Depois de enviar, use Pedir ajuste ou Refazer na peça para aplicar.</p>}
      {aberto && <>
        <label className="campo">Instruções para esta produção
          <CampoTexto rows={4} valor={instr} aoMudar={(v) => { setInstr(v); setSalvo(false) }}
            placeholder="Ex.: Reels com cortes rápidos, abrir com o número de 20%, usar as fotos enviadas no slide 1 e 7, tom mais provocativo." />
        </label>
        <div className="acoes"><button className="btn pequeno" disabled={salvo} onClick={salvar}>{salvo ? 'Instruções salvas' : 'Salvar instruções'}</button></div>
        <SoltarArquivos papel={papel} setPapel={setPapel} aoEscolher={enviar} ocupado={ocupado} />
        {msg && <div className="erro-msg">{msg}</div>}
      </>}
      {d.anexos.length > 0 && (
        <div className="marca-lista">
          {d.anexos.map((a) => (
            <div key={a.id} className="marca-item">
              {a.arquivo && a.mime.startsWith('image/') ? <img src={a.arquivo} alt="" />
                : a.arquivo && a.mime.startsWith('video/') ? <video src={a.arquivo} muted preload="metadata" />
                : <div className="marca-doc">{a.mime === 'application/pdf' ? 'PDF' : 'TXT'}</div>}
              <div className="marca-nome"><span title={a.nome}>{a.nome}</span><small>{NOME[a.papel]} · {tam(a.tamanho)}</small></div>
              <button type="button" className="marca-x" title="Remover" onClick={() => apagar(a.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
