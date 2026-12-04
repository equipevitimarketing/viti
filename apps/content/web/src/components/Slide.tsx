import './slide.css'

export type DadosSlide = {
  layout: 'capa' | 'afirmacao' | 'lista' | 'numero' | 'comparacao' | 'cta'
  eyebrow: string; titulo: string; texto: string; itens: string[]; numero: string; foto: string
  destaque?: string; alinhamento?: 'topo' | 'centro' | 'base'; tamanhoTitulo?: 'padrao' | 'grande'; fundo?: 'escuro' | 'vinho' | 'claro'
}
// Cor e logo do cliente (do guia de marca); sem elas, o padrão Viti.
export type MarcaSlide = { cor: string | null; logo: string | null }

const urlFoto = (foto: string) =>
  !foto || foto === 'nenhuma' ? null : foto.startsWith('a-') ? `/api/anexos/${foto.slice(2)}/arquivo` : foto.startsWith('m-') ? `/api/marca/materiais/${foto.slice(2)}/arquivo` : `/fotos/${foto}.jpg`

export function Slide({ s, i, total, largura = 260, marca }: { s: DadosSlide; i: number; total: number; largura?: number; marca?: MarcaSlide }) {
  const escala = largura / 1080
  const foto = urlFoto(s.foto)
  // Peças antigas não têm fundo/alinhamento: usa o padrão de cada layout.
  const fundo = s.fundo ?? (s.layout === 'cta' || s.layout === 'numero' ? 'vinho' : 'escuro')
  const alinhamento = s.alinhamento ?? (s.layout === 'capa' || s.layout === 'cta' ? 'base' : 'centro')
  const [antes, depois] = [s.itens.filter((_, k) => k % 2 === 0), s.itens.filter((_, k) => k % 2 === 1)]
  const cor = marca?.cor ?? '#E8112B'
  const logo = marca?.logo ?? '/marca/logo-viti-fundo-escuro.png'
  const Titulo = s.layout === 'capa' ? 'h1' : 'h2'

  return (
    <div className="sv-moldura" style={{ width: largura, height: 1350 * escala }}>
      <div className={`sv f-${fundo}${s.tamanhoTitulo === 'grande' ? ' grande' : ''}`} style={{ transform: `scale(${escala})`, ['--cor' as string]: cor }}>
        {foto && <div className={`ph${s.layout === 'cta' ? ' top' : ''}`} style={{ backgroundImage: `url(${foto})` }} />}
        {!foto && <><div className="arco b" /><div className="arco" /></>}
        {!foto && s.layout !== 'capa' && s.layout !== 'cta' && <div className="marca-dagua">{String(i + 1).padStart(2, '0')}</div>}
        <div className="in">
          <div className="eb"><i />{s.eyebrow}</div>
          <div className={`corpo a-${alinhamento}`}>
            {s.layout === 'cta' && foto && <div style={{ height: 380, flex: 'none' }} />}
            <Titulo>{s.titulo}</Titulo>
            {s.layout === 'numero' && <div className="n">{s.numero}</div>}
            {s.texto && <p className="sub">{s.texto}</p>}
            {s.layout === 'lista' && (
              <div className="rows">{s.itens.map((it, k) => <div className="row" key={k}><b>{String(k + 1).padStart(2, '0')}</b>{it}</div>)}</div>
            )}
            {s.layout === 'comparacao' && (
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
