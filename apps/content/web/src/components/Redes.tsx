import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

export type RedeCfg = {
  id: string; nome: string; campo: string; conexao: string | null; nomeConexao: string | null; conexaoDisponivel: boolean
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

  const carregar = useCallback(() => api(`/api/redes/${empresaId}`).then((x) => { setD(x); setSalvo(true) }), [empresaId])
  useEffect(() => { carregar() }, [carregar])
  // A janela de login avisa quando termina.
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== location.origin || !e.data?.vitiRede) return
      setMsg(e.data.vitiRede === true ? 'Conta conectada.' : '')
      carregar()
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [carregar])
  if (!d) return null

  const mudar = (id: string, campo: 'ativa' | 'perfil', valor: unknown) => {
    setD({ ...d, redes: d.redes.map((r) => (r.id === id ? { ...r, [campo]: valor } : r)) }); setSalvo(false)
  }
  const salvar = async () => {
    setMsg('')
    try {
      await api(`/api/redes/${empresaId}`, { metodo: 'PUT', corpo: { redes: d.redes.map(({ id, ativa, perfil }) => ({ id, ativa, perfil })) } })
      setSalvo(true); setMsg('Redes salvas.'); aoSalvar?.()
    } catch (x: any) { setMsg(x.message) }
  }
  const conectar = async (r: RedeCfg) => {
    if (!salvo) await salvar()
    const w = 560, h = 720
    window.open(`/api/redes/conectar/${r.conexao}?empresaId=${encodeURIComponent(empresaId)}`, 'viti-conexao',
      `width=${w},height=${h},left=${Math.max(0, (screen.width - w) / 2)},top=${Math.max(0, (screen.height - h) / 2)}`)
  }
  const desconectar = async (r: RedeCfg) => {
    const juntas = d.redes.filter((x) => x.conexao === r.conexao && x.status === 'conectada').map((x) => x.nome)
    if (!confirm(`Desconectar ${r.nomeConexao}? ${juntas.length > 1 ? `${juntas.join(' e ')} usam a mesma conexão e as duas param de publicar.` : 'As publicações nesta rede param até conectar de novo.'}`)) return
    await api(`/api/redes/${empresaId}/conexao/${r.conexao}`, { metodo: 'DELETE' }); carregar()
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
            <div className="titulo"><span className="rede-num">2.{i + 1}</span><h3 style={{ margin: 0 }}>{r.nome}</h3></div>
            {r.conexao && <span className={`chip ${r.status === 'conectada' ? 'aprovada' : r.status === 'expirada' ? 'erro' : ''}`}>
              {r.status === 'conectada' ? 'Conectada' : r.status === 'expirada' ? 'Conexão expirada' : 'Não conectada'}</span>}
          </div>
          <label className="campo">{r.campo}
            <input type="text" value={r.perfil} disabled={!d.podeEditar} onChange={(e) => mudar(r.id, 'perfil', e.target.value)} />
          </label>
          {r.conexao && (
            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              {r.status === 'conectada' && !r.dados?.paginas && <p className="sub" style={{ fontSize: 14, margin: 0 }}>Conta ligada: <strong>{contaLigada(r)}</strong>{r.conectadoEm && ` · desde ${new Date(r.conectadoEm).toLocaleDateString('pt-BR')}`}</p>}
              {r.status === 'conectada' && r.dados?.paginas && <EscolhaPagina r={r} empresaId={empresaId} podeEditar={d.podeEditar} aoMudar={carregar} />}
              <div className="acoes">
                {d.podeEditar && (r.conexaoDisponivel
                  ? <button type="button" className="btn pequeno primario" onClick={() => conectar(r)}>{r.status === 'conectada' ? 'Reconectar' : `Conectar com ${r.nomeConexao}`}</button>
                  : <button type="button" className="btn pequeno" disabled title="A Viti está concluindo a aprovação do app nesta rede">{`Conectar com ${r.nomeConexao}`}</button>)}
                {d.podeEditar && r.status === 'conectada' && <button type="button" className="btn pequeno" onClick={() => desconectar(r)}>Desconectar</button>}
              </div>
              <p className="sub" style={{ fontSize: 13, margin: 0 }}>
                {r.conexaoDisponivel
                  ? `Abre o login oficial do ${r.nomeConexao} numa janela pequena. Você autoriza lá e volta direto para cá. A Viti nunca vê a sua senha.`
                  : `Aguardando a aprovação do app da Viti no ${r.nomeConexao}. Deixe o perfil preenchido: quando liberar, é só clicar em conectar.`}
              </p>
            </div>
          )}
        </div>
      ))}

      {d.podeEditar && <div className="acoes"><button type="button" className="btn primario" disabled={salvo} onClick={salvar}>{salvo ? 'Redes salvas' : 'Salvar redes'}</button>{msg && <span className="rotulo">{msg}</span>}</div>}
    </div>
  )
}

// Meta: a conexão traz todas as Páginas autorizadas; aqui o cliente escolhe qual cada rede usa.
function EscolhaPagina({ r, empresaId, podeEditar, aoMudar }: { r: RedeCfg; empresaId: string; podeEditar: boolean; aoMudar: () => void }) {
  const paginas = (r.dados.paginas as { id: string; nome: string; instagram: string | null; igId: string | null }[])
    .filter((p) => r.id !== 'instagram' || p.igId)
  const [erro, setErro] = useState('')
  if (!paginas.length) return <div className="erro-msg">{r.id === 'instagram'
    ? 'Nenhuma Página autorizada tem Instagram profissional ligado. No Instagram, mude para conta profissional e ligue à Página do Facebook; depois clique em Reconectar.'
    : 'Nenhuma Página foi autorizada. Clique em Reconectar e marque a Página da empresa.'}</div>
  const escolher = async (paginaId: string) => {
    setErro('')
    try { await api(`/api/redes/${empresaId}/pagina`, { metodo: 'PUT', corpo: { rede: r.id, paginaId } }); aoMudar() } catch (x: any) { setErro(x.message) }
  }
  return (
    <label className="campo">{r.id === 'instagram' ? 'Perfil do Instagram que vai publicar' : 'Página do Facebook que vai publicar'}
      <select value={r.dados.paginaId ?? ''} disabled={!podeEditar} onChange={(e) => escolher(e.target.value)}>
        {paginas.map((p) => <option key={p.id} value={p.id}>{r.id === 'instagram' ? `@${p.instagram} (Página ${p.nome})` : p.nome}</option>)}
      </select>
      {erro && <span className="erro-msg">{erro}</span>}
    </label>
  )
}
