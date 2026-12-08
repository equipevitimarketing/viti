import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Avatar, IconeRede } from './IconeRede'
import SiteCpanel from './SiteCpanel'
import { gravarRascunho, lerRascunho } from '../lib/rascunho'
import { confirmar } from './Confirmar'

export type RedeCfg = {
  id: string; nome: string; campo: string; conexao: string | null; nomeConexao: string | null; conexaoDisponivel: boolean
  alternativa: { id: string; nome: string; disponivel: boolean } | null
  ativa: boolean; perfil: string; status: string | null; dados: any; conectadoEm: string | null; expiraEm: string | null
}

const contaLigada = (r: RedeCfg) => {
  const p = r.dados?.paginas as { nome: string; instagram: string | null }[] | undefined
  if (p) return (r.id === 'instagram' ? p.filter((x) => x.instagram).map((x) => `@${x.instagram}`) : p.map((x) => x.nome)).join(', ') || 'nenhuma página encontrada'
  return r.dados?.conta ?? 'autorizada'
}

// Passo 2 da configuração: o cliente marca as redes e cada uma abre o seu bloco logo abaixo.
// A conexão usa o login oficial da rede numa janela pequena; a senha nunca passa pela Viti.
export default function Redes({ empresaId, aoSalvar }: { empresaId: string; aoSalvar?: () => void }) {
  const [d, setD] = useState<{ podeEditar: boolean; redes: RedeCfg[] } | null>(null)
  const [msg, setMsg] = useState('')
  const [salvo, setSalvo] = useState(true)

  // O que a pessoa marcou e digitou e ainda não salvou. Recarregar do servidor nunca apaga isso.
  const pendente = useRef<Record<string, { ativa: boolean; perfil: string }> | null>(lerRascunho(`redes:${empresaId}`))
  // Só relê as redes quando a volta para a aba vem de uma janelinha de login aberta aqui.
  const esperandoLogin = useRef(false)
  const carregar = useCallback(() => api<{ podeEditar: boolean; redes: RedeCfg[] }>(`/api/redes/${empresaId}`).then((x) => {
    const p = pendente.current
    setD(p ? { ...x, redes: x.redes.map((r) => (p[r.id] ? { ...r, ...p[r.id] } : r)) } : x)
    setSalvo(!p)
  }), [empresaId])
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
  if (!d) return null

  const mudar = (id: string, campo: 'ativa' | 'perfil', valor: unknown) => {
    const redes = d.redes.map((r) => (r.id === id ? { ...r, [campo]: valor } : r))
    setD({ ...d, redes }); setSalvo(false)
    pendente.current = Object.fromEntries(redes.map((r) => [r.id, { ativa: r.ativa, perfil: r.perfil }]))
    gravarRascunho(`redes:${empresaId}`, pendente.current)
  }
  const salvar = async () => {
    setMsg('')
    try {
      await api(`/api/redes/${empresaId}`, { metodo: 'PUT', corpo: { redes: d.redes.map(({ id, ativa, perfil }) => ({ id, ativa, perfil })) } })
      pendente.current = null; gravarRascunho(`redes:${empresaId}`, null); setSalvo(true); setMsg('Redes salvas.'); aoSalvar?.()
    } catch (x: any) { setMsg(x.message) }
  }
  const conectar = async (provedor: string) => {
    if (!salvo) await salvar()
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
      eyebrow: 'Redes', titulo: `Desconectar ${direto(r) ? 'o Instagram' : r.nomeConexao}?`, tom: 'perigo', botao: 'Desconectar',
      topicos: [
        juntas.length > 1 ? <><strong>{juntas.join(' e ')}</strong> usam a mesma conexão e as duas param de publicar.</> : 'As publicações nesta rede param até conectar de novo.',
        'Nada é apagado da sua conta na rede. Dá para conectar de novo quando quiser.',
      ],
    }))) return
    await api(`/api/redes/${empresaId}/conexao/${provedor}`, { metodo: 'DELETE' }); carregar()
  }
  const ativas = d.redes.filter((r) => r.ativa)

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div>
        <div className="rotulo" style={{ marginBottom: 8 }}>Em quais canais vamos trabalhar?</div>
        <div className="redes-marcar">
          {d.redes.map((r) => (
            <label key={r.id} className={`rede-opcao${r.ativa ? ' ativa' : ''}`}>
              <input type="checkbox" checked={r.ativa} disabled={!d.podeEditar} onChange={(e) => mudar(r.id, 'ativa', e.target.checked)} />
              {r.nome}
            </label>
          ))}
        </div>
      </div>

      {ativas.length === 0 && <p className="sub" style={{ fontSize: 14 }}>Marque pelo menos um canal. Cada canal marcado abre aqui embaixo o espaço para os dados dele.</p>}

      {ativas.map((r, i) => (
        <div key={r.id} className="rede-bloco">
          <div className="peca-topo" style={{ marginBottom: 10 }}>
            <div className="titulo"><span className="rede-num">2.{i + 1}</span><IconeRede rede={r.id} /><h3 style={{ margin: 0 }}>{r.nome}</h3></div>
            {r.conexao && <span className={`chip ${r.status === 'conectada' ? 'aprovada' : r.status === 'expirada' ? 'erro' : ''}`}>
              {r.status === 'conectada' ? 'Conectada' : r.status === 'expirada' ? 'Conexão expirada' : 'Não conectada'}</span>}
          </div>
          {r.id === 'site' && <SiteCpanel empresaId={empresaId} />}
          {r.id !== 'site' && !(r.status === 'conectada' && r.dados?.paginas) && <label className="campo">{r.campo}
            <input type="text" value={r.perfil} disabled={!d.podeEditar} onChange={(e) => mudar(r.id, 'perfil', e.target.value)} />
          </label>}
          {r.conexao && (
            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              {r.status === 'conectada' && !r.dados?.paginas && <p className="sub" style={{ fontSize: 14, margin: 0 }}>Conta ligada: <strong>{contaLigada(r)}</strong>{r.conectadoEm && ` · desde ${new Date(r.conectadoEm).toLocaleDateString('pt-BR')}`}</p>}
              {r.status === 'conectada' && r.dados?.paginas && <EscolhaPagina r={r} empresaId={empresaId} podeEditar={d.podeEditar} aoMudar={carregar} />}
              <div className="acoes">
                {d.podeEditar && r.status === 'conectada' && (r.dados?.modo === 'instagram'
                  ? <button type="button" className="btn pequeno primario" onClick={() => conectar('instagram')}>Reconectar</button>
                  : <button type="button" className="btn pequeno primario" disabled={!r.conexaoDisponivel} onClick={() => conectar(r.conexao!)}>Reconectar</button>)}
                {d.podeEditar && r.status !== 'conectada' && (r.conexaoDisponivel
                  ? <button type="button" className="btn pequeno primario" onClick={() => conectar(r.conexao!)}>{`Conectar com ${r.nomeConexao}`}</button>
                  : <button type="button" className="btn pequeno" disabled title="A Viti está concluindo a aprovação do app nesta rede">{`Conectar com ${r.nomeConexao}`}</button>)}
                {d.podeEditar && r.status !== 'conectada' && r.alternativa?.disponivel && (
                  <button type="button" className="btn pequeno" onClick={() => conectar(r.alternativa!.id)}>Entrar direto pelo Instagram</button>)}
                {d.podeEditar && r.status === 'conectada' && <button type="button" className="btn pequeno" onClick={() => desconectar(r)}>Desconectar</button>}
              </div>
              {r.status !== 'conectada' && <p className="sub" style={{ fontSize: 13, margin: 0 }}>
                {r.conexaoDisponivel
                  ? r.alternativa?.disponivel
                    ? 'Use "Conectar com Facebook" se o Instagram está ligado à Página da empresa, ou "Entrar direto pelo Instagram" se não tem Página. Precisa ser conta Comercial ou Criador de conteúdo. O login abre numa janela pequena e a Viti nunca vê a sua senha.'
                    : `Abre o login oficial do ${r.nomeConexao} numa janela pequena. Você autoriza lá e volta direto para cá. A Viti nunca vê a sua senha.`
                  : `Aguardando a aprovação do app da Viti no ${r.nomeConexao}. Deixe o perfil preenchido: quando liberar, é só clicar em conectar.`}
              </p>}
            </div>
          )}
        </div>
      ))}

      {d.podeEditar && <div className="acoes"><button type="button" className="btn primario" disabled={salvo} onClick={salvar}>{salvo ? 'Redes salvas' : 'Salvar redes'}</button>{msg && <span className="rotulo">{msg}</span>}</div>}
    </div>
  )
}

// Meta: a conexão traz todas as Páginas autorizadas. Mostra a conta em uso com a foto; se houver mais de uma, dá para trocar.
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
