import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { toJpeg } from 'html-to-image'
import type { Producao } from '../api'

// Capa do artigo (1200x630, o tamanho da prévia do link no Google, WhatsApp e LinkedIn), na identidade do cliente:
// fundo escuro em degradê da marca, foto do banco do cliente à direita, filetes finos e quadrante na cor de destaque,
// título grande em peso 600 e logo em branco. Nada de texto pequeno.
function Capa({ titulo, marca, site, rotulo, semente }: { titulo: string; marca?: Producao['marca']; site: string; rotulo: string; semente: number }) {
  const cor = marca?.cor ?? '#E8112B'
  const escuro = marca?.escuro ?? '#1B1D23'
  const fotos = marca?.fotos ?? []
  const foto = fotos.length ? fotos[semente % fotos.length] : null
  const largTitulo = foto ? 570 : 960
  const tam = titulo.length > 95 ? 44 : titulo.length > 70 ? 50 : titulo.length > 45 ? 58 : 66
  const linha = 'rgba(255,255,255,.16)'
  return (
    <div style={{ width: 1200, height: 630, position: 'relative', overflow: 'hidden', color: '#fff', boxSizing: 'border-box',
      fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif", background: `linear-gradient(135deg, ${escuro} 0%, #060708 78%)` }}>
      {foto && <>
        <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 720, backgroundImage: `url("${foto}")`, backgroundSize: 'cover', backgroundPosition: 'center',
          WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,.55) 26%, #000 55%)', maskImage: 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,.55) 26%, #000 55%)' }} />
        <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 720, background: `linear-gradient(0deg, rgba(6,7,8,.55), transparent 40%), linear-gradient(200deg, ${cor}26, transparent 55%)` }} />
      </>}
      {/* luz da cor da marca no canto */}
      <div style={{ position: 'absolute', left: -220, bottom: -260, width: 620, height: 620, borderRadius: '50%', background: `radial-gradient(circle, ${cor}40, transparent 65%)` }} />
      {/* arcos finos e quadrante, como no padrão editorial */}
      <div style={{ position: 'absolute', left: -150, bottom: -150, width: 300, height: 300, borderRadius: '50%', border: `1.5px solid ${linha}` }} />
      <div style={{ position: 'absolute', left: -230, bottom: -230, width: 460, height: 460, borderRadius: '50%', border: `1.5px solid rgba(255,255,255,.08)` }} />
      <div style={{ position: 'absolute', left: 0, bottom: 0, width: 96, height: 96, background: cor, borderTopRightRadius: 96 }} />
      {/* filete superior com segmento na cor */}
      <div style={{ position: 'absolute', left: 80, right: 80, top: 64, height: 1.5, background: linha }} />
      <div style={{ position: 'absolute', left: 80, top: 63, width: 120, height: 3, background: cor }} />
      <div style={{ position: 'absolute', left: 80, top: 92, fontSize: 20, fontWeight: 600, letterSpacing: '.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,.72)' }}>{rotulo}</div>
      <div style={{ position: 'absolute', left: 80, top: 150, bottom: 140, width: largTitulo, display: 'flex', alignItems: 'center' }}>
        <div style={{ fontSize: tam, lineHeight: 1.12, fontWeight: 600, letterSpacing: '-0.02em' }}>{titulo}</div>
      </div>
      <div style={{ position: 'absolute', left: 140, right: 80, bottom: 54, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {marca?.logo
          ? <img src={marca.logo} alt="" style={{ height: 40, maxWidth: 240, objectFit: 'contain', objectPosition: 'left center', filter: 'brightness(0) invert(1)' }} />
          : <span style={{ fontSize: 22, fontWeight: 600 }}>{site}</span>}
        {marca?.logo && site && <span style={{ fontSize: 20, fontWeight: 500, color: 'rgba(255,255,255,.8)', textShadow: '0 1px 12px rgba(0,0,0,.6)' }}>{site}</span>}
      </div>
    </div>
  )
}

export async function capaEmJpeg(titulo: string, marca: Producao['marca'], site: string, rotulo = 'Artigo'): Promise<Blob> {
  const semente = [...titulo].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7)
  const palco = document.createElement('div')
  palco.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;pointer-events:none'
  document.body.appendChild(palco)
  const raiz = createRoot(palco)
  try {
    flushSync(() => raiz.render(<Capa titulo={titulo} marca={marca} site={site} rotulo={rotulo} semente={semente} />))
    await document.fonts.ready
    const urls = [...palco.querySelectorAll('img')].map((im) => im.src)
    palco.querySelectorAll<HTMLElement>('div').forEach((el) => { const m = el.style.backgroundImage.match(/url\("?(.*?)"?\)/); if (m) urls.push(new URL(m[1], location.href).href) })
    await Promise.all(urls.map((u) => new Promise((ok) => { const im = new Image(); im.onload = im.onerror = ok; im.src = u })))
    const el = palco.firstElementChild as HTMLElement
    const opcoes = { width: 1200, height: 630, pixelRatio: 1, quality: 0.92, backgroundColor: '#060708' }
    await toJpeg(el, opcoes)
    const url = await toJpeg(el, opcoes)
    const [cab, dados] = url.split(',')
    const bin = atob(dados)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: cab.match(/data:(.*?);/)?.[1] ?? 'image/jpeg' })
  } finally {
    raiz.unmount(); palco.remove()
  }
}

export const rotuloCapa = (p: Producao) => [p.empresa?.nome, 'Artigo'].filter(Boolean).join(' · ')

// Prévia da capa no cartão do artigo, com botão para baixar o JPEG.
export function CapaPrevia({ producao, titulo, slug }: { producao: Producao; titulo: string; slug: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true; let atual: string | null = null
    capaEmJpeg(titulo, producao.marca, '', rotuloCapa(producao))
      .then((b) => { if (!vivo) return; atual = URL.createObjectURL(b); setUrl(atual) })
      .catch(() => vivo && setErro(true))
    return () => { vivo = false; if (atual) URL.revokeObjectURL(atual) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [titulo, JSON.stringify(producao.marca), producao.empresa?.nome])
  if (erro) return null
  return (
    <figure className="capa-previa">
      {url ? <img src={url} alt={`Capa: ${titulo}`} width={1200} height={630} /> : <div className="capa-carregando">Montando a capa…</div>}
      <figcaption>
        <span>Capa e imagem de compartilhamento · 1200 × 630</span>
        {url && <a className="btn pequeno" href={url} download={`${slug || 'artigo'}-capa.jpg`}>Baixar capa</a>}
      </figcaption>
    </figure>
  )
}
