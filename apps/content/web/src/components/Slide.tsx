import './slide.css'
import { Elemento, Arcos, temElemento, type ElementoSlide } from './Elementos'

export type DadosSlide = {
  layout: 'capa' | 'afirmacao' | 'lista' | 'numero' | 'comparacao' | 'cta'
  eyebrow: string; titulo: string; texto: string; itens: string[]; numero: string; foto: string
  destaque?: string; alinhamento?: 'topo' | 'centro' | 'base'; tamanhoTitulo?: 'padrao' | 'grande'; fundo?: 'escuro' | 'vinho' | 'claro'
  realce?: string; prova?: string; elemento?: ElementoSlide
  // Crédito da foto da capa quando a licença exige (ex. pessoa pública com foto do Wikimedia Commons).
  credito?: string
}
export type ModeloCarrossel = 'editorial' | 'tweet' | 'escuro'
export type PerfilSlide = { modelo?: string; nome: string; arroba: string; verificado: boolean; foto: string | null }
// Cor e logo do cliente (do guia de marca); sem elas, o padrão Viti.
export type MarcaSlide = { cor: string | null; logo: string | null; claro?: string | null; escuro?: string | null; perfil?: PerfilSlide }

const urlFoto = (foto: string) =>
  !foto || foto === 'nenhuma' ? null : foto.startsWith('a-') ? `/api/anexos/${foto.slice(2)}/arquivo` : foto.startsWith('m-') ? `/api/marca/materiais/${foto.slice(2)}/arquivo` : `/fotos/${foto}.jpg`

// Título com o trecho de realce na cor da marca.
function ComRealce({ texto, realce }: { texto: string; realce?: string }) {
  const k = realce ? texto.toLowerCase().indexOf(realce.toLowerCase()) : -1
  if (!realce || k < 0) return <>{texto}</>
  return <>{texto.slice(0, k)}<em className="rc">{texto.slice(k, k + realce.length)}</em>{texto.slice(k + realce.length)}</>
}

const Verificado = () => <svg className="selo" viewBox="0 0 24 24" aria-hidden><path fill="#1d9bf0" d="M22.5 12.5c0-1.58-.88-2.95-2.15-3.6.15-.44.23-.91.23-1.4 0-2.21-1.71-3.99-3.82-3.99-.47 0-.92.08-1.34.25C14.81 2.48 13.5 1.6 12 1.6s-2.81.88-3.42 2.16c-.42-.17-.87-.25-1.34-.25-2.11 0-3.82 1.78-3.82 3.99 0 .49.08.96.23 1.4C2.38 9.55 1.5 10.92 1.5 12.5c0 1.5.8 2.8 1.98 3.48-.02.17-.03.34-.03.52 0 2.21 1.71 4 3.82 4 .47 0 .92-.09 1.34-.25.61 1.27 1.92 2.15 3.42 2.15s2.81-.88 3.42-2.15c.42.16.87.25 1.34.25 2.11 0 3.82-1.79 3.82-4 0-.18-.01-.35-.03-.52 1.17-.68 1.98-1.98 1.98-3.48z"/><path fill="#fff" d="M10.6 16.2 7 12.7l1.4-1.4 2.2 2.1 5-5.1 1.4 1.4z"/></svg>

function Cabecalho({ p, claro }: { p: PerfilSlide; claro?: boolean }) {
  return (
    <div className={`tw-cab${claro ? ' claro' : ''}`}>
      <span className="tw-av">{p.foto ? <img src={p.foto} alt="" /> : <b>{p.nome.charAt(0)}</b>}</span>
      <div><strong>{p.nome}{p.verificado && <Verificado />}</strong>{p.arroba && <span>@{p.arroba}</span>}</div>
    </div>
  )
}

