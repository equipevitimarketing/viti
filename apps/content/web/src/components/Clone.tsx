import { useEffect, useState } from 'react'
import { api } from '../api'
import { confirmar } from './Confirmar'

type Avatar = { id: string; nome: string; tipo: string; foto: string | null; vozPadrao: string | null; status: string | null }
type Voz = { id: string; nome: string; idioma: string | null; status: string | null }
type Conexao = { estado: 'conectada' | 'nao_configurada'; origem: 'propria' | 'viti' | null; conta: string | null }
type Escolha = { avatarId: string | null; avatarNome: string | null; vozId: string | null; vozNome: string | null }
type Dados = { pronto: boolean; podeEditar: boolean; erro?: string; conexao: Conexao; escolha: Escolha; avatares: Avatar[]; vozes: Voz[] }

// Clone e voz desta empresa, em 3 passos: conexão própria, clone, voz. Só o root vê.
// Isolamento: cada empresa usa só a própria conexão. Sem ela, o bloco mostra "não configurado" e os
// vídeos com clone ou voz ficam indisponíveis para a empresa (nunca usam a conta de outra).
export default function ConfigClone({ empresaId, aoMudar }: { empresaId: string; aoMudar?: () => void }) {
  const [d, setD] = useState<Dados | null>(null)
  const [msg, setMsg] = useState('')
  const [chave, setChave] = useState('')
  const [trocando, setTrocando] = useState(false)
  const [testando, setTestando] = useState(false)
  const carregar = () => api<Dados>(`/api/heygen/${empresaId}`).then(setD).catch((e) => setMsg(e.message))
  useEffect(() => { setD(null); setMsg(''); setTrocando(false); setChave(''); carregar() }, [empresaId])
  if (!d) return msg ? <div className="cartao peca"><p className="erro-msg">{msg}</p></div> : null

  const conectada = d.conexao.estado === 'conectada'
  const interna = d.conexao.origem === 'viti'
  const salvar = async (escolha: Escolha) => {
    const antes = d.escolha
    setD({ ...d, escolha }); setMsg('')
    try {
      const r = await api<{ escolha: Escolha }>(`/api/heygen/${empresaId}`, { metodo: 'PUT', corpo: escolha })
      setD((x) => x && { ...x, escolha: r.escolha }); setMsg('Salvo.'); aoMudar?.()
    } catch (x: any) { setD((y) => y && { ...y, escolha: antes }); setMsg(x.message) }
  }
  const escolherAvatar = (a: Avatar) => {
    const voz = !d.escolha.vozId && a.vozPadrao ? d.vozes.find((v) => v.id === a.vozPadrao) : null
    salvar({ ...d.escolha, avatarId: a.id, avatarNome: a.nome, ...(voz ? { vozId: voz.id, vozNome: voz.nome } : a.vozPadrao && !d.escolha.vozId ? { vozId: a.vozPadrao, vozNome: 'voz padrão do clone' } : {}) })
  }
  const conectar = async (valor: string | null) => {
    if (valor === null && !(await confirmar({
      titulo: 'Desconectar a conta de vídeo?',
      topicos: ['O clone e a voz escolhidos para esta empresa são limpos.', 'Vídeos com clone ou voz ficam indisponíveis até conectar outra chave desta empresa.'],
      botao: 'Desconectar', tom: 'perigo',
    }))) return
    setTestando(true); setMsg('')
    try {
      await api(`/api/heygen/${empresaId}/chave`, { metodo: 'PUT', corpo: { chave: valor } })
      setChave(''); setTrocando(false)
      setMsg(valor ? 'Conta conectada. Escolha o clone e a voz.' : 'Conta desconectada.')
      await carregar(); aoMudar?.()
    } catch (x: any) { setMsg(x.message) }
    finally { setTestando(false) }
  }

  const prontoClone = !!d.escolha.avatarId
  const prontoVoz = !!d.escolha.vozId
  const situacao = !conectada ? 'Não configurado' : prontoClone && prontoVoz ? 'Pronto para vídeos' : prontoVoz ? 'Só vídeo narrado' : 'Falta escolher'
  const tomSituacao = !conectada ? 'off' : prontoVoz ? 'ok' : 'aviso'

  return (
    <div className="cartao peca identidade clone-bloco">
      <div className="peca-topo">
        <h2>Clone e voz</h2>
        <span className={`clone-situacao ${tomSituacao}`}>{situacao}</span>
      </div>
      <p className="sub" style={{ fontSize: 14 }}>Usados nos vídeos de opinião e narrados desta empresa. Cada empresa usa só a própria conta: nada é compartilhado entre clientes. Bloco visível só para o root.</p>
      {msg && <p className="rotulo" role="status">{msg}</p>}

      <section className="clone-passo">
        <div className="clone-passo-topo"><span className="clone-num">1</span><h3>Conta de vídeo desta empresa</h3></div>
        <div className="heygen-conexao">
          <div>
            <strong>{!conectada ? 'Não configurado' : interna ? 'Conta interna da Viti' : `Conta própria${d.conexao.conta ? ` · ${d.conexao.conta}` : ''}`}</strong>
            <small className="sub">{!conectada
              ? 'Esta empresa ainda não tem a conexão própria. Sem ela, os vídeos com clone e os narrados ficam indisponíveis para esta conta.'
              : interna ? 'Conexão do servidor, exclusiva da empresa Viti. Nenhum cliente usa esta conta.'
              : 'Vídeos desta empresa usam só os créditos, clones e vozes desta conta.'}</small>
          </div>
          {!trocando && <div className="acoes">
            <button type="button" className={`btn${conectada ? '' : ' primario'}`} onClick={() => { setTrocando(true); setMsg('') }}>{d.conexao.origem === 'propria' ? 'Trocar a chave' : 'Conectar a chave'}</button>
            {d.conexao.origem === 'propria' && <button type="button" className="btn" onClick={() => conectar(null)}>Desconectar</button>}
          </div>}
        </div>
        {trocando && (
          <form className="heygen-chave" onSubmit={(ev) => { ev.preventDefault(); conectar(chave) }}>
            <label className="campo">Chave da API da conta desta empresa
              <input type="password" autoComplete="off" spellCheck={false} value={chave} onChange={(ev) => setChave(ev.target.value)} placeholder="Cole a chave aqui" />
              <small className="sub">Na conta do HeyGen da empresa: Settings, API, copiar a chave. Ela é testada na hora, guardada cifrada e nunca volta para nenhuma tela. Trocar de conta limpa o clone e a voz escolhidos.</small>
            </label>
            <div className="acoes">
              <button className="btn primario" disabled={testando || chave.trim().length < 10}>{testando ? 'Testando…' : 'Testar e conectar'}</button>
              <button type="button" className="btn" onClick={() => { setTrocando(false); setChave('') }}>Cancelar</button>
            </div>
          </form>
        )}
        {d.erro && <p className="erro-msg">{d.erro}</p>}
      </section>

      <section className={`clone-passo${conectada ? '' : ' inativo'}`}>
        <div className="clone-passo-topo"><span className="clone-num">2</span><h3>Clone</h3>{d.escolha.avatarNome && <span className="sub">· {d.escolha.avatarNome}</span>}</div>
        {!conectada ? <p className="sub clone-vazio">Conecte a conta desta empresa para ver os clones dela.</p>
          : d.avatares.length === 0 ? <p className="sub clone-vazio">Nenhum clone próprio encontrado nesta conta. Sem clone, só o vídeo narrado fica disponível.</p> : (
          <div className="heygen-grade">
            {d.avatares.map((a) => (
              <button type="button" key={a.id} aria-pressed={d.escolha.avatarId === a.id} disabled={!d.podeEditar || (a.status != null && a.status !== 'completed')} className={`heygen-avatar${d.escolha.avatarId === a.id ? ' ativo' : ''}`} onClick={() => escolherAvatar(a)}>
                {a.foto ? <img src={a.foto} alt="" loading="lazy" /> : <span className="video-vazio" />}
                <span>{a.nome}</span>
                {a.status && a.status !== 'completed' && <small className="sub">{a.status}</small>}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className={`clone-passo${conectada ? '' : ' inativo'}`}>
        <div className="clone-passo-topo"><span className="clone-num">3</span><h3>Voz</h3></div>
        <label className="campo">
          <select className="selecao" disabled={!conectada || !d.podeEditar} value={d.escolha.vozId ?? ''} onChange={(e) => {
            const v = d.vozes.find((x) => x.id === e.target.value)
            salvar({ ...d.escolha, vozId: v?.id ?? (e.target.value || null), vozNome: v?.nome ?? null })
          }}>
            <option value="">{conectada ? 'Escolha a voz clonada' : 'Conecte a conta primeiro'}</option>
            {d.escolha.vozId && !d.vozes.some((v) => v.id === d.escolha.vozId) && <option value={d.escolha.vozId}>{d.escolha.vozNome ?? d.escolha.vozId}</option>}
            {d.vozes.map((v) => <option key={v.id} value={v.id} disabled={v.status != null && v.status !== 'ACTIVE'}>{v.nome}{v.idioma ? ` (${v.idioma})` : ''}{v.status && v.status !== 'ACTIVE' ? ` · ${v.status}` : ''}</option>)}
          </select>
          <small className="sub">A voz gera o áudio com o tempo de cada palavra (legenda sincronizada). No vídeo de opinião, o clone fala exatamente esse áudio.</small>
        </label>
      </section>
    </div>
  )
}
