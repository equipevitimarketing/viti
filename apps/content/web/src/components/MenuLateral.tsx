import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import Icone, { type NomeIcone } from './Icones'

export type ItemMenu = { to: string; rotulo: string; icone: NomeIcone; end?: boolean; destaque?: boolean }
export type GrupoMenu = { id: string; rotulo: string; icone: NomeIcone; itens: ItemMenu[] }
export type EntradaMenu = ItemMenu | GrupoMenu
const ehGrupo = (e: EntradaMenu): e is GrupoMenu => 'itens' in e

const ler = <T,>(chave: string, padrao: T): T => { try { const v = localStorage.getItem(chave); return v ? JSON.parse(v) : padrao } catch { return padrao } }
const gravar = (chave: string, v: unknown) => { try { localStorage.setItem(chave, JSON.stringify(v)) } catch { /* sem armazenamento */ } }

const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')

// Logo da conta ou, sem logo, as iniciais num quadrado. Usado no menu e no perfil da conta.
export function AvatarConta({ nome, logo, tamanho = 36 }: { nome: string; logo?: string | null; tamanho?: number }) {
  return logo
    ? <img className="avatar-conta" src={logo} alt="" width={tamanho} height={tamanho} style={{ width: tamanho, height: tamanho }} />
    : <span className="avatar-conta iniciais" style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.36) }} aria-hidden="true">{iniciais(nome) || 'V'}</span>
}

function MarcaViti() {
  return (
    <div className="marca">
      <svg viewBox="0 0 100 100" aria-hidden="true"><path className="lado" d="M6 10a44 44 0 0 0 44 44v38A44 44 0 0 1 6 48z" /><path d="M94 10a44 44 0 0 1-44 44v38a44 44 0 0 0 44-44z" fill="#E8112B" /></svg>
      <span className="nome">viti<b>CONTENT</b></span>
    </div>
  )
}

// Menu lateral no estilo "mega menu" vertical: grupos que abrem e fecham, ícone em cada opção e item ativo marcado.
// No computador pode ser recolhido só para os ícones; no celular vira uma gaveta aberta pelo botão do topo.
export default function MenuLateral({ entradas, conta, voltar, usuario, aoSair }: {
  entradas: EntradaMenu[]
  conta: { nome: string; sub: string; logo?: string | null }
  voltar?: { rotulo: string; aoClicar: () => void }
  usuario: { nome: string; sub: string }
  aoSair: () => void
}) {
  const local = useLocation()
  const [abertos, setAbertos] = useState<Record<string, boolean>>(() => ler('viti_menu_grupos', {}))
  const [recolhido, setRecolhido] = useState<boolean>(() => ler('viti_menu_recolhido', false))
  const [gaveta, setGaveta] = useState(false)

  useEffect(() => { setGaveta(false) }, [local.pathname])
  useEffect(() => {
    if (!gaveta) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setGaveta(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [gaveta])

  const ativo = (i: ItemMenu) => i.end ? local.pathname === i.to : local.pathname === i.to || local.pathname.startsWith(`${i.to}/`)
  // Grupo com a página atual fica sempre aberto; os outros lembram a escolha da pessoa (padrão: aberto).
  const grupoAberto = (g: GrupoMenu) => g.itens.some(ativo) || (abertos[g.id] ?? true)
  const alternar = (g: GrupoMenu) => { const n = { ...abertos, [g.id]: !grupoAberto(g) }; setAbertos(n); gravar('viti_menu_grupos', n) }
  const recolher = (v: boolean) => { setRecolhido(v); gravar('viti_menu_recolhido', v) }

  const link = (i: ItemMenu, sub = false) => (
    <NavLink key={i.to} to={i.to} end={i.end} title={recolhido ? i.rotulo : undefined}
      className={`nav${sub ? ' sub' : ''}${i.destaque ? ' destaque' : ''}${ativo(i) ? ' ativo' : ''}`}>
      <Icone nome={i.icone} /><span className="nav-rotulo">{i.rotulo}</span>
    </NavLink>
  )

  return (
    <>
      <header className="barra-movel">
        <button type="button" className="btn-icone" aria-label="Abrir menu" aria-expanded={gaveta} onClick={() => setGaveta(true)}><Icone nome="menu" tamanho={22} /></button>
        <AvatarConta nome={conta.nome} logo={conta.logo} tamanho={28} />
        <strong className="barra-movel-nome">{conta.nome}</strong>
      </header>
      {gaveta && <div className="lateral-fundo" onClick={() => setGaveta(false)} />}
      <aside className={`lateral${recolhido ? ' recolhida' : ''}${gaveta ? ' aberta' : ''}`} aria-label="Menu principal">
        <div className="lateral-topo">
          <MarcaViti />
          <button type="button" className="btn-icone so-movel" aria-label="Fechar menu" onClick={() => setGaveta(false)}><Icone nome="fechar" /></button>
        </div>
        <div className="conta-cab" title={recolhido ? conta.nome : undefined}>
          <AvatarConta nome={conta.nome} logo={conta.logo} />
          <div className="conta-cab-texto"><strong>{conta.nome}</strong><span>{conta.sub}</span></div>
        </div>
        {voltar && <button type="button" className="nav voltar" onClick={voltar.aoClicar} title={recolhido ? voltar.rotulo : undefined}><Icone nome="voltar" /><span className="nav-rotulo">{voltar.rotulo}</span></button>}

        <nav className="menu">
          {entradas.map((e) => {
            if (!ehGrupo(e)) return link(e)
            const aberto = grupoAberto(e)
            return (
              <div key={e.id} className={`grupo${aberto ? ' aberto' : ''}`}>
                <button type="button" className="grupo-cab" aria-expanded={aberto} onClick={() => recolhido ? recolher(false) : alternar(e)} title={recolhido ? e.rotulo : undefined}>
                  <Icone nome={e.icone} /><span className="nav-rotulo">{e.rotulo}</span><span className="grupo-seta"><Icone nome="seta" tamanho={16} /></span>
                </button>
                {(aberto || recolhido) && <div className="grupo-itens">{e.itens.map((i) => link(i, true))}</div>}
              </div>
            )
          })}
        </nav>

        <div className="lateral-rodape">
          <NavLink to="/perfil" className={({ isActive }) => `nav usuario${isActive ? ' ativo' : ''}`} title={recolhido ? 'Meu perfil' : undefined}>
            <Icone nome="usuario" /><span className="nav-rotulo"><strong>{usuario.nome}</strong><small>{usuario.sub}</small></span>
          </NavLink>
          <div className="rodape-acoes">
            <button type="button" className="nav" onClick={aoSair} title={recolhido ? 'Sair' : undefined}><Icone nome="sair" /><span className="nav-rotulo">Sair</span></button>
            <button type="button" className="btn-icone so-computador" onClick={() => recolher(!recolhido)} aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'} title={recolhido ? 'Expandir menu' : 'Recolher menu'}>
              <Icone nome={recolhido ? 'expandir' : 'recolher'} />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