export function Slide({ s, i, total, largura = 260, marca, modelo = 'editorial' }: { s: DadosSlide; i: number; total: number; largura?: number; marca?: MarcaSlide; modelo?: ModeloCarrossel }) {
  if (modelo === 'tweet') return <SlideTweet s={s} i={i} total={total} largura={largura} marca={marca} />
  if (modelo === 'escuro') return <SlideEscuro s={s} i={i} total={total} largura={largura} marca={marca} />
  const escala = largura / 1080
  const foto = urlFoto(s.foto)
  // Peças antigas não têm fundo/alinhamento: usa o padrão de cada layout.
  const fundo = s.fundo ?? (s.layout === 'cta' ? 'vinho' : 'claro')
  const el = !foto && temElemento(s.elemento)
  const alinhamento = s.alinhamento ?? (s.layout === 'capa' || s.layout === 'cta' ? 'base' : 'centro')
  const [antes, depois] = [s.itens.filter((_, k) => k % 2 === 0), s.itens.filter((_, k) => k % 2 === 1)]
  const cor = marca?.cor ?? '#E8112B'
  const logo = marca?.logo ?? '/marca/logo-viti-fundo-escuro.png'
  const Titulo = s.layout === 'capa' ? 'h1' : 'h2'

  return (
    <div className="sv-moldura" style={{ width: largura, height: 1350 * escala }}>
      <div className={`sv f-${fundo}${s.tamanhoTitulo === 'grande' ? ' grande' : ''}`} style={{ ...estilo(escala, marca), ['--cor' as string]: cor }}>
        {foto && <div className={`ph${s.layout === 'cta' ? ' top' : ''}`} style={{ backgroundImage: `url(${foto})` }} />}
        {!foto && <><div className="arco b" /><div className="arco" /></>}
        {!foto && !el && s.layout !== 'capa' && s.layout !== 'cta' && <div className="marca-dagua">{String(i + 1).padStart(2, '0')}</div>}
        <div className="in">
          <div className="eb"><i />{s.eyebrow}</div>
          <div className={`corpo a-${alinhamento}`}>
            {s.layout === 'cta' && foto && <div style={{ height: 380, flex: 'none' }} />}
            <Titulo><ComRealce texto={s.titulo} realce={s.realce} /></Titulo>
            {s.layout === 'numero' && <div className="n">{s.numero}</div>}
            {s.texto && <p className="sub">{s.texto}</p>}
            {el && <Elemento tipo={s.elemento} itens={s.itens} numero={s.numero} />}
            {s.layout === 'lista' && !el && (
              <div className="rows">{s.itens.map((it, k) => <div className="row" key={k}><b>{String(k + 1).padStart(2, '0')}</b>{it}</div>)}</div>
            )}
            {s.layout === 'comparacao' && !el && (
              <div className="vs">
                <div><h3>Antes</h3>{antes.map((x, k) => <p key={k}>{x.replace(/^antes:\s*/i, '')}</p>)}</div>
                <div><h3>Depois</h3>{depois.map((x, k) => <p key={k}>{x.replace(/^depois:\s*/i, '')}</p>)}</div>
              </div>
            )}
            {s.destaque && <div className="dq">{s.destaque}</div>}
            {s.layout === 'cta' && <div className="btn-s">Saiba mais</div>}
          </div>
          <div className="foot">
            <img src={logo} alt="" />
            {i === 0 ? <span className="cue">Arraste</span> : <span className="pg">{String(i + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}

// Cores da identidade do cliente (destaque e fundos); sem identidade, o padrão do formato.
const estilo = (escala: number, m?: MarcaSlide) => ({
  transform: `scale(${escala})`, ['--cor' as string]: m?.cor ?? '#E8112B',
  ...(m?.claro ? { ['--claro' as string]: m.claro } : {}), ...(m?.escuro ? { ['--escuro' as string]: m.escuro } : {}),
})

type Props = { s: DadosSlide; i: number; total: number; largura: number; marca?: MarcaSlide }
const perfilDe = (m?: MarcaSlide): PerfilSlide => m?.perfil ?? { nome: 'Vitimarketing', arroba: 'vitimarketing', verificado: false, foto: m?.logo ?? null }

// Modelo "estilo tweet": capa com a pessoa, miolo branco com cabeçalho de perfil, realce e cartão de prova.
function SlideTweet({ s, i, total, largura, marca }: Props) {
  const escala = largura / 1080
  const foto = urlFoto(s.foto)
  const p = perfilDe(marca)
  const capa = s.layout === 'capa' || i === 0
  return (
    <div className="sv-moldura" style={{ width: largura, height: 1350 * escala }}>
      <div className={`sv tw${capa ? ' tw-capa' : s.fundo === 'escuro' || s.fundo === 'vinho' ? ' tw-escuro' : ''}`} style={estilo(escala, marca)}>
        {capa ? <>
          {foto ? <div className="tw-foto" style={{ backgroundImage: `url(${foto})` }} /> : <div className="tw-foto vazia" />}
          {foto && s.credito && <span className="sv-credito">{s.credito}</span>}
          <div className="tw-in">
            <Cabecalho p={p} />
            <div className="tw-base">
              {s.eyebrow && <span className="tw-tag">{s.eyebrow}</span>}
              <h1><ComRealce texto={s.titulo} realce={s.realce} /></h1>
              {s.texto && <p className="tw-apoio">({s.texto.replace(/^\(|\)$/g, '')})</p>}
            </div>
          </div>
        </> : <>{(s.layout === 'cta' || s.fundo === 'escuro' || s.fundo === 'vinho') && <Arcos canto="bl" />}<div className="tw-in">
          <div className="tw-topo"><Cabecalho p={p} claro={!(s.fundo === 'escuro' || s.fundo === 'vinho')} /><span className="tw-n">{i + 1}/{total}</span></div>
          <div className="tw-corpo">
            <h2><ComRealce texto={s.titulo} realce={s.realce} /></h2>
            {s.texto && <p className="tw-txt">{s.texto}</p>}
            {s.itens.length > 0 && !temElemento(s.elemento) && <ul className="tw-itens">{s.itens.map((x, k) => <li key={k}>{x}</li>)}</ul>}
            {s.prova && <p className="tw-prova">{s.prova}</p>}
            {!foto && s.layout !== 'cta' && <Elemento tipo={s.elemento} itens={s.itens} numero={s.numero} />}
            {s.layout === 'cta' && <span className="tw-cta">{s.destaque || 'Leia na íntegra'} →</span>}
            {foto && s.layout !== 'cta' && <div className="tw-cartao" style={{ backgroundImage: `url(${foto})` }} />}
            {!foto && s.destaque && s.layout !== 'cta' && <div className="tw-dq">{s.destaque}</div>}
          </div>
          <div className="tw-pontos">{Array.from({ length: total }, (_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</div>
        </div></>}
      </div>
    </div>
  )
}

// Modelo "escuro com foto": capa com a pessoa e título em caixa alta; miolo preto com item numerado, prova e foto emoldurada.
function SlideEscuro({ s, i, total, largura, marca }: Props) {
  const escala = largura / 1080
  const foto = urlFoto(s.foto)
  const logo = marca?.logo ?? '/marca/logo-viti-fundo-escuro.png'
  const capa = s.layout === 'capa' || i === 0
  return (
    <div className="sv-moldura" style={{ width: largura, height: 1350 * escala }}>
      <div className={`sv ec${capa ? ' ec-capa' : s.fundo === 'claro' ? ' ec-claro' : ''}`} style={estilo(escala, marca)}>
        {capa ? <>
          {foto ? <div className="ec-foto" style={{ backgroundImage: `url(${foto})` }} /> : <div className="ec-foto vazia" />}
          {foto && s.credito && <span className="sv-credito">{s.credito}</span>}
          <div className="ec-in">
            <div className="ec-topo"><img src={logo} alt="" /><span>{s.eyebrow}</span></div>
            <div className="ec-base">
              <h1><ComRealce texto={s.titulo.toUpperCase()} realce={s.realce?.toUpperCase()} /></h1>
              {s.texto && <p>{s.texto}</p>}
            </div>
          </div>
        </> : <>{(s.layout === 'cta' || s.fundo !== 'claro') && <Arcos canto="bl" />}<div className="ec-in">
          <div className="ec-topo"><img src={logo} alt="" /><span>{i + 1}/{total}</span></div>
          <div className="ec-corpo">
            {s.eyebrow && <div className="ec-eb">{s.eyebrow}</div>}
            <h2><ComRealce texto={s.titulo} realce={s.realce} /></h2>
            {s.texto && <p className="ec-txt">{s.texto}</p>}
            {s.itens.length > 0 && !temElemento(s.elemento) && <ul className="ec-itens">{s.itens.map((x, k) => <li key={k}>{x}</li>)}</ul>}
            {s.prova && <p className="ec-prova">{s.prova}</p>}
            {!foto && s.layout !== 'cta' && <Elemento tipo={s.elemento} itens={s.itens} numero={s.numero} />}
            {s.layout === 'cta' && <span className="ec-cta">{s.destaque || 'Leia na íntegra'} →</span>}
            {foto && s.layout !== 'cta' && <div className="ec-quadro" style={{ backgroundImage: `url(${foto})` }} />}
          </div>
        </div></>}
      </div>
    </div>
  )
}
