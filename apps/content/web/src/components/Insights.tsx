import { useCallback, useEffect, useState } from 'react'
import { api, ErroApi } from '../api'

type Item = { id: string; papel: string; nome: string; mime: string; tamanho: number; arquivo: string | null; trecho: string | null }
const MAX_VIDEO_S = 90
const tam = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

async function postar(pecaId: string, fd: FormData) {
  const r = await fetch(`/api/pecas/${pecaId}/anexos`, { method: 'POST', body: fd, credentials: 'same-origin' })
  const c = await r.json().catch(() => ({}))
  if (!r.ok) throw new ErroApi(r.status, c.erro ?? 'Não deu para enviar')
}

// Lê a duração e tira 4 quadros do vídeo no navegador, para a produção "ver" o insight sem processar o vídeo inteiro.
function quadrosDoVideo(f: File): Promise<{ duracao: number; quadros: Blob[] }> {
  return new Promise((ok) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(f)
    v.muted = true; v.preload = 'auto'; v.src = url
    // Navegador que não lê o formato (ex.: HEVC do iPhone em alguns PCs): envia o vídeo sem quadros, o servidor aceita igual.
    const desiste = () => { URL.revokeObjectURL(url); ok({ duracao: NaN, quadros: [] }) }
    v.onerror = desiste
    const relogio = setTimeout(desiste, 15000)
    v.onloadedmetadata = async () => {
      let duracao = v.duration
      // Alguns WebM gravados no navegador chegam sem duração: pular para o fim revela.
      if (duracao === Infinity) { await new Promise<void>((r) => { v.onseeked = () => r(); v.currentTime = 1e7 }); duracao = v.duration }
      if (!isFinite(duracao) || duracao > MAX_VIDEO_S || !v.videoWidth) { clearTimeout(relogio); URL.revokeObjectURL(url); return ok({ duracao, quadros: [] }) }
      const c = document.createElement('canvas')
      const escala = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight))
      c.width = Math.round(v.videoWidth * escala); c.height = Math.round(v.videoHeight * escala)
      const quadros: Blob[] = []
      for (const t of [0.1, 0.35, 0.6, 0.85]) {
        await new Promise<void>((r) => { v.onseeked = () => r(); v.currentTime = duracao * t })
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
        const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82))
        if (b) quadros.push(b)
      }
      clearTimeout(relogio); URL.revokeObjectURL(url)
      ok({ duracao, quadros })
    }
  })
}

// Material de aprendizado só desta peça: imagens, textos e vídeos curtos de insight. Máximo 15.
export default function InsightsPeca({ pecaId }: { pecaId: string }) {
  const [d, setD] = useState<{ limite: number; anexos: Item[] } | null>(null)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [msg, setMsg] = useState('')

  const carregar = useCallback(() => api(`/api/pecas/${pecaId}/anexos`).then(setD), [pecaId])
  useEffect(() => { carregar() }, [carregar])
  if (!d) return null

  const itens = d.anexos.filter((a) => a.papel !== 'quadro')
  const quadros = (nome: string) => d.anexos.filter((a) => a.papel === 'quadro' && a.nome.startsWith(`${nome} · `)).length
  const restam = d.limite - itens.length

  const enviar = async (lista: File[]) => {
    if (!lista.length) return
    setMsg('')
    if (lista.length > restam) { setMsg(`Cabem só mais ${restam} material(is) nesta peça (máximo ${d.limite}).`); return }
    try {
      for (const f of lista) {
        if (f.type.startsWith('video/')) {
          setOcupado(`Lendo ${f.name}…`)
          const { duracao, quadros } = await quadrosDoVideo(f)
          if (duracao > MAX_VIDEO_S) { setMsg(`${f.name} tem ${Math.round(duracao)} s. Use vídeos de insight de até ${MAX_VIDEO_S} s.`); continue }
          setOcupado(`Enviando ${f.name}…`)
          const fd = new FormData(); fd.append('arquivos', f); await postar(pecaId, fd)
          if (quadros.length) {
            const fq = new FormData(); fq.append('quadroDe', f.name)
            quadros.forEach((b, i) => fq.append('arquivos', b, `quadro-${i + 1}.jpg`))
            await postar(pecaId, fq)
          }
        } else {
          setOcupado(`Enviando ${f.name}…`)
          const fd = new FormData(); fd.append('arquivos', f); await postar(pecaId, fd)
        }
      }
    } catch (x: any) { setMsg(x.message) } finally { setOcupado(''); carregar() }
  }
  const addTexto = async () => {
    setMsg('')
    try { await api(`/api/pecas/${pecaId}/anexos`, { corpo: { texto } }); setTexto(''); carregar() } catch (x: any) { setMsg(x.message) }
  }
  const apagar = async (id: string) => { await api(`/api/anexos/${id}`, { metodo: 'DELETE' }); carregar() }

  return (
    <div className="insights">
      <div className="insights-cab">
        <div><div className="rotulo">Material de aprendizado desta peça</div>
          <p className="sub" style={{ fontSize: 13, margin: '4px 0 0' }}>Imagens, textos e vídeos curtos (até {MAX_VIDEO_S} s, 100 MB) que mostram o que você quer. Valem só para esta peça.</p></div>
        <span className={`chip${restam === 0 ? ' erro' : ''}`}>{itens.length} de {d.limite}</span>
      </div>
      {restam > 0 && <>
        <label className={`marca-solta${ocupado ? ' ocupado' : ''}`}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); enviar(Array.from(e.dataTransfer.files)) }}>
          <input type="file" multiple accept="image/*,video/mp4,video/quicktime,video/webm,.txt,.md,.pdf,.docx" hidden onChange={(e) => { enviar(Array.from(e.target.files ?? [])); e.target.value = '' }} />
          <strong>{ocupado || 'Enviar imagens, vídeos ou documentos'}</strong>
          <span>Arraste aqui ou clique. Faltam {restam}.</span>
        </label>
        <div className="marca-texto">
          <textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ou cole um texto de referência: uma legenda que funcionou, um trecho do roteiro, um insight do cliente…" />
          <div className="acoes"><button type="button" className="btn pequeno" disabled={texto.trim().length < 3} onClick={addTexto}>Adicionar texto</button></div>
        </div>
      </>}
      {msg && <div className="erro-msg">{msg}</div>}
      {itens.length > 0 && (
        <div className="marca-lista">
          {itens.map((a) => (
            <div key={a.id} className="marca-item">
              {a.arquivo && a.mime.startsWith('image/') ? <img src={a.arquivo} alt="" />
                : a.arquivo && a.mime.startsWith('video/') ? <video src={a.arquivo} muted preload="metadata" />
                : <div className="marca-doc" title={a.trecho ?? ''}>{a.mime === 'application/pdf' ? 'PDF' : 'TEXTO'}</div>}
              <div className="marca-nome"><span title={a.nome}>{a.nome}</span>
                <small>{a.mime.startsWith('video/') ? `Vídeo · ${quadros(a.nome)} quadros` : tam(a.tamanho)}</small></div>
              <button type="button" className="marca-x" title="Remover" onClick={() => apagar(a.id)}>×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
