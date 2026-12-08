import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, NOME_REDE, NOME_STATUS } from '../api'
import Reagendar, { motivoSemReagendar, salvarAgenda } from '../components/Reagendar'

type PecaResumo = { id: string; tipo: string; rede: string | null; status: string }
type Item = {
  id: string; titulo: string; tema: string; publico: string; status: string; criadoEm: string; agendadaPara: string | null
  formatos: Record<string, string[]>; empresaId: string; empresaNome: string; pecas: PecaResumo[]
}

const SEMANA = ['SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.', 'DOM.']
const NOME_TIPO: Record<string, string> = { artigo: 'Artigo', carrossel: 'Carrossel', legenda: 'Legenda', video: 'Vídeo' }
const chave = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dataDe = (p: Item) => new Date(p.agendadaPara ?? p.criadoEm)
const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Situação da produção no caminho até o ar: gerada → aprovada → publicada.
function situacao(p: Item) {
  const pecas = p.pecas.filter((x) => x.tipo !== 'video')
  const n = pecas.length
  const conta = (...st: string[]) => pecas.filter((x) => st.includes(x.status)).length
  const geradas = conta('pronta', 'aprovada', 'publicada'), aprovadas = conta('aprovada', 'publicada'), publicadas = conta('publicada'), erros = conta('erro')
  const etapas = [
    { nome: 'Gerada', feitas: geradas },
    { nome: 'Aprovada', feitas: aprovadas },
    { nome: 'Publicada', feitas: publicadas },
  ]
  const texto =
    p.status === 'agendada' ? `Ainda não começou. A geração roda às ${hora(dataDe(p))}.`
    : erros ? `${erros} peça(s) com erro. Abra a produção para tentar de novo.`
    : publicadas === n && n ? 'Tudo publicado.'
    : publicadas ? `Publicada em parte: ${publicadas} de ${n} peças no ar.`
    : aprovadas === n && n ? 'Aprovada e não publicada. Aguardando a publicação.'
    : geradas === n && n ? `Não publicada. Aguardando aprovação (${aprovadas} de ${n} aprovadas).`
    : 'Não publicada. As peças ainda estão em produção.'
  const tom = erros ? 'erro' : publicadas === n && n ? 'publicada' : aprovadas === n && n ? 'aprovada' : 'pendente'
  return { etapas, n, texto, tom }
}

