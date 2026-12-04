import './slide.css'

export type DadosSlide = {
  layout: 'capa' | 'afirmacao' | 'lista' | 'numero' | 'comparacao' | 'cta'
  eyebrow: string; titulo: string; texto: string; itens: string[]; numero: string; foto: string
}

export function Slide({ s, i, total, largura = 260 }: { s: DadosSlide; i: number; total: number; largura?: number }) {
  const escala = largura / 1080
  const foto = s.foto && s.foto !== 'nenhuma' ? `/fotos/${s.foto}.jpg` : null
  const vinho = s.layout === 'cta' || s.layout === 'numero'
  const [antes, depois] = [s.itens.filter((_, k) => k % 2 === 0), s.itens.filter((_, k) => k % 2 === 1)]

  return (
    <div className="sv-moldura" style={{ width: largura, height: 1350 * escala }}>
      <div className={`sv${vinho ? ' wine' : ''}`} style={{ transform: `scale(${escala})` }}>
        {foto && <div className={`ph${s.layout === 'cta' ? ' top' : ''}`} style={{ backgroundImage: `url(${foto})` }} />}
        {!foto && <><div className="arco b" /><div className="arco" /></>}
        <div className="in">
          {s.layout === 'cta' && foto && <div style={{ height: 470 }} />}
          <div className="eb"><i />{s.eyebrow}</div>
          {s.layout === 'capa' ? <><div className="espaco" /><h1>{s.titulo}</h1></> : <h2>{s.titulo}</h2>}
          {s.texto && s.layout !== 'numero' && <p className="sub">{s.texto}</p>}
          {s.layout === 'numero' && <><div className="n">{s.numero}</div>{s.texto && <p className="sub">{s.texto}</p>}</>}
          {s.layout === 'lista' && (
            <div className="rows">{s.itens.map((it, k) => <div className="row" key={k}><b>{String(k + 1).padStart(2, '0')}</b>{it}</div>)}</div>
          )}
          {s.layout === 'comparacao' && (
            <div className="vs">
              <div><h3>Antes</h3>{antes.map((x, k) => <p key={k}>{x.replace(/^antes:\s*/i, '')}</p>)}</div>
              <div><h3>Depois</h3>{depois.map((x, k) => <p key={k}>{x.replace(/^depois:\s*/i, '')}</p>)}</div>
            </div>
          )}
          {s.layout === 'cta' && <div className="btn-s">Saiba mais</div>}
          <div className="foot">
            <img src="/marca/logo-viti-fundo-escuro.png" alt="" />
            {i === 0 ? <span className="cue">Arraste</span> : <span className="pg">{String(i + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}</span>}
          </div>
        </div>
      </div>
    </div>
  )
}
