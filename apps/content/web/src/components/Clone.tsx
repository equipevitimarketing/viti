import { useEffect, useState } from 'react'
import { api } from '../api'
import { confirmar } from './Confirmar'

type Avatar = { id: string; nome: string; tipo: string; foto: string | null; vozPadrao: string | null; status: string | null }
type Voz = { id: string; nome: string; idioma: string | null; status: string | null }
type Conexao = { origem: 'cliente' | 'viti' | null; conta: string | null }
type Dados = { pronto: boolean; podeEditar: boolean; erro?: string; conexao?: Conexao; escolha: { avatarId: string | null; avatarNome: string | null; vozId: string | null; vozNome: string | null }; avatares: Avatar[]; vozes: Voz[] }

// Conexão do HeyGen (chave da API do cliente ou conta da Viti), clone e voz usados nos vídeos deste cliente. Só o root vê.
export default function ConfigClone({ empresaId, aoMudar }: { empresaId: string; aoMudar?: () => void }) {
  const [d, setD] = useState<Dados | null>(null)
  const [msg, setMsg] = useState('')
  const [chave, setChave] = useState('')
  const [trocando, setTrocando] = useState(false)
  const [testando, setTestando] = useState(false)
  const carregar = () => api<Dados>(`/api/heygen/${empresaId}`).then(setD).catch((e) => setMsg(e.message))
  useEffect(() => { carregar() }, [empresaId])
  if (!d) return msg ? <div className="cartao peca"><p className="erro-msg">{msg}</p></div> : null

  const salvar = async (escolha: Dados['escolha']) => {
    setD({ ...d, escolha }); setMsg('')
    try { await api(`/api/heygen/${empresaId}`, { metodo: 'PUT', corpo: escolha }); setMsg('Salvo.'); aoMudar?.() }
    catch (x: any) { setMsg(x.message) }
  }
  const escolherAvatar = (a: Avatar) => {
    const voz = !d.escolha.vozId && a.vozPadrao ? d.vozes.find((v) => v.id === a.vozPadrao) : null
    salvar({ ...d.escolha, avatarId: a.id, avatarNome: a.nome, ...(voz ? { vozId: voz.id, vozNome: voz.nome } : a.vozPadrao && !d.escolha.vozId ? { vozId: a.vozPadrao, vozNome: 'voz padrão do clone' } : {}) })
  }

  const c = d.conexao
  const conectar = async (valor: string | null) => {
    if (valor === null && !(await confirmar({ titulo: 'Voltar para a conta da Viti?', topicos: ['O clone e a voz escolhidos para este cliente são limpos.', 'Os próximos vídeos usam a conta padrão da Viti.'], botao: 'Voltar para a Viti', tom: 'perigo' }))) return
    setTestando(true); setMsg('')
    try {
      await api(`/api/heygen/${empresaId}/chave`, { metodo: 'PUT', corpo: { chave: valor } })
      setChave(''); setTrocando(false)
      setMsg(valor ? 'Chave conectada. Escolha o clone e a voz abaixo.' : 'Voltou para a conta da Viti.')
      await carregar(); aoMudar?.()
    } catch (x: any) { setMsg(x.message) }
    finally { setTestando(false) }
  }
  return (
    <div className="cartao peca identidade">
      <div className="peca-topo"><h2>Clone e voz</h2>{msg && <span className="rotulo">{msg}</span>}</div>
      <p className="sub" style={{ fontSize: 14 }}>Usados nos vídeos “Opinião com o clone” e “Narrado com motion”. Só o root da Viti vê este bloco; o cliente não vê o nome do fornecedor.</p>
      <div className="heygen-conexao">
        <div>
          <div className="rotulo">Conta do HeyGen</div>
          <strong>{c?.origem === 'cliente' ? `Conta do cliente${c.conta ? ` · ${c.conta}` : ''}` : c?.origem === 'viti' ? 'Conta da Viti (padrão)' : 'Nenhuma conta conectada'}</strong>
          <small className="sub">{c?.origem === 'cliente' ? 'Vídeos deste cliente usam os créditos e os clones da conta dele.' : 'Para usar o clone e os créditos da conta do próprio cliente, cole a chave da API dele.'}</small>
        </div>
        {!trocando && <div className="acoes">
          <button type="button" className="btn" onClick={() => { setTrocando(true); setMsg('') }}>{c?.origem === 'cliente' ? 'Trocar a chave' : 'Conectar a chave do cliente'}</button>
          {c?.origem === 'cliente' && <button type="button" className="btn" onClick={() => conectar(null)}>Voltar para a conta da Viti</button>}
        </div>}
      </div>
      {trocando && (
        <form className="heygen-chave" onSubmit={(ev) => { ev.preventDefault(); conectar(chave) }}>
          <label className="campo">Chave da API do HeyGen
            <input type="password" autoComplete="off" spellCheck={false} value={chave} onChange={(ev) => setChave(ev.target.value)} placeholder="Cole a chave aqui" />
            <small className="sub">No HeyGen: Settings, API, copiar a chave. Ela é testada na hora, guardada cifrada e não aparece de novo em nenhuma tela. Trocar de conta limpa o clone e a voz escolhidos.</small>
          </label>
          <div className="acoes">
            <button className="btn primario" disabled={testando || chave.trim().length < 10}>{testando ? 'Testando…' : 'Testar e conectar'}</button>
            <button type="button" className="btn" onClick={() => { setTrocando(false); setChave('') }}>Cancelar</button>
          </div>
        </form>
      )}
      {!d.pronto && <p className="sub" style={{ fontSize: 14 }}>Conecte uma conta para os clones e as vozes aparecerem aqui.</p>}
      {d.erro && <p className="erro-msg">{d.erro}</p>}
      {d.pronto && <>
        <div className="rotulo">Clone {d.escolha.avatarNome && <>· escolhido: <strong>{d.escolha.avatarNome}</strong></>}</div>
        {d.avatares.length === 0 ? <p className="sub" style={{ fontSize: 14 }}>Nenhum clone (avatar próprio) encontrado na conta do HeyGen.</p> : (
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
