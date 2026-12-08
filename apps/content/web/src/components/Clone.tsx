import { useEffect, useState } from 'react'
import { api } from '../api'

type Avatar = { id: string; nome: string; tipo: string; foto: string | null; vozPadrao: string | null; status: string | null }
type Voz = { id: string; nome: string; idioma: string | null; status: string | null }
type Dados = { pronto: boolean; podeEditar: boolean; erro?: string; conexao?: { propria: boolean; contaNome: string | null }; escolha: { avatarId: string | null; avatarNome: string | null; vozId: string | null; vozNome: string | null }; avatares: Avatar[]; vozes: Voz[] }

// Clone (avatar) e voz do HeyGen usados nos vídeos de opinião e narrados deste cliente.
export default function ConfigClone({ empresaId }: { empresaId: string }) {
  const [d, setD] = useState<Dados | null>(null)
  const [msg, setMsg] = useState('')
  const [chave, setChave] = useState('')
  const [enviando, setEnviando] = useState(false)
  const carregar = () => api<Dados>(`/api/heygen/${empresaId}`).then(setD).catch((e) => setMsg(e.message))
  useEffect(() => { carregar() }, [empresaId])
  if (!d) return msg ? <div className="cartao peca"><p className="erro-msg">{msg}</p></div> : null

  const salvar = async (escolha: Dados['escolha']) => {
    setD({ ...d, escolha }); setMsg('')
    try { await api(`/api/heygen/${empresaId}`, { metodo: 'PUT', corpo: escolha }); setMsg('Salvo.') }
    catch (x: any) { setMsg(x.message) }
  }
  const escolherAvatar = (a: Avatar) => {
    const voz = !d.escolha.vozId && a.vozPadrao ? d.vozes.find((v) => v.id === a.vozPadrao) : null
    salvar({ ...d.escolha, avatarId: a.id, avatarNome: a.nome, ...(voz ? { vozId: voz.id, vozNome: voz.nome } : a.vozPadrao && !d.escolha.vozId ? { vozId: a.vozPadrao, vozNome: 'voz padrão do clone' } : {}) })
  }

  const conectar = async () => {
    setEnviando(true); setMsg('')
    try { await api(`/api/heygen/${empresaId}/chave`, { metodo: 'PUT', corpo: { chave } }); setChave(''); setMsg('API do HeyGen conectada.'); await carregar() }
    catch (x: any) { setMsg(x.message) }
    setEnviando(false)
  }
  const desconectar = async () => {
    try { await api(`/api/heygen/${empresaId}/chave`, { metodo: 'DELETE' }); setMsg('Chave removida.'); await carregar() }
    catch (x: any) { setMsg(x.message) }
  }
  const propria = d.conexao?.propria

  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><h2>HeyGen: clone e voz</h2>{msg && <span className="rotulo">{msg}</span>}</div>
      <p className="sub" style={{ fontSize: 14 }}>Usados nos vídeos “Opinião com o meu clone” e “Narrado com motion”. Conecte a API da conta HeyGen do cliente para usar o clone dele. Sem chave própria, a plataforma usa a conta HeyGen da Viti.</p>
      {propria ? (
        <div className="conta-ligada" style={{ margin: '10px 0 14px' }}>
          <span>API conectada{d.conexao?.contaNome ? <>: <strong>{d.conexao.contaNome}</strong></> : null}</span>
          {d.podeEditar && <button type="button" className="btn" onClick={desconectar}>Desconectar</button>}
        </div>
      ) : d.podeEditar && (
        <div className="heygen-chave">
          <input type="password" autoComplete="off" placeholder="Cole a API key do HeyGen (Settings › API)" value={chave} onChange={(e) => setChave(e.target.value)} />
          <button type="button" className="btn primario" disabled={enviando || chave.trim().length < 10} onClick={conectar}>{enviando ? 'Testando…' : 'Conectar API'}</button>
          <small className="sub" style={{ flexBasis: '100%' }}>A chave é testada na hora e guardada cifrada no servidor. Ela não volta a aparecer na tela.</small>
        </div>
      )}
      {!d.pronto && <p className="sub" style={{ fontSize: 14 }}>Conecte a API acima para os clones e as vozes aparecerem aqui.</p>}
      {d.erro && <p className="erro-msg">{d.erro}</p>}
      {d.pronto && <>
        <div className="rotulo">Clone {d.escolha.avatarNome && <>· escolhido: <strong>{d.escolha.avatarNome}</strong></>}</div>
        {d.avatares.length === 0 ? <p className="sub" style={{ fontSize: 14 }}>Nenhum clone (avatar próprio) encontrado nessa conta do HeyGen. Crie o clone no HeyGen e recarregue esta página.</p> : (
          <div className="heygen-grade">
            {d.avatares.map((a) => (
              <button type="button" key={a.id} disabled={!d.podeEditar || (a.status != null && a.status !== 'completed')} className={`heygen-avatar${d.escolha.avatarId === a.id ? ' ativo' : ''}`} onClick={() => escolherAvatar(a)}>
                {a.foto ? <img src={a.foto} alt="" loading="lazy" /> : <span className="video-vazio" />}
                <span>{a.nome}</span>
                {a.status && a.status !== 'completed' && <small className="sub">{a.status}</small>}
              </button>
            ))}
          </div>
        )}
        <label className="campo" style={{ marginTop: 12 }}>Voz
          <select className="selecao" disabled={!d.podeEditar} value={d.escolha.vozId ?? ''} onChange={(e) => {
            const v = d.vozes.find((x) => x.id === e.target.value)
            salvar({ ...d.escolha, vozId: v?.id ?? (e.target.value || null), vozNome: v?.nome ?? null })
          }}>
            <option value="">Escolha a voz clonada</option>
            {d.escolha.vozId && !d.vozes.some((v) => v.id === d.escolha.vozId) && <option value={d.escolha.vozId}>{d.escolha.vozNome ?? d.escolha.vozId}</option>}
            {d.vozes.map((v) => <option key={v.id} value={v.id} disabled={v.status != null && v.status !== 'ACTIVE'}>{v.nome}{v.idioma ? ` (${v.idioma})` : ''}{v.status && v.status !== 'ACTIVE' ? ` · ${v.status}` : ''}</option>)}
          </select>
          <small className="sub">A voz gera o áudio com o tempo de cada palavra (legenda sincronizada). No vídeo com clone, o clone fala exatamente esse áudio.</small>
        </label>
      </>}
    </div>
  )
}
