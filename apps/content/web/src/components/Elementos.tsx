// Biblioteca Motion Fino: ilustrações de linha fina desenhadas nas cores da marca (--cor).
// O redator escolhe o elemento de cada slide e manda os dados em itens. Medidas em px do slide de 1080.
import type { CSSProperties } from 'react'

export type ElementoSlide = 'nenhum' | 'grafico' | 'fluxo' | 'conversa' | 'chips' | 'pessoas' | 'relogio' | 'escala' | 'comparacao'

const num = (v: string) => {
  const m = v.replace(/\./g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? parseFloat(m[0]) : NaN
}

function Grafico({ itens }: { itens: string[] }) {
  const pts = itens.slice(0, 4).map((x) => {
    const [rot, ...resto] = x.split(':')
    const valor = resto.join(':').trim() || rot.trim()
    return { rot: resto.length ? rot.trim() : '', valor, n: num(valor) }
  }).filter((p) => !isNaN(p.n))
  if (pts.length < 2) return null
  const W = 936, H = 470, base = 400, topo = 90
  const max = Math.max(...pts.map((p) => p.n)), min = Math.min(...pts.map((p) => p.n))
  const y = (n: number) => (max === min ? (base + topo) / 2 : base - 40 - ((n - min) / (max - min)) * (base - 40 - topo))
  const x = (k: number) => 70 + (k * (W - 140)) / (pts.length - 1)
  const anoFuturo = (r: string) => { const a = r.match(/\b(20\d\d)\b/); return a ? +a[1] > new Date().getFullYear() : false }
  return (
    <svg className="el-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={20} x2={W - 20} y1={topo + f * (base - topo)} y2={topo + f * (base - topo)} className="fio-2" />)}
      <line x1={20} x2={W - 20} y1={base} y2={base} className="fio" />
      {pts.slice(1).map((p, k) => (
        <line key={k} x1={x(k)} y1={y(pts[k].n)} x2={x(k + 1)} y2={y(p.n)} className={`traco${anoFuturo(p.rot) ? ' tracejado' : ''}`} />
      ))}
      {pts.map((p, k) => <g key={k}>
        <circle cx={x(k)} cy={y(p.n)} r={11} className={k === pts.length - 1 ? 'no cheio' : 'no'} />
        {k === 0 || k === pts.length - 1
          ? <text x={x(k)} y={y(p.n) - 34} textAnchor={k === 0 ? 'start' : 'end'} dx={k === 0 ? -20 : 20} className={`el-valor${k === pts.length - 1 ? ' cor' : ''}`}>{p.valor}</text>
          : <text x={x(k) + 22} y={y(p.n) + 62} textAnchor="start" className="el-valor">{p.valor}</text>}
        {p.rot && <text x={x(k)} y={base + 52} textAnchor="middle" className="el-rot">{p.rot}</text>}
      </g>)}
    </svg>
  )
}

function Pessoas({ n, rotulo }: { n: number; rotulo?: string }) {
  const q = Math.min(6, Math.max(2, n || 4))
  const W = 820, gap = 92
  return (
    <svg className="el-svg" viewBox={`0 20 ${W} 260`} preserveAspectRatio="xMidYMid meet">
      {Array.from({ length: q }, (_, k) => {
        const cx = 60 + k * gap
        return <g key={k} className="pessoa">
          <circle cx={cx} cy={110} r={30} />
          <path d={`M${cx - 46} 230 Q${cx - 46} 160 ${cx} 160 Q${cx + 46} 160 ${cx + 46} 230`} />
        </g>
      })}
      {rotulo && <>
        <line x1={60 + q * gap - 20} y1={160} x2={60 + q * gap + 70} y2={160} className="traco" />
        <path d={`M${60 + q * gap + 52} 142 L${60 + q * gap + 72} 160 L${60 + q * gap + 52} 178`} className="traco" />
        <text x={W - 10} y={180} textAnchor="end" className="el-grande cor">{rotulo}</text>
      </>}
    </svg>
  )
}

function Relogio({ rotulo }: { rotulo?: string }) {
  const cx = 180, cy = 170, r = 130
  return (
    <svg className="el-svg" viewBox="30 20 760 300" preserveAspectRatio="xMidYMid meet">
      <circle cx={cx} cy={cy} r={r} className="fio-forte" />
      {Array.from({ length: 12 }, (_, k) => {
        const a = (k * Math.PI) / 6
        return <line key={k} x1={cx + Math.sin(a) * (r - 22)} y1={cy - Math.cos(a) * (r - 22)} x2={cx + Math.sin(a) * (r - 8)} y2={cy - Math.cos(a) * (r - 8)} className="fio-forte" />
      })}
      <line x1={cx} y1={cy} x2={cx} y2={cy - 82} className="fio-forte" />
      <line x1={cx} y1={cy} x2={cx + 60} y2={cy + 30} className="fio-forte" />
      <line x1={cx - 120} y1={cy + 120} x2={cx + 120} y2={cy - 120} className="risco" />
      {rotulo && <text x={380} y={cy + 18} className="el-grande">{rotulo}</text>}
    </svg>
  )
}

function Escala({ itens }: { itens: string[] }) {
  return (
    <svg className="el-svg" viewBox="0 -40 936 420" preserveAspectRatio="xMidYMid meet">
      <line x1={20} x2={916} y1={360} y2={360} className="fio" />
      <path d="M30 340 C 300 330, 560 250, 900 70" className="traco" />
      <circle cx={900} cy={70} r={12} className="no cheio" />
      <line x1={30} y1={340} x2={900} y2={300} className="traco-cinza" />
      {itens[0] && <text x={900} y={30} textAnchor="end" className="el-grande cor">{itens[0]}</text>}
      {itens[1] && <text x={900} y={276} textAnchor="end" className="el-rot">{itens[1]}</text>}
    </svg>
  )
}

export function Elemento({ tipo, itens, numero, style }: { tipo?: ElementoSlide; itens: string[]; numero?: string; style?: CSSProperties }) {
  if (!tipo || tipo === 'nenhum') return null
  let corpo: React.ReactNode = null
  if (tipo === 'grafico') corpo = <Grafico itens={itens} />
  else if (tipo === 'pessoas') corpo = <Pessoas n={num(numero ?? '')} rotulo={itens[0]} />
  else if (tipo === 'relogio') corpo = <Relogio rotulo={itens[0]} />
  else if (tipo === 'escala') corpo = <Escala itens={itens} />
  else if (tipo === 'fluxo' && itens.length) corpo = (
    <ol className="el-fluxo">{itens.slice(0, 5).map((x, k) => <li key={k} className={k === 0 ? 'on' : ''}>{x}</li>)}</ol>
  )
  else if (tipo === 'conversa' && itens.length) corpo = (
    <div className="el-conversa">{itens.slice(0, 3).map((x, k) => <div key={k} className={`bolha${k % 2 ? ' dir' : ''}`}>{x}</div>)}</div>
  )
  else if (tipo === 'chips' && itens.length) corpo = (
    <div className="el-chips">{itens.slice(0, 4).map((x, k) => <span key={k}>{x}</span>)}</div>
  )
  else if (tipo === 'comparacao' && itens.length >= 2) corpo = (
    <div className="el-vs"><div><small>Antes</small>{itens[0].replace(/^antes:\s*/i, '')}</div><div className="cor"><small>Depois</small>{itens[1].replace(/^depois:\s*/i, '')}</div></div>
  )
  return corpo ? <div className={`el el-${tipo}-c`} style={style}>{corpo}</div> : null
}

// Arcos concêntricos com o quadrante cheio no canto: assinatura do Motion Fino nos slides de virada e na chamada.
export const Arcos = ({ canto = 'tr' }: { canto?: 'tr' | 'bl' }) => (
  <svg className={`el-arcos ${canto}`} viewBox="0 0 520 520" aria-hidden>
    {[500, 400, 300].map((r) => <circle key={r} cx={520} cy={0} r={r} />)}
    <path d={`M520 0 L390 0 A130 130 0 0 0 520 130 Z`} className="q" />
  </svg>
)

export const temElemento = (e?: ElementoSlide) => !!e && e !== 'nenhum'
