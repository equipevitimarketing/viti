import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { toJpeg } from 'html-to-image'
import type { Producao } from '../api'

// Capa do artigo (1200x630, o tamanho que Google, WhatsApp e LinkedIn usam na prévia do link):
// fundo escuro da marca, barra na cor de destaque, título grande e logo.
function Capa({ titulo, marca, site }: { titulo: string; marca?: Producao['marca']; site: string }) {
  const cor = marca?.cor ?? '#E8112B'
  const fundo = marca?.escuro ?? '#0e0f13'
  const tam = titulo.length > 90 ? 52 : titulo.length > 60 ? 60 : 70
  return (
    <div className="capa-artigo" style={{ width: 1200, height: 630, background: fundo, color: '#fff', position: 'relative', overflow: 'hidden',
      fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif", display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 88px', boxSizing: 'border-box' }}>
      <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(900px 500px at 100% 0%, ${cor}33, transparent 60%)` }} />
      <div style={{ position: 'relative', width: 72, height: 6, background: cor, borderRadius: 3, marginBottom: 32 }} />
      <div style={{ position: 'relative', fontSize: tam, lineHeight: 1.08, fontWeight: 700, letterSpacing: '-0.02em', maxWidth: 1000 }}>{titulo}</div>
      <div style={{ position: 'absolute', left: 88, right: 88, bottom: 48, display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 22, color: 'rgba(255,255,255,.7)' }}>
        {marca?.logo ? <img src={marca.logo} alt="" style={{ height: 44, maxWidth: 260, objectFit: 'contain' }} /> : <span />}
        <span>{site}</span>
      </div>
    </div>
  )
}

export async function capaEmJpeg(titulo: string, marca: Producao['marca'], site: string): Promise<Blob> {
  const palco = document.createElement('div')
  palco.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;pointer-events:none'
  document.body.appendChild(palco)
  const raiz = createRoot(palco)
  try {
    flushSync(() => raiz.render(<Capa titulo={titulo} marca={marca} site={site} />))
    await document.fonts.ready
    await Promise.all([...palco.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((ok) => { im.onload = im.onerror = ok }))))
    const el = palco.firstElementChild as HTMLElement
    const opcoes = { width: 1200, height: 630, pixelRatio: 1, quality: 0.9 }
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