export default function Cronograma({ empresaId, verCliente }: { empresaId?: string; verCliente: boolean }) {
  const hoje = new Date()
  const [mes, setMes] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1))
  const [itens, setItens] = useState<Item[]>([])
  const [dia, setDia] = useState<Date | null>(null)
  const ir = useNavigate()
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<string | null>(null)
  const [reag, setReag] = useState<{ p: Item; inicial?: Date; aviso?: string } | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean; desfazer?: () => void } | null>(null)
  const tempoAviso = useRef<number | undefined>(undefined)
  const avisar = useCallback((a: typeof aviso) => {
    window.clearTimeout(tempoAviso.current); setAviso(a)
    if (a) tempoAviso.current = window.setTimeout(() => setAviso(null), 7000)
  }, [])

  // Grade de 6 semanas começando na segunda-feira, como a agenda do Google.
  const dias = useMemo(() => {
    const ini = new Date(mes); ini.setDate(1 - ((mes.getDay() + 6) % 7))
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(ini); d.setDate(ini.getDate() + i); return d })
  }, [mes])

  const carregar = useCallback(() => {
    const de = dias[0], ate = new Date(dias[41]); ate.setDate(ate.getDate() + 1)
    const q = new URLSearchParams({ de: de.toISOString(), ate: ate.toISOString(), ...(empresaId ? { empresaId } : {}) })
    return api<Item[]>(`/api/producoes?${q}`).then(setItens)
  }, [dias, empresaId])
  useEffect(() => { carregar() }, [carregar])

  const quando = (d: Date) => d.toLocaleString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const trocarData = (id: string, agendadaPara: string | null) => setItens((l) => l.map((x) => (x.id === id ? { ...x, agendadaPara } : x)))

  // Move para outro dia mantendo o horário. Horário que já passou abre a janela para escolher outro.
  const mover = async (p: Item, d: Date) => {
    const antes = dataDe(p)
    const nova = new Date(d); nova.setHours(antes.getHours(), antes.getMinutes(), 0, 0)
    if (chave(nova) === chave(antes)) return
    if (nova.getTime() < Date.now()) {
      const sugestao = new Date(); sugestao.setHours(sugestao.getHours() + 1, 0, 0, 0)
      return setReag({ p, inicial: chave(sugestao) === chave(d) ? sugestao : nova, aviso: `Às ${hora(antes)} de hoje já passou. Escolha outro horário.` })
    }
    const original = p.agendadaPara
    trocarData(p.id, nova.toISOString())
    try {
      const r = await salvarAgenda(p.id, nova)
      trocarData(p.id, r.agendadaPara)
      avisar({
        texto: `Movida para ${quando(nova)}.`,
        desfazer: async () => {
          avisar(null); trocarData(p.id, original)
          try { await salvarAgenda(p.id, original ? new Date(original) : null) } catch (x: any) { avisar({ texto: x.message, erro: true }); carregar() }
        },
      })
    } catch (x: any) { trocarData(p.id, original); avisar({ texto: x.message, erro: true }) }
  }
  const itemArrastado = arrastando ? itens.find((x) => x.id === arrastando) : undefined

  const porDia = useMemo(() => {
    const m: Record<string, Item[]> = {}
    for (const p of itens) (m[chave(dataDe(p))] ??= []).push(p)
    for (const k in m) m[k].sort((a, b) => dataDe(a).getTime() - dataDe(b).getTime())
    return m
  }, [itens])

  const mudarMes = (n: number) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1))
  const doDia = dia ? porDia[chave(dia)] ?? [] : []
  const passado = dia ? chave(dia) < chave(hoje) : false

  return (
    <>
      <div className="topo">
        <div><div className="eyebrow">Cronograma</div><h1>Agenda de produções</h1>
          <p className="sub">Clique num dia para ver o que está programado ou cadastrar uma produção. Para mudar a data, arraste a produção para outro dia ou use "Alterar data".</p></div>
      </div>

      <div className="cal-topo">
        <button className="btn" onClick={() => setMes(new Date(hoje.getFullYear(), hoje.getMonth(), 1))}>Hoje</button>
        <button className="seta" onClick={() => mudarMes(-1)} aria-label="Mês anterior">‹</button>
        <button className="seta" onClick={() => mudarMes(1)} aria-label="Próximo mês">›</button>
        <h2>{mes.toLocaleDateString('pt-BR', { month: 'long' })} de {mes.getFullYear()}</h2>
      </div>

      <div className="cal">
        {SEMANA.map((s) => <div key={s} className="cal-sem">{s}</div>)}
        {dias.map((d) => {
          const lista = porDia[chave(d)] ?? []
          const k = chave(d)
          const aceita = !!itemArrastado && k >= chave(hoje)
          const cls = `cal-dia${d.getMonth() !== mes.getMonth() ? ' fora' : ''}${k === chave(hoje) ? ' hoje' : ''}${alvo === k && aceita ? ' alvo' : ''}${itemArrastado && !aceita ? ' bloqueado' : ''}`
          return (
            <div key={k} className={cls} role="button" tabIndex={0} onClick={() => setDia(d)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDia(d) } }}
              aria-label={d.toLocaleDateString('pt-BR', { dateStyle: 'full' })}
              onDragOver={(e) => { if (!aceita) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (alvo !== k) setAlvo(k) }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo((a) => (a === k ? null : a)) }}
              onDrop={(e) => { e.preventDefault(); setAlvo(null); setArrastando(null); if (aceita && itemArrastado) mover(itemArrastado, d) }}>
              <span className="num">{d.getDate()}</span>
              {lista.slice(0, 3).map((p) => {
                const trava = motivoSemReagendar(p)
                return (
                  <span key={p.id} className={`cal-ev ${p.status}${arrastando === p.id ? ' arrastando' : ''}`}
                    title={`${p.titulo || p.tema}${trava ? `\n${trava}` : '\nArraste para outro dia para mudar a data.'}`}
                    draggable={!trava}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; setArrastando(p.id) }}
                    onDragEnd={() => { setArrastando(null); setAlvo(null) }}>
                    {hora(dataDe(p))} {verCliente ? `${p.empresaNome} · ` : ''}{p.titulo || p.tema}
                  </span>
                )
              })}
              {lista.length > 3 && <span className="cal-mais">+{lista.length - 3} produções</span>}
            </div>
          )
        })}
      </div>
      <div className="legenda-cal">
        <span style={{ ['--c' as any]: 'var(--texto-3)' }}>Agendada</span>
        <span style={{ ['--c' as any]: 'var(--aviso)' }}>Gerando</span>
        <span style={{ ['--c' as any]: 'var(--azul)' }}>Em revisão</span>
        <span style={{ ['--c' as any]: 'var(--ok)' }}>Aprovada ou publicada</span>
        <span style={{ ['--c' as any]: 'var(--vermelho)' }}>Erro</span>
      </div>

      {dia && (
        <div className="fundo-modal" onClick={() => setDia(null)}>
          <aside className="gaveta" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Produções do dia">
            <div className="gaveta-topo">
              <div><div className="eyebrow">{doDia.length ? `${doDia.length} produç${doDia.length > 1 ? 'ões' : 'ão'}` : 'Dia livre'}</div>
                <h2>{dia.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</h2></div>
              <button className="fechar" onClick={() => setDia(null)} aria-label="Fechar">×</button>
            </div>

            {doDia.map((p) => {
              const pecas = p.pecas.filter((x) => x.tipo !== 'legenda')
              const legendas = p.pecas.filter((x) => x.tipo === 'legenda')
              return (
                <div key={p.id} className="prod-dia">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'start' }}>
                    <div>
                      {verCliente && <div className="rotulo">{p.empresaNome}</div>}
                      <h3>{p.titulo || p.tema}</h3>
                    </div>
                    <span className={`chip ${p.status}`}>{NOME_STATUS[p.status] ?? p.status}</span>
                  </div>
                  <div className="sub" style={{ fontSize: 13 }}>
                    {p.agendadaPara ? `Produção agendada para ${hora(dataDe(p))}` : `Criada às ${hora(dataDe(p))}`}
                    {p.publico ? ` · ${p.publico}` : ''}
                  </div>
                  {(() => {
                    const st = situacao(p)
                    return (
                      <div className={`situacao ${st.tom}`}>
                        <div className="situacao-etapas">
                          {st.etapas.map((e) => (
                            <div key={e.nome} className={`situacao-etapa${st.n && e.feitas === st.n ? ' feita' : e.feitas ? ' parcial' : ''}`}>
                              <i />{e.nome}<small>{e.feitas}/{st.n}</small>
                            </div>
                          ))}
                        </div>
                        <p>{st.texto}</p>
                      </div>
                    )
                  })()}
                  <div>
                    <div className="rotulo" style={{ marginBottom: 4 }}>Peças</div>
                    <ul className="pub-lista">
                      {pecas.map((x) => (
                        <li key={x.id}><span>{NOME_TIPO[x.tipo] ?? x.tipo}{x.rede ? ` · ${NOME_REDE[x.rede] ?? x.rede}` : ''}</span>
                          <span className="pub-chips"><span className={`chip ${x.status}`}>{NOME_STATUS[x.status] ?? x.status}</span>
                            {x.status !== 'publicada' && <span className="chip nao-pub">Não publicada</span>}</span></li>
                      ))}
                      {legendas.map((x) => (
                        <li key={x.id}><span>Post · {NOME_REDE[x.rede ?? ''] ?? x.rede}</span>
                          <span className="pub-chips"><span className={`chip ${x.status}`}>{NOME_STATUS[x.status] ?? x.status}</span>
                            {x.status !== 'publicada' && <span className="chip nao-pub">Não publicada</span>}</span></li>
                      ))}
                      {p.pecas.length === 0 && <li><span className="sub">Nenhuma peça.</span></li>}
                    </ul>
                  </div>
                  <div className="acoes-prod">
                    <Link to={`/producao/${p.id}`} className="btn">Abrir produção</Link>
                    {motivoSemReagendar(p)
                      ? <span className="trava">{motivoSemReagendar(p)}</span>
                      : <button type="button" className="btn" onClick={() => setReag({ p })}>Alterar data</button>}
                  </div>
                </div>
              )
            })}

            {passado ? (
              !doDia.length && <p className="sub">Esse dia já passou. Escolha hoje ou um dia futuro para cadastrar uma produção.</p>
            ) : (
              <div>
                <button className="btn primario" onClick={() => ir(`/nova?data=${chave(dia)}`)}>＋ Cadastrar produção neste dia</button>
              </div>
            )}
          </aside>
        </div>
      )}

      {reag && <Reagendar producao={reag.p} inicial={reag.inicial} aviso={reag.aviso} aoFechar={() => setReag(null)}
        aoSalvar={(agendadaPara) => {
          trocarData(reag.p.id, agendadaPara); setReag(null)
          if (agendadaPara) { avisar({ texto: `Nova data: ${quando(new Date(agendadaPara))}.` }); if (dia) setDia(new Date(agendadaPara)) }
        }} />}

      {aviso && (
        <div className={`aviso-flutuante${aviso.erro ? ' erro' : ''}`} role="status">
          <span>{aviso.texto}</span>
          {aviso.desfazer && <button type="button" onClick={aviso.desfazer}>Desfazer</button>}
          <button type="button" aria-label="Fechar aviso" onClick={() => avisar(null)}>×</button>
        </div>
      )}
    </>
  )
}
