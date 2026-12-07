import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { toJpeg } from 'html-to-image'
import { Slide, type DadosSlide, type MarcaSlide, type ModeloCarrossel } from './Slide'

// Desenha cada slide em 1080x1350 fora da tela e devolve JPEGs prontos para a rede.
export async function slidesEmJpeg(slides: DadosSlide[], marca?: MarcaSlide, modelo?: ModeloCarrossel): Promise<Blob[]> {
  const palco = document.createElement('div')
  palco.style.cssText = 'position:fixed;left:-20000px;top:0;width:1080px;pointer-events:none'
  document.body.appendChild(palco)
  const raiz = createRoot(palco)
  try {
    flushSync(() => raiz.render(<div>{slides.map((s, i) => <Slide key={i} s={s} i={i} total={slides.length} largura={1080} marca={marca} modelo={modelo} />)}</div>))
    await document.fonts.ready
    // Espera logo e fotos (inclusive fundos em CSS) carregarem.
    const urls = new Set<string>()
    palco.querySelectorAll('img').forEach((im) => urls.add(im.src))
    palco.querySelectorAll<HTMLElement>('.ph, .tw-foto, .tw-cartao, .ec-foto, .ec-quadro').forEach((el) => { const m = el.style.backgroundImage.match(/url\("?(.*?)"?\)/); if (m) urls.add(new URL(m[1], location.href).href) })
    await Promise.all([...urls].map((u) => new Promise((ok) => { const im = new Image(); im.onload = im.onerror = ok; im.src = u })))
    const molduras = Array.from(palco.querySelectorAll<HTMLElement>('.sv-moldura'))
    const blobs: Blob[] = []
    for (const m of molduras) {
      const opcoes = { width: 1080, height: 1350, pixelRatio: 1, quality: 0.92, backgroundColor: '#0e0f13', style: { borderRadius: '0', boxShadow: 'none' } }
      await toJpeg(m, opcoes) // a primeira passada aquece fontes e imagens embutidas
      const url = await toJpeg(m, opcoes)
      blobs.push(dataUrlParaBlob(url))
    }
    return blobs
  } finally {
    raiz.unmount(); palco.remove()
  }
}

// Sem fetch(data:), que a política de segurança da página bloqueia.
function dataUrlParaBlob(url: string) {
  const [cab, dados] = url.split(',')
  const bin = atob(dados)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: cab.match(/data:(.*?);/)?.[1] ?? 'image/jpeg' })
}
