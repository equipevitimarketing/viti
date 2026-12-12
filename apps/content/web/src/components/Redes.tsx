import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Avatar, IconeRede } from './IconeRede'
import { LogoPlataforma } from './LogoPlataforma'
import SiteCpanel from './SiteCpanel'
import { gravarRascunho, lerRascunho } from '../lib/rascunho'
import { useIntegracoes, type Integracao } from '../lib/integracoes'
import { confirmar } from './Confirmar'

// Tela do root: carregada à parte, para não ir no pacote que o cliente baixa.
const ConfigClone = lazy(() => import('./Clone'))

export type RedeCfg = {
  id: string; nome: string; campo: string; conexao: string | null; nomeConexao: string | null; conexaoDisponivel: boolean
  alternativa: { id: string; nome: string; disponivel: boolean } | null
  ativa: boolean; perfil: string; status: string | null; dados: any; conectadoEm: string | null; expiraEm: string | null
}

const CATEGORIAS = [
  { id: 'social', nome: 'Redes sociais', dica: 'Onde os posts, carrosséis e vídeos são publicados.' },
  { id: 'site', nome: 'Site e blog', dica: 'Onde os artigos entram no ar, com capa, blog e sitemap.' },
  { id: 'video', nome: 'Estúdio de vídeo', dica: 'Reels com você em cena e narração com a sua voz.' },
] as const
const ESTADO: Record<string, { rotulo: string; classe: string }> = {
  conectada: { rotulo: 'Conectado', classe: 'ok' }, nao_conectada: { rotulo: 'Não conectado', classe: '' },
  expirada: { rotulo: 'Reconectar', classe: 'alerta' }, em_breve: { rotulo: 'Em breve', classe: 'breve' },
}
type Filtro = 'todas' | 'conectadas' | 'disponiveis'

