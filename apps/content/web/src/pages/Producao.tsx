import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, NOME_REDE, NOME_STATUS, type Peca, type Producao } from '../api'
import { Slide } from '../components/Slide'
import { CampoTexto } from '../components/Microfone'
import AnexosProducao from '../components/Anexos'
import InsightsPeca from '../components/Insights'
import Publicacao from '../components/Publicacao'
import { CapaPrevia } from '../components/capaArtigo'
import CartaoVideo from '../components/Video'
import { confirmar } from '../components/Confirmar'
import { ListaLonga, TextoLongo } from '../components/TextoLongo'
import Reagendar, { motivoSemReagendar } from '../components/Reagendar'
import { useIntegracoes } from '../lib/integracoes'
import BotaoInterromper from '../components/Interromper'

const EM_ANDAMENTO = ['na_fila', 'gerando']

export default function ProducaoPagina({ contaId, comConfig = false }: { contaId?: string; comConfig?: boolean }) {
  const { id } = useParams()
  const [p, setP] = useState<Producao | null>(null)
  const [reagendar, setReagendar] = useState(false)

  const carregar = useCallback(() => api<Producao>(`/api/producoes/${id}`).then(setP), [id])
  // Integrações da empresa da produção: só aparece publicar onde ela já conectou.
  const { d: integ } = useIntegracoes(p?.empresa?.id)
  useEffect(() => { carregar() }, [carregar])

  // Atualiza a cada 2 s enquanto alguma peça está sendo gerada.
  const gerando = !p || (p.status !== 'agendada' && !p.estrategia) || p.pecas.some((x) => EM_ANDAMENTO.includes(x.status))
  // a montagem do vídeo leva minutos: consulta a cada 5 s
  const soVideo = !!p && p.pecas.every((x) => x.tipo === 'video' || !EM_ANDAMENTO.includes(x.status))
  useEffect(() => {
    if (!gerando) return
    const t = setInterval(carregar, soVideo ? 5000 : 2000)
    return () => clearInterval(t)
  }, [gerando, soVideo, carregar])

  if (!p) return null
  if (contaId && p.empresa && p.empresa.id !== contaId)
    return <div className="cartao vazio"><h2>Esta produção é de outro cliente</h2><p>Volte para a Viti para abrir produções de outras contas.</p></div>
  const podeAprovar = p.podeAprovar ?? false

  const pecasTexto = p.pecas.filter((x) => x.tipo !== 'video')
  const aprovadas = pecasTexto.filter((x) => x.status === 'aprovada').length
  const etapaAtual = !p.estrategia || gerando ? 1 : aprovadas < pecasTexto.length ? 2 : 3
  const artigo = p.pecas.find((x) => x.tipo === 'artigo')
  const carrossel = p.pecas.find((x) => x.tipo === 'carrossel')
  const video = p.pecas.find((x) => x.tipo === 'video')
  const legendas = p.pecas.filter((x) => x.tipo === 'legenda')

  return (
    <>
      <div className="topo">
        <div>
          <div className="eyebrow">Produção</div>
          <h1>{p.titulo || p.tema}</h1>
          <p className="sub">{p.empresa && <><strong>{p.empresa.nome}</strong> · </>}{p.publico}</p>
          {p.status === 'agendada' && p.agendadaPara && <p className="sub">Produção agendada para {new Date(p.agendadaPara).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.{' '}
            {!motivoSemReagendar(p) && <button type="button" className="link-acao" onClick={() => setReagendar(true)}>Alterar agendamento</button>}</p>}
          {reagendar && <Reagendar producao={p} aoFechar={() => setReagendar(false)} aoSalvar={() => { setReagendar(false); carregar() }} />}
        </div>
        <span className={`chip ${p.status}`}>{NOME_STATUS[p.status] ?? p.status}</span>
      </div>

      <div className="etapas">
        {['Perguntas', 'Geração', 'Revisão', 'Publicação'].map((e, i) => (
          <div key={e} className={`etapa${i < etapaAtual ? ' feita' : ''}${i === etapaAtual ? ' atual' : ''}`}>{e}</div>
        ))}
      </div>

      {!p.estrategia ? (
        <div className="cartao peca">{p.status === 'agendada' ? <p>A geração começa sozinha no dia e hora marcados.</p> : <div className="carregando">Montando a estratégia (ângulo, mensagens-chave e dados)…</div>}</div>
      ) : (
        <div className="cartao peca">
          <div className="peca-topo"><h2>Estratégia</h2><span className="rotulo">base de todas as peças</span></div>
          <div className="estrategia">
            <div><div className="rotulo">Ângulo</div><TextoLongo texto={p.estrategia.angulo} linhas={4} />
              <div className="rotulo" style={{ marginTop: 16 }}>Palavra-chave</div><p>{p.estrategia.palavraChave}</p></div>
            <div><div className="rotulo">Mensagens-chave</div><ul>{p.estrategia.mensagens.map((m: string) => <li key={m}>{m}</li>)}</ul>
              {p.estrategia.dados.length > 0 && <><div className="rotulo" style={{ marginTop: 16 }}>Dados usados</div>
                <ListaLonga itens={p.estrategia.dados} mostrar={3} item={(d: any) => <li key={d.fato}>{d.fato} <em>({d.fonte})</em></li>} /></>}</div>
          </div>
        </div>
      )}

      <AnexosProducao producaoId={p.id} />

      {artigo && <CartaoPeca peca={artigo} titulo="Artigo do blog" aoMudar={carregar} podeAprovar={podeAprovar}>
        {(c) => (
          <div className="artigo">
            <CapaPrevia producao={p} titulo={c.titulo} slug={c.slug} />
            <h1>{c.titulo}</h1>
            <div className="meta">/{c.slug} · {c.metaDescricao}</div>
            <div className="resumo">{c.resumo}</div>
            <div dangerouslySetInnerHTML={{ __html: c.html }} />
            {c.faq?.length > 0 && <><h2>Perguntas frequentes</h2>{c.faq.map((f: any) => <div key={f.pergunta}><h3>{f.pergunta}</h3><p>{f.resposta}</p></div>)}</>}
          </div>
        )}
      </CartaoPeca>}

      {carrossel && <CartaoPeca peca={carrossel} titulo="Carrossel" aoMudar={carregar} podeAprovar={podeAprovar}>
        {(c) => <div className="slides">{c.slides.map((s: any, i: number) => <Slide key={i} s={s} i={i} total={c.slides.length} marca={p.marca} modelo={c.modelo} />)}</div>}
      </CartaoPeca>}

      {legendas.length > 0 && (
        <div className="legendas peca">
          {legendas.map((l) => (
            <CartaoPeca key={l.id} peca={l} titulo={`Legenda · ${NOME_REDE[l.rede ?? ''] ?? l.rede}`} aoMudar={carregar} podeAprovar={podeAprovar} compacto>
              {(c) => <EditorLegenda key={l.versao} peca={l} conteudo={c} />}
            </CartaoPeca>
          ))}
        </div>
      )}

      {video && video.status !== 'aguardando_video' && (
        <CartaoVideo peca={video} podeAprovar={podeAprovar} aoMudar={carregar} integ={integ} comConfig={comConfig} empresaId={p.empresa?.id}
          legendaAprovada={!legendas.find((l) => l.rede === 'instagram') || ['aprovada', 'publicada'].includes(legendas.find((l) => l.rede === 'instagram')!.status)} />
      )}
      {video && video.status === 'aguardando_video' && (
        <div className="cartao peca">
          <div className="peca-topo"><div className="titulo"><h2>Vídeo</h2><span className={`chip ${video.status}`}>{NOME_STATUS[video.status]}</span></div></div>
          <div className="carregando">O envio do vídeo bruto e a edição com o Motion Fino entram na fase 4.</div>
        </div>
      )}

      <Publicacao producao={p} carrossel={carrossel} artigo={artigo} legenda={legendas.find((l) => l.rede === 'instagram')} legendaLinkedin={legendas.find((l) => l.rede === 'linkedin')} aprovadas={aprovadas} total={pecasTexto.length} aoMudar={carregar} comConfig={comConfig} />
    </>
  )
}

function CartaoPeca({ peca, titulo, aoMudar, children, compacto, podeAprovar }: {
  peca: Peca; titulo: string; aoMudar: () => void; children: (c: any) => React.ReactNode; compacto?: boolean; podeAprovar: boolean
}) {
  // Painel aberto: "ajuste" (parte da versão atual) ou "refazer" (gera do zero com os comandos).
  const [painel, setPainel] = useState<'ajuste' | 'refazer' | null>(null)
  const [pedido, setPedido] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // Carrossel: slides escolhidos para mudar (vazio = peça inteira).
  const [escolhidos, setEscolhidos] = useState<number[]>([])
  const totalSlides: number = peca.tipo === 'carrossel' ? peca.conteudo?.slides?.length ?? 0 : 0
  const parcial = escolhidos.length > 0 && escolhidos.length < totalSlides
  const alvo = parcial ? (escolhidos.length === 1 ? `o slide ${escolhidos[0]}` : `os slides ${escolhidos.slice(0, -1).join(', ')} e ${escolhidos[escolhidos.length - 1]}`) : 'a peça inteira'
  const marcar = (n: number) => setEscolhidos((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b)))

  const acao = async (url: string, corpo?: unknown) => {
    setOcupado(true)
    try { await api(url, { metodo: 'POST', corpo }); setPainel(null); setPedido(''); setEscolhidos([]); aoMudar() } finally { setOcupado(false) }
  }

  const pronta = peca.status === 'pronta'
  const abrir = (qual: 'ajuste' | 'refazer') => setPainel((v) => (v === qual ? null : qual))
  const andamento = EM_ANDAMENTO.includes(peca.status)

  return (
    <div className={compacto ? 'cartao legenda' : 'cartao peca'}>
      <div className="peca-topo">
        <div className="titulo">
          <h2 style={compacto ? { fontSize: 16 } : undefined}>{titulo}</h2>
          <span className={`chip ${peca.status}`}>{NOME_STATUS[peca.status] ?? peca.status}</span>
          {peca.versao > 1 && <span className="versao">versão {peca.versao}</span>}
        </div>
        {andamento && <BotaoInterromper peca={peca} aoMudar={aoMudar} />}
        {!andamento && peca.conteudo && (
          <div className="acoes">
            {(peca.status !== 'aprovada' || podeAprovar) &&
              <button className="btn pequeno" disabled={ocupado} title="Descarta esta versão e cria outra do zero com os seus comandos" onClick={() => abrir('refazer')}>Refazer</button>}
            {peca.status === 'aprovada'
              ? podeAprovar && <button className="btn pequeno" disabled={ocupado} onClick={() => acao(`/api/pecas/${peca.id}/desaprovar`)}>Reabrir</button>
              : <>
                  <button className="btn pequeno" disabled={ocupado} onClick={() => abrir('ajuste')}>Pedir ajuste</button>
                  {podeAprovar && <button className="btn pequeno ok" disabled={ocupado || !pronta} onClick={() => acao(`/api/pecas/${peca.id}/aprovar`)}>Aprovar</button>}
                </>}
          </div>
        )}
      </div>

      {andamento && <div className="carregando">{peca.versao === 1 ? 'Gerando…' : peca.refazer ? `Criando do zero${peca.pedidoAjuste ? `: “${peca.pedidoAjuste}”` : '…'}` : `Refazendo com o seu ajuste: “${peca.pedidoAjuste}”`}</div>}
      {peca.status === 'erro' && <div className="erro-msg">{peca.erro} <button className="btn pequeno" onClick={() => acao(`/api/pecas/${peca.id}/ajuste`, { pedido: 'Tente de novo.' })}>Tentar de novo</button></div>}
      {!andamento && peca.conteudo && children(peca.conteudo)}

      {painel && (
        <div className="ajuste">
          {totalSlides > 1 && (
            <div className="escolha-slides">
              <div className="rotulo">Onde aplicar</div>
              <div className="escolha-chips">
                <button type="button" className={`chip-slide todos${!parcial ? ' on' : ''}`} onClick={() => setEscolhidos([])}>Carrossel inteiro</button>
                {Array.from({ length: totalSlides }, (_, k) => k + 1).map((n) => (
                  <button type="button" key={n} className={`chip-slide${escolhidos.includes(n) ? ' on' : ''}`} onClick={() => marcar(n)}>Slide {n}</button>
                ))}
              </div>
              <p className="sub" style={{ fontSize: 13, margin: 0 }}>{parcial ? `Só ${alvo} muda${escolhidos.length > 1 ? 'm' : ''}. Os outros slides ficam exatamente como estão.` : 'Escolha um ou mais slides para mudar só eles, ou deixe no carrossel inteiro.'}</p>
            </div>
          )}
          {painel === 'refazer' && <p className="sub" style={{ fontSize: 13 }}>{parcial ? `${alvo.charAt(0).toUpperCase() + alvo.slice(1)} é recriado do zero.` : 'A versão atual é descartada e outra peça é criada do zero.'} Escreva o que a nova precisa ter, ou deixe vazio para uma versão totalmente diferente.</p>}
          <CampoTexto rows={3} autoFocus valor={pedido} aoMudar={setPedido}
            placeholder={painel === 'refazer' ? 'Ex.: abra com uma história de cliente, use fundo claro e 2 fotos da equipe, menos texto por slide.' : 'O que mudar? Ex.: tire o espaço vazio dos slides 2 e 6, deixe o gancho mais direto.'} />
          <InsightsPeca pecaId={peca.id} />
          <div className="acoes">
            {painel === 'ajuste'
              ? <button className="btn primario pequeno" disabled={ocupado || pedido.trim().length < 3} onClick={() => acao(`/api/pecas/${peca.id}/ajuste`, { pedido, slides: parcial ? escolhidos : undefined })}>{parcial ? `Ajustar ${alvo}` : 'Gerar nova versão'}</button>
              : <button className="btn primario pequeno" disabled={ocupado} onClick={async () => (await confirmar(parcial
                ? { eyebrow: titulo, titulo: `Refazer ${alvo} do zero?`, topicos: [`${alvo.charAt(0).toUpperCase() + alvo.slice(1)} é recriado do zero.`, 'Os outros slides continuam exatamente iguais.'], botao: `Refazer ${alvo}`, tom: 'perigo' }
                : { eyebrow: titulo, titulo: 'Refazer a peça do zero?', topicos: ['A versão atual é descartada e uma nova é criada.', <>Enquanto a nova é criada, dá para <strong>interromper e voltar para esta versão</strong>. Depois que a nova ficar pronta, esta não volta mais.</>], botao: 'Refazer do zero', tom: 'perigo' })) && acao(`/api/pecas/${peca.id}/refazer`, { comandos: pedido, slides: parcial ? escolhidos : undefined })}>{parcial ? `Refazer ${alvo}` : 'Refazer do zero'}</button>}
            <button className="btn pequeno" onClick={() => setPainel(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}

// Edição direta da legenda: salva ao sair do campo.
function EditorLegenda({ peca, conteudo }: { peca: Peca; conteudo: any }) {
  const [texto, setTexto] = useState(conteudo.texto)
  const [titulo, setTitulo] = useState(conteudo.titulo ?? '')
  const [salvo, setSalvo] = useState(true)
  const editavel = peca.status !== 'aprovada'

  const salvar = async () => {
    if (salvo) return
    await api(`/api/pecas/${peca.id}`, { metodo: 'PATCH', corpo: { conteudo: { ...conteudo, texto, titulo } } })
    setSalvo(true)
  }

  return (
    <>
      {peca.rede === 'youtube' && <input type="text" value={titulo} disabled={!editavel} onChange={(e) => { setTitulo(e.target.value); setSalvo(false) }} onBlur={salvar} style={{ marginBottom: 10 }} />}
      <textarea value={texto} disabled={!editavel} onChange={(e) => { setTexto(e.target.value); setSalvo(false) }} onBlur={salvar} />
      <div className="tags">{conteudo.hashtags.map((h: string) => `#${h}`).join(' ')}</div>
      {!salvo && <div className="rotulo" style={{ marginTop: 6 }}>alterações não salvas</div>}
    </>
  )
}
