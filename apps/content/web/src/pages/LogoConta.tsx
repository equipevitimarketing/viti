import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { AvatarConta } from '../components/MenuLateral'
import { confirmar } from '../components/Confirmar'

const LADO_MAX = 512

// Reduz a imagem no próprio navegador (até 512 px no lado maior) e devolve um data URL leve.
// WebP mantém a transparência; o navegador que não gera WebP cai para PNG.
async function otimizar(arquivo: File): Promise<string> {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => falha(new Error('Não consegui abrir esta imagem')); i.src = url })
    const w0 = img.naturalWidth || LADO_MAX, h0 = img.naturalHeight || LADO_MAX
    const escala = Math.min(1, LADO_MAX / Math.max(w0, h0))
    const tela = document.createElement('canvas')
    tela.width = Math.max(1, Math.round(w0 * escala)); tela.height = Math.max(1, Math.round(h0 * escala))
    const ctx = tela.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, tela.width, tela.height)
    const webp = tela.toDataURL('image/webp', 0.9)
    return webp.startsWith('data:image/webp') ? webp : tela.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}

// Logo da conta: aparece no topo do menu, no perfil da conta e no celular. Dono e equipe admin+ trocam.
export default function LogoConta({ empresaId, aoMudar }: { empresaId: string; aoMudar: (x: { logo: string | null }) => void }) {
  const [nome, setNome] = useState('')
  const [atual, setAtual] = useState<string | null>(null)
  const [novo, setNovo] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [arrastando, setArrastando] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => { api<{ nome: string; logo: string | null }>(`/api/empresas/${empresaId}`).then((e) => { setNome(e.nome); setAtual(e.logo) }) }, [empresaId])

  const escolher = async (f: File | undefined) => {
    setMsg(null)
    if (!f) return
    if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(f.type)) return setMsg({ ok: false, texto: 'Use uma imagem PNG, JPG, WebP ou SVG.' })
    if (f.size > 10 * 1024 * 1024) return setMsg({ ok: false, texto: 'A imagem passa de 10 MB. Escolha uma menor.' })
    try { setNovo(await otimizar(f)) } catch (x: any) { setMsg({ ok: false, texto: x.message }) }
  }
  const gravar = async (logo: string | null) => {
    setOcupado(true); setMsg(null)
    try {
      await api(`/api/empresas/${empresaId}`, { metodo: 'PATCH', corpo: { logo } })
      setAtual(logo); setNovo(null); aoMudar({ logo })
      setMsg({ ok: true, texto: logo ? 'Logo atualizado. Já aparece no menu.' : 'Logo removido. O menu volta a mostrar as iniciais.' })
    } catch (x: any) { setMsg({ ok: false, texto: x.message }) }
    setOcupado(false)
  }
  const remover = async () => {
    if (await confirmar({ eyebrow: 'Logo da conta', titulo: 'Remover o logo?', topicos: ['O menu passa a mostrar as iniciais da empresa.', 'Dá para enviar outro logo a qualquer momento.'], botao: 'Remover logo', tom: 'perigo' })) gravar(null)
  }

  const mostrado = novo ?? atual
  return (
    <>
      <div className="topo"><div><div className="eyebrow">Conta</div><h1>Logo da conta</h1>
        <p className="sub">O logo identifica a sua empresa no menu e no perfil da conta. Prefira fundo transparente e formato quadrado.</p></div></div>

      <section className="cartao bloco-form">
        <div className="logo-conta">
          <div
            className={`logo-solta${arrastando ? ' arrastando' : ''}`} role="button" tabIndex={0}
            onClick={() => entrada.current?.click()} onKeyDown={(x) => { if (x.key === 'Enter' || x.key === ' ') { x.preventDefault(); entrada.current?.click() } }}
            onDragOver={(x) => { x.preventDefault(); setArrastando(true) }} onDragLeave={() => setArrastando(false)}
            onDrop={(x) => { x.preventDefault(); setArrastando(false); escolher(x.dataTransfer.files[0]) }}>
            {mostrado ? <img src={mostrado} alt="Prévia do logo" /> : <span className="logo-vazio">Sem logo</span>}
            <strong>{mostrado ? 'Clique ou arraste para trocar' : 'Clique ou arraste o logo aqui'}</strong>
            <small>PNG, JPG, WebP ou SVG, até 10 MB. Reduzimos para 512 px.</small>
            <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(x) => { escolher(x.target.files?.[0]); x.target.value = '' }} />
          </div>

          <div className="logo-previas">
            <div className="rotulo">Prévia</div>
            <div className="previa-menu escuro"><AvatarConta nome={nome} logo={mostrado} /><div><strong>{nome}</strong><span>Menu no tema escuro</span></div></div>
            <div className="previa-menu claro"><AvatarConta nome={nome} logo={mostrado} /><div><strong>{nome}</strong><span>Menu no tema claro</span></div></div>
            <div className="previa-tamanhos"><AvatarConta nome={nome} logo={mostrado} tamanho={64} /><AvatarConta nome={nome} logo={mostrado} tamanho={36} /><AvatarConta nome={nome} logo={mostrado} tamanho={24} /></div>
          </div>
        </div>

        <div className="acoes">
          {novo && <><button type="button" className="btn primario" disabled={ocupado} onClick={() => gravar(novo)}>{ocupado ? 'Salvando…' : 'Salvar novo logo'}</button>
            <button type="button" className="btn" disabled={ocupado} onClick={() => { setNovo(null); setMsg(null) }}>Descartar</button></>}
          {!novo && atual && <button type="button" className="btn perigo pequeno" disabled={ocupado} onClick={remover}>Remover logo</button>}
          {msg && <span className={msg.ok ? 'rotulo' : 'erro-msg'} role="status">{msg.texto}</span>}
        </div>
      </section>
    </>
  )
}