// Passo 2 da configuração: central de integrações da empresa. Cada plataforma tem o seu cartão com logo, estado e ação;
// "Gerenciar" abre os detalhes logo abaixo. A conexão usa o login oficial de cada plataforma numa janela pequena.
export default function Redes({ empresaId, eRoot = false, aoSalvar }: { empresaId: string; eRoot?: boolean; aoSalvar?: () => void }) {
  const [d, setD] = useState<{ podeEditar: boolean; redes: RedeCfg[] } | null>(null)
  const { d: integ, carregar: carregarInteg } = useIntegracoes(empresaId)
  const [msg, setMsg] = useState('')
  const [aberto, setAberto] = useState<string | null>(() => lerRascunho<string>(`integracao:${empresaId}`))
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const abrir = (id: string | null) => { setAberto(id); gravarRascunho(`integracao:${empresaId}`, id) }

  // Perfis digitados e ainda não salvos. Recarregar do servidor nunca apaga isso.
  const pendente = useRef<Record<string, { ativa: boolean; perfil: string }> | null>(lerRascunho(`redes:${empresaId}`))
  // Só relê quando a volta para a aba vem de uma janelinha de login aberta aqui.
  const esperandoLogin = useRef(false)
  const carregar = useCallback(() => {
    carregarInteg()
    return api<{ podeEditar: boolean; redes: RedeCfg[] }>(`/api/redes/${empresaId}`).then((x) => {
      const p = pendente.current
      setD(p ? { ...x, redes: x.redes.map((r) => (p[r.id] ? { ...r, ...p[r.id] } : r)) } : x)
    })
  }, [empresaId, carregarInteg])
  useEffect(() => { carregar() }, [carregar])
  // A janela de login avisa quando termina: BroadcastChannel (a Meta corta o window.opener), postMessage e,
  // por garantia, a volta do foco para esta aba (só se um login estiver aberto).
  useEffect(() => {
    const aoAvisar = (dado: any) => { if (!dado?.vitiRede) return; esperandoLogin.current = false; setMsg(dado.vitiRede === true ? 'Conta conectada.' : ''); carregar() }
    const ouvir = (e: MessageEvent) => { if (e.origin === location.origin) aoAvisar(e.data) }
    let canal: BroadcastChannel | null = null
    try { canal = new BroadcastChannel('viti-redes'); canal.onmessage = (e) => aoAvisar(e.data) } catch { /* navegador antigo */ }
    const foco = () => { if (esperandoLogin.current) carregar() }
    window.addEventListener('message', ouvir)
    window.addEventListener('focus', foco)
    return () => { window.removeEventListener('message', ouvir); window.removeEventListener('focus', foco); canal?.close() }
  }, [carregar])
  // Conexões feitas antes das fotos existirem: relê as Páginas uma vez, sem pedir login de novo.
  const semFoto = !!d?.redes.some((r) => r.conexao === 'meta' && r.status === 'conectada' && r.dados?.paginas?.length && !('foto' in r.dados.paginas[0]))
  useEffect(() => {
    if (semFoto) api(`/api/redes/${empresaId}/meta/atualizar`, { metodo: 'POST' }).then(carregar).catch(() => {})
  }, [semFoto, empresaId, carregar])
  if (!d || !integ) return null

  const podeEditar = d.podeEditar
  const rede = (id: string) => d.redes.find((r) => r.id === id)
  const gravar = async (redes: RedeCfg[], aviso: string) => {
    setMsg('')
    try {
      await api(`/api/redes/${empresaId}`, { metodo: 'PUT', corpo: { redes: redes.map(({ id, ativa, perfil }) => ({ id, ativa, perfil })) } })
      pendente.current = null; gravarRascunho(`redes:${empresaId}`, null); setMsg(aviso); aoSalvar?.()
    } catch (x: any) { setMsg(x.message) }
  }
  // "Usar nas produções" salva na hora; o perfil digitado fica em rascunho até clicar em Salvar.
  const usar = (id: string, ativa: boolean) => {
    const redes = d.redes.map((r) => (r.id === id ? { ...r, ativa } : r))
    setD({ ...d, redes }); gravar(redes, ativa ? 'Canal incluído nas produções.' : 'Canal fora das produções.')
  }
  const mudarPerfil = (id: string, perfil: string) => {
    const redes = d.redes.map((r) => (r.id === id ? { ...r, perfil } : r))
    setD({ ...d, redes })
    pendente.current = Object.fromEntries(redes.map((r) => [r.id, { ativa: r.ativa, perfil: r.perfil }]))
    gravarRascunho(`redes:${empresaId}`, pendente.current)
  }
  // Instagram conectado pelo login direto reconecta pelo Instagram; o resto, pelo provedor da rede.
  const provedorDe = (r: RedeCfg) => (r.dados?.modo === 'instagram' ? 'instagram' : r.conexao!)
  const conectar = async (provedor: string) => {
    if (pendente.current) await gravar(d.redes, '')
    esperandoLogin.current = true
    const w = 560, h = 720
    const jan = window.open(`/api/redes/conectar/${provedor}?empresaId=${encodeURIComponent(empresaId)}`, 'viti-conexao',
      `width=${w},height=${h},left=${Math.max(0, (screen.width - w) / 2)},top=${Math.max(0, (screen.height - h) / 2)}`)
    // Última garantia: quando a janela fecha, relê as redes.
    const t = setInterval(() => { if (!jan || jan.closed) { clearInterval(t); esperandoLogin.current = false; carregar() } }, 1500)
    setTimeout(() => clearInterval(t), 10 * 60_000)
  }
  const desconectar = async (r: RedeCfg) => {
    // Instagram pelo login direto é uma conexão só dele; Facebook e Instagram pela Página dividem a mesma.
    const direto = (x: RedeCfg) => x.dados?.modo === 'instagram'
    const provedor = direto(r) ? 'instagram' : r.conexao
    const juntas = d.redes.filter((x) => x.conexao === r.conexao && x.status === 'conectada' && direto(x) === direto(r)).map((x) => x.nome)
    if (!(await confirmar({
      eyebrow: 'Integrações', titulo: `Desconectar ${direto(r) ? 'o Instagram' : r.nomeConexao}?`, tom: 'perigo', botao: 'Desconectar',
      topicos: [
        juntas.length > 1 ? <><strong>{juntas.join(' e ')}</strong> usam a mesma conexão e as duas param de publicar.</> : 'As publicações nesta plataforma param até conectar de novo.',
        'Nada é apagado da sua conta na plataforma. Dá para conectar de novo quando quiser.',
      ],
    }))) return
    await api(`/api/redes/${empresaId}/conexao/${provedor}`, { metodo: 'DELETE' }); carregar()
  }

  const lista = integ.integracoes
  const conectadas = lista.filter((x) => x.estado === 'conectada').length
  const disponiveis = lista.filter((x) => x.estado === 'nao_conectada' || x.estado === 'expirada').length
  const emBreve = lista.filter((x) => x.estado === 'em_breve').length
  const passa = (x: Integracao) => filtro === 'todas' || (filtro === 'conectadas' ? x.estado === 'conectada' : x.estado === 'nao_conectada' || x.estado === 'expirada')

  // Ação principal de cada cartão.
  const acao = (x: Integracao) => {
    const r = rede(x.id)
    if (x.estado === 'em_breve') return null
    if (x.estado === 'conectada') return <button type="button" className="btn pequeno" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Gerenciar'}</button>
    // Instagram com duas formas de entrar: abre o detalhe para a pessoa escolher.
    if (r?.conexao && podeEditar && x.estado !== 'expirada' && r.alternativa?.disponivel) return <button type="button" className="btn pequeno primario" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Conectar'}</button>
    if (r?.conexao && podeEditar) return <button type="button" className="btn pequeno primario" onClick={() => conectar(provedorDe(r))}>{x.estado === 'expirada' ? 'Reconectar' : 'Conectar'}</button>
    if (x.id === 'video' && !eRoot) return <button type="button" className="btn pequeno" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Como ativar'}</button>
    return podeEditar ? <button type="button" className="btn pequeno primario" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Configurar'}</button> : null
  }

  const detalhe = (x: Integracao) => {
    const r = rede(x.id)
    if (x.id === 'site') return <SiteCpanel empresaId={empresaId} />
    if (x.id === 'video') return eRoot
      ? <Suspense fallback={null}><ConfigClone empresaId={empresaId} aoMudar={carregarInteg} /></Suspense>
      : <div className="integ-ativar">
          <p>{x.estado === 'conectada'
            ? 'Ativo. Na nova produção, o Reels pode sair com você em cena ou narrado com a sua voz.'
            : 'A ativação é feita pela equipe Viti: gravamos uma amostra curta da sua imagem e da sua voz e deixamos tudo pronto aqui. Depois disso, a opção aparece sozinha na nova produção.'}</p>
          {x.estado !== 'conectada' && <small className="sub">Fale com a equipe Viti para agendar a gravação.</small>}
        </div>
    if (!r) return null
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {r.status === 'conectada' && r.dados?.paginas && <EscolhaPagina r={r} empresaId={empresaId} podeEditar={podeEditar} aoMudar={carregar} />}
        {!(r.status === 'conectada' && r.dados?.paginas) && <label className="campo">{r.campo}
          <input type="text" value={r.perfil} disabled={!podeEditar} onChange={(e) => mudarPerfil(r.id, e.target.value)} />
        </label>}
        <div className="acoes">
          {podeEditar && pendente.current?.[r.id] && <button type="button" className="btn pequeno" onClick={() => gravar(d.redes, 'Perfil salvo.')}>Salvar perfil</button>}
          {podeEditar && r.conexao && (r.conexaoDisponivel || r.dados?.modo === 'instagram') && <button type="button" className="btn pequeno" onClick={() => conectar(provedorDe(r))}>{r.status === 'conectada' ? 'Reconectar' : `Conectar com ${r.nomeConexao}`}</button>}
          {podeEditar && r.status !== 'conectada' && r.alternativa?.disponivel && <button type="button" className="btn pequeno" onClick={() => conectar(r.alternativa!.id)}>Entrar direto pelo Instagram</button>}
          {podeEditar && r.status === 'conectada' && <button type="button" className="btn pequeno" onClick={() => desconectar(r)}>Desconectar</button>}
        </div>
        <p className="sub" style={{ fontSize: 13, margin: 0 }}>
          {x.estado === 'em_breve'
            ? 'A conexão desta plataforma está em aprovação. Deixe o perfil preenchido: quando liberar, é só conectar.'
            : r.status === 'conectada' && !x.publica ? 'Conta ligada. A publicação direta por aqui chega em breve.'
            : r.status !== 'conectada' && r.alternativa?.disponivel ? 'Use "Conectar com Facebook" se o Instagram está ligado à Página da empresa, ou "Entrar direto pelo Instagram" se não tem Página. Precisa ser conta Comercial ou Criador de conteúdo. A Viti nunca vê a sua senha.'
            : `O login oficial abre numa janela pequena. Você autoriza lá e volta direto para cá. A Viti nunca vê a sua senha.`}
        </p>
      </div>
    )
  }

  return (
    <div className="integ">
      <div className="integ-resumo">
        <div className="integ-num"><strong>{conectadas}</strong><span>conectadas</span></div>
        <div className="integ-num"><strong>{disponiveis}</strong><span>disponíveis</span></div>
        <div className="integ-num"><strong>{emBreve}</strong><span>em breve</span></div>
        <p className="integ-seguro"><Cadeado /> Conexões pelo login oficial de cada plataforma. A Viti nunca vê a sua senha, e cada empresa enxerga só as próprias conexões.</p>
      </div>
      <div className="integ-filtros" role="tablist">
        {([['todas', 'Todas'], ['conectadas', 'Conectadas'], ['disponiveis', 'Disponíveis']] as const).map(([id, nome]) => (
          <button key={id} type="button" role="tab" aria-selected={filtro === id} className={`integ-filtro${filtro === id ? ' ativo' : ''}`} onClick={() => setFiltro(id)}>{nome}</button>
        ))}
        {msg && <span className="rotulo" style={{ marginLeft: 'auto' }}>{msg}</span>}
      </div>

      {CATEGORIAS.map((c) => {
        const itens = lista.filter((x) => x.categoria === c.id && passa(x))
        if (!itens.length) return null
        const abertoAqui = itens.find((x) => x.id === aberto)
        return (
          <section key={c.id} className="integ-cat">
            <div className="integ-cat-cab"><h3>{c.nome}</h3><span className="sub">{c.dica}</span></div>
            <div className="integ-grade">
              {itens.map((x) => {
                const r = rede(x.id)
                const e = ESTADO[x.estado]
                const usaToggle = !!r && x.estado !== 'em_breve'
                return (
                  <article key={x.id} className={`integ-card ${x.estado}${aberto === x.id ? ' aberto' : ''}`}>
                    <div className="integ-topo">
                      <LogoPlataforma id={x.id} tamanho={44} apagado={x.estado === 'em_breve'} />
                      <div className="integ-nome">
                        <strong>{x.nome}</strong>
                        {x.fornecedor && <small>via {x.fornecedor}</small>}
                        <span className={`integ-estado ${e.classe}`}>{e.rotulo}</span>
                      </div>
                    </div>
                    <p className="integ-desc">{x.descricao}</p>
                    <div className="integ-recursos">{x.recursos.map((t) => <span key={t}>{t}</span>)}</div>
                    {x.estado === 'conectada' && (
                      <div className="integ-conta">
                        {x.id === 'video' ? <LogoPlataforma id="video" tamanho={28} /> : <Avatar foto={x.foto} nome={x.conta ?? x.nome} tamanho={28} />}
                        <div><strong>{x.conta ?? 'Conta autorizada'}</strong>
                          <small>{x.detalhe ?? (x.conectadoEm ? `desde ${new Date(x.conectadoEm).toLocaleDateString('pt-BR')}` : x.publica ? 'Pronto para publicar' : 'Publicação em breve')}</small></div>
                      </div>
                    )}
                    <div className="integ-rodape">
                      {usaToggle
                        ? <label className="integ-usar" title="Canais ligados entram nas produções">
                            <input type="checkbox" role="switch" checked={r!.ativa} disabled={!podeEditar} onChange={(ev) => usar(r!.id, ev.target.checked)} />
                            <i aria-hidden /> Nas produções
                          </label>
                        : <span />}
                      <div className="acoes">
                        {x.estado !== 'conectada' && x.estado !== 'em_breve' && r && x.id !== 'site' && <button type="button" className="link-acao" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Detalhes'}</button>}
                        {x.estado === 'em_breve' && r && <button type="button" className="link-acao" onClick={() => abrir(aberto === x.id ? null : x.id)}>{aberto === x.id ? 'Fechar' : 'Deixar o perfil'}</button>}
                        {acao(x)}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
            {abertoAqui && (
              <div className="integ-detalhe">
                <div className="integ-detalhe-cab">
                  <LogoPlataforma id={abertoAqui.id} tamanho={28} />
                  <strong>{abertoAqui.nome}</strong>
                  <button type="button" className="link-acao" style={{ marginLeft: 'auto' }} onClick={() => abrir(null)}>Fechar</button>
                </div>
                {detalhe(abertoAqui)}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

const Cadeado = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></svg>

// Meta e LinkedIn: a conexão traz todas as Páginas autorizadas. Mostra a conta em uso com a foto; se houver mais de uma, dá para trocar.
type PaginaCfg = { id: string; nome: string; foto?: string | null; igId: string | null; igUser?: string | null; instagram?: string | null; igFoto?: string | null }
function EscolhaPagina({ r, empresaId, podeEditar, aoMudar }: { r: RedeCfg; empresaId: string; podeEditar: boolean; aoMudar: () => void }) {
  const ig = r.id === 'instagram'
  const direto = r.dados.modo === 'instagram'
  const todas = r.dados.paginas as PaginaCfg[]
  const paginas = todas.filter((p) => !ig || p.igId)
  const [erro, setErro] = useState('')
  const [escolha, setEscolha] = useState('')
  if (r.dados.aguardandoEscolha) return <p className="sub" style={{ fontSize: 14, margin: 0 }}>Conectado. Falta quem fez a conexão confirmar a Página desta empresa.</p>
  // Várias Páginas na mesma conta do Facebook: confirma a desta empresa, e só ela fica guardada aqui.
  const pendente = r.id !== 'linkedin' && (r.dados.confirmada === false || (r.dados.confirmada === undefined && todas.length > 1))
  if (pendente) {
    const confirmarPagina = async () => {
      setErro('')
      try { await api(`/api/redes/${empresaId}/meta/confirmar`, { metodo: 'POST', corpo: { paginaId: escolha } }); aoMudar() } catch (x: any) { setErro(x.message) }
    }
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        <p className="sub" style={{ fontSize: 14, margin: 0 }}>Esta conta do Facebook administra mais de uma Página. Escolha a <strong>desta empresa</strong>. As outras Páginas não ficam guardadas aqui.</p>
        <div style={{ display: 'grid', gap: 6 }}>
          {todas.map((p) => (
            <label key={p.id} className={`conta-ligada${escolha === p.id ? ' ativa' : ''}`} style={{ cursor: podeEditar ? 'pointer' : 'default' }}>
              <input type="radio" name={`pagina-${r.id}`} value={p.id} checked={escolha === p.id} disabled={!podeEditar} onChange={() => setEscolha(p.id)} />
              <Avatar foto={p.foto} nome={p.nome} tamanho={36} />
              <div className="conta-ligada-txt">
                <strong>{p.nome}</strong>
                <span>{p.igUser ?? p.instagram ? `Instagram @${p.igUser ?? p.instagram}` : 'Sem Instagram profissional ligado'}</span>
              </div>
            </label>
          ))}
        </div>
        {podeEditar && <div className="acoes"><button type="button" className="btn pequeno primario" disabled={!escolha} onClick={confirmarPagina}>Usar esta Página</button></div>}
        {erro && <span className="erro-msg">{erro}</span>}
      </div>
    )
  }
  if (!paginas.length) return <div className="erro-msg">{ig
    ? 'Nenhuma Página autorizada tem Instagram profissional ligado. No Instagram, mude para conta profissional e ligue à Página do Facebook; depois clique em Reconectar.'
    : r.id === 'linkedin' ? 'Sua conta não administra nenhuma Página de empresa no LinkedIn.' : 'Nenhuma Página foi autorizada. Clique em Reconectar e marque a Página da empresa.'}</div>
  const usuario = (p: PaginaCfg) => p.igUser ?? p.instagram ?? ''
  const atual = paginas.find((p) => p.id === r.dados.paginaId) ?? paginas[0]
  const escolher = async (paginaId: string) => {
    setErro('')
    try { await api(`/api/redes/${empresaId}/pagina`, { metodo: 'PUT', corpo: { rede: r.id, paginaId } }); aoMudar() } catch (x: any) { setErro(x.message) }
  }
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div className="conta-ligada">
        <Avatar foto={ig ? atual.igFoto : atual.foto} nome={ig ? usuario(atual) : atual.nome} tamanho={44} />
        <div className="conta-ligada-txt">
          <strong>{ig ? `@${usuario(atual)}` : atual.nome}</strong>
          <span><IconeRede rede={r.id} tamanho={13} /> {direto ? 'Conta profissional do Instagram, login direto' : ig ? `Instagram ligado à Página ${atual.nome}` : r.id === 'linkedin' ? 'Página da empresa no LinkedIn' : 'Página do Facebook'}</span>
        </div>
        <span className="conta-ok">Publicando por aqui</span>
      </div>
      {paginas.length > 1 && (
        <label className="campo">{ig ? 'Trocar o perfil que publica' : 'Trocar a Página que publica'}
          <select value={atual.id} disabled={!podeEditar} onChange={(e) => escolher(e.target.value)}>
            {paginas.map((p) => <option key={p.id} value={p.id}>{ig ? `@${usuario(p)} (Página ${p.nome})` : p.nome}</option>)}
          </select>
        </label>
      )}
      {erro && <span className="erro-msg">{erro}</span>}
    </div>
  )
}
