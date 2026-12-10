import { useCallback, useEffect, useState } from 'react'
import { api, ErroApi, NOME_REDE, type Peca, type Producao } from '../api'
import { slidesEmJpeg } from './exportarSlides'
import { capaEmJpeg, rotuloCapa } from './capaArtigo'
import { Avatar, IconeRede } from './IconeRede'
import { confirmar } from './Confirmar'
import ConviteIntegracao from './ConviteIntegracao'

type Dados = {
  podePublicar: boolean
  redes: { rede: 'instagram' | 'facebook' | 'linkedin'; ativa: boolean; conectada: boolean; conta: string | null; foto: string | null }[]
  site?: { configurado: boolean; dominio: string | null; autores?: { id: string; nome: string; padrao: boolean }[]
    chamadas?: { id: string; nome: string; titulo: string; texto: string; padrao: boolean }[]; opcoes?: OpcoesSite }
  publicacoes: { id: string; pecaId: string; rede: string; status: string; link: string | null; erro: string | null; criadoEm: string; etapas?: Etapa[] | null }[]
}
type OpcoesSite = { autorId?: string | null; chamadaId?: string | null; semChamada?: boolean; tituloChamada?: string | null; textoChamada?: string | null }
type Etapa = { nome: string; ok: boolean | null; detalhe?: string }
const NOME: Record<string, string> = { ...NOME_REDE, facebook: 'Facebook', site: 'Site' }

type Formato = 'carrossel' | 'post' | 'reels'
const FORMATOS_PUB: { id: Formato; nome: string }[] = [{ id: 'carrossel', nome: 'carrossel' }, { id: 'post', nome: 'post' }, { id: 'reels', nome: 'reels' }]

// Publica as peças aprovadas no site e em cada rede conectada, sempre com confirmação.
// Cada rede tem três botões (carrossel, post, reels); cada um só libera quando a produção tem aquela peça.
export default function Publicacao({ producao, carrossel, video, artigo, legenda, legendaLinkedin, aprovadas, total, aoMudar, comConfig = false }: {
  producao: Producao; carrossel?: Peca; video?: Peca; artigo?: Peca; legenda?: Peca; legendaLinkedin?: Peca; aprovadas: number; total: number; aoMudar: () => void
  comConfig?: boolean
}) {
  const [d, setD] = useState<Dados | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [msg, setMsg] = useState('')
  const carregar = useCallback(() => api<Dados>(`/api/producoes/${producao.id}/publicacoes`).then(setD), [producao.id])
  useEffect(() => { carregar() }, [carregar])

  // Autor e chamada deste artigo (o padrão do site vale quando nada foi escolhido).
  const [verChamada, setVerChamada] = useState(false)
  const mudaOpcoes = async (o: OpcoesSite) => {
    if (!d?.site) return
    const opcoes = { ...(d.site.opcoes ?? {}), ...o }
    setD({ ...d, site: { ...d.site, opcoes } })
    try { await api(`/api/producoes/${producao.id}/opcoes-site`, { metodo: 'PATCH', corpo: o }) } catch (x: any) { setMsg(x.message); carregar() }
  }

  const okPeca = (x?: Peca) => !!x && ['aprovada', 'publicada'].includes(x.status)
  const legendaDe = (rede: string) => (rede === 'linkedin' && legendaLinkedin ? legendaLinkedin : legenda)
  const pronto = (rede: string) => { const l = legendaDe(rede); return okPeca(carrossel) && (!l || okPeca(l)) }
  const prontoParaPublicar = pronto('instagram')
  const textoDe = (rede: string) => { const l = legendaDe(rede); return l?.conteudo ? [l.conteudo.texto, (l.conteudo.hashtags ?? []).map((h: string) => `#${h}`).join(' ')].filter(Boolean).join('\n\n') : '' }

  const videoPronto = !!video && (video.conteudo as { render?: { status?: string; video?: string } } | null)?.render?.status === 'pronto'
  const legendaOk = !legenda || okPeca(legenda)

  // Reels: o vídeo aprovado sai como Reels no Instagram ou como vídeo na Página do Facebook.
  const publicarReels = async (r: Dados['redes'][number]) => {
    if (!video || (r.rede !== 'instagram' && r.rede !== 'facebook')) return
    const t = textoDe('instagram')
    if (!(await confirmar({
      eyebrow: 'Publicação', titulo: r.rede === 'instagram' ? 'Publicar o Reels no Instagram?' : 'Publicar o vídeo no Facebook?', botao: 'Publicar agora',
      destaque: { rotulo: 'Conta', valor: r.conta ?? NOME[r.rede] },
      topicos: [r.rede === 'instagram' ? 'O vídeo sai como Reels no perfil conectado, com a legenda aprovada.' : 'O vídeo sai na Página conectada, com a legenda aprovada.', <><strong>Fica público na hora.</strong> Depois de publicado, só dá para apagar direto na rede.</>],
      previa: t ? { rotulo: 'Legenda', texto: t } : { rotulo: 'Legenda', texto: 'Sem legenda.' },
    }))) return
    setMsg('')
    try {
      setOcupado(`${r.rede}:reels:Publicando no ${NOME[r.rede]}…`)
      const x = await api<{ link?: string; aviso?: string }>(`/api/pecas/${video.id}/publicar-video`, { metodo: 'POST', corpo: { rede: r.rede } })
      setMsg(`Publicado no ${NOME[r.rede]}.${x?.aviso ? ` ${x.aviso}` : ''}`)
      aoMudar()
    } catch (x: any) { setMsg(x.message) } finally { setOcupado(''); carregar() }
  }

  const publicar = async (r: Dados['redes'][number]) => {
    if (!carrossel?.conteudo) return
    const t = textoDe(r.rede)
    if (!(await confirmar({
      eyebrow: 'Publicação', titulo: `Publicar o carrossel no ${NOME[r.rede]}?`, botao: 'Publicar agora',
      destaque: { rotulo: 'Conta', valor: r.conta ?? NOME[r.rede] },
      topicos: [
        `${carrossel.conteudo.slides.length} slides${r.rede === 'linkedin' ? ', como documento deslizável' : ''}, com a legenda aprovada.`,
        <><strong>O post fica público na hora.</strong> Depois de publicado, só dá para apagar direto na rede.</>,
      ],
      previa: t ? { rotulo: 'Legenda', texto: t } : { rotulo: 'Legenda', texto: 'Sem legenda.' },
    }))) return
    setMsg('')
    try {
      setOcupado(`${r.rede}:carrossel:Preparando as imagens…`)
      const jpgs = await slidesEmJpeg(carrossel.conteudo.slides, producao.marca, carrossel.conteudo.modelo)
      setOcupado(`${r.rede}:carrossel:Publicando no ${NOME[r.rede]}…`)
      const fd = new FormData()
      fd.append('rede', r.rede)
      jpgs.forEach((b, i) => fd.append('slides', b, `${i + 1}.jpg`))
      const resp = await fetch(`/api/pecas/${carrossel.id}/publicar`, { method: 'POST', body: fd, credentials: 'same-origin' })
      const corpo = await resp.json().catch(() => ({}))
      if (!resp.ok) throw new ErroApi(resp.status, corpo.erro ?? 'Não deu para publicar')
      setMsg(`Publicado no ${NOME[r.rede]}.`)
      aoMudar()
    } catch (x: any) { setMsg(x.message) } finally { setOcupado(''); carregar() }
  }

  // --- Artigo no site do cliente (cPanel) ---
  const [etapasSite, setEtapasSite] = useState<{ etapas: Etapa[]; titulo: string; erro?: boolean } | null>(null)
  const enviarSite = async (simular: boolean) => {
    if (!artigo?.conteudo || !d?.site?.dominio) return
    const endereco = `${d.site.dominio.replace(/\/$/, '')}/${artigo.conteudo.slug}`
    if (!simular && !(await confirmar({
      eyebrow: 'Publicação no site', titulo: `Publicar “${artigo.conteudo.titulo}”?`, botao: 'Publicar artigo',
      destaque: { rotulo: 'Endereço', valor: endereco },
      topicos: [
        <><strong>A página fica pública na hora</strong> e entra no blog e no sitemap do site.</>,
        'Antes de gravar, guardamos uma cópia de cada arquivo que muda.',
        'Se algo der errado, tudo volta como estava, sozinho.',
      ],
    }))) return
    setMsg(''); setEtapasSite(null)
    try {
      setOcupado(`site:${simular ? 'Simulando…' : 'Preparando a capa…'}`)
      const fd = new FormData()
      try { fd.append('capa', await capaEmJpeg(artigo.conteudo.titulo, producao.marca, d.site.dominio.replace(/^https?:\/\/(www\.)?/, ''), rotuloCapa(producao)), 'capa.jpg') } catch { /* sem capa, publica mesmo assim */ }
      if (!simular) setOcupado('site:Publicando e conferindo no ar…')
      const resp = await fetch(`/api/pecas/${artigo.id}/publicar-site${simular ? '?simular=1' : ''}`, { method: 'POST', body: fd, credentials: 'same-origin' })
      const corpo = await resp.json().catch(() => ({}))
      if (simular && resp.ok) {
        const p = corpo.plano
        setEtapasSite({ titulo: 'Simulação: nada foi gravado', etapas: [...corpo.etapas,
          { nome: 'Endereço', ok: true, detalhe: p.url }, { nome: 'Arquivo', ok: true, detalhe: p.arquivo },
          ...(p.rota ? [{ nome: 'Regra no .htaccess', ok: true, detalhe: p.rota }] : []),
          { nome: 'Sitemap', ok: true, detalhe: p.sitemap ? 'entra a URL nova' : 'sem mudança' },
          { nome: 'Lista do blog', ok: true, detalhe: p.blog ? 'entra no topo' : 'sem mudança' },
          ...(p.autor !== undefined ? [{ nome: 'Autor', ok: true, detalhe: p.autor ?? 'sem autor' }] : []),
          ...(p.chamada !== undefined ? [{ nome: 'Chamada no fim', ok: true, detalhe: p.chamada ?? 'sem chamada' }] : []),
          ...p.avisos.map((a: string) => ({ nome: 'Aviso', ok: null, detalhe: a }))] })
        return
      }
      if (!resp.ok) { setEtapasSite({ titulo: simular ? 'A simulação encontrou um problema' : 'A publicação parou', etapas: corpo.etapas ?? [], erro: true }); throw new ErroApi(resp.status, corpo.erro ?? 'Não deu para publicar') }
      setEtapasSite({ titulo: 'Publicado e conferido no ar', etapas: corpo.etapas })
      setMsg(`Publicado no site: ${corpo.link}${corpo.avisos?.length ? ` · ${corpo.avisos.join(' ')}` : ''}`)
      aoMudar()
    } catch (x: any) { setMsg(x.message) } finally { setOcupado(''); carregar() }
  }

  const feita = (rede: string, pecaId?: string) => d?.publicacoes.find((x) => x.rede === rede && x.status === 'publicada' && (!pecaId || x.pecaId === pecaId))
  const pecaDo = (f: Formato) => (f === 'carrossel' ? carrossel : f === 'reels' ? video : undefined)
  // Só aparecem as plataformas que a empresa já conectou (ou onde já houve publicação). O resto vira um convite discreto.
  const temPeca = !!carrossel || !!video
  const visiveis = d?.redes.filter((r) => (r.conectada && temPeca) || d.publicacoes.some((x) => x.rede === r.rede && x.status === 'publicada' && x.pecaId !== artigo?.id)) ?? []
  const mostraSite = !!artigo && (!!d?.site?.configurado || !!d?.publicacoes.some((x) => x.rede === 'site' && x.status === 'publicada'))
  const faltam = [
    ...(artigo && d && !mostraSite ? ['site'] : []),
    ...(temPeca && d ? d.redes.filter((r) => !r.conectada && !feita(r.rede) && (r.ativa || (producao.formatos[r.rede]?.length ?? 0) > 0 || (r.rede === 'facebook' && (producao.formatos.instagram?.length ?? 0) > 0))).map((r) => r.rede) : []),
  ]
  const nomes = faltam.map((x) => (x === 'site' ? 'o site' : NOME[x]))
  const textoConvite = `Conecte ${nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0]} para publicar ${faltam.length === 1 && faltam[0] === 'site' ? 'o artigo' : 'esta produção'} direto daqui.`

  return (
    <div className="cartao peca">
      <div className="peca-topo"><h2>Publicação</h2><span className="rotulo">{aprovadas} de {total} peças aprovadas</span></div>
      {d && visiveis.length === 0 && !mostraSite && faltam.length === 0 && <p className="sub" style={{ fontSize: 14 }}>Nada para publicar nesta produção.</p>}
      <div className="pub-grade">
        {d && mostraSite && (() => {
          const ja = feita('site')
          const esta = ocupado.startsWith('site:')
          const motivo = !d.site?.configurado ? 'Conecte o site em Configurações, passo 2' : !okPeca(artigo) ? 'Aprove o artigo' : !d.podePublicar ? 'Só quem aprova pode publicar' : ''
          return (
            <div className={`pub-rede${ja ? ' feita' : ''}${esta ? ' ocupada' : ''}`}>
              <div className="pub-cab"><IconeRede rede="site" /><span>Site</span>
                <em className={ja ? 'ok' : motivo ? '' : 'pronta'}>{ja ? 'Publicado' : esta ? 'Publicando' : motivo ? 'Aguardando' : 'Pronto'}</em></div>
              <div className="pub-conta">
                <Avatar nome={d.site?.dominio?.replace(/^https?:\/\/(www\.)?/, '') ?? 'Site'} tamanho={36} />
                <div><strong>{d.site?.dominio?.replace(/^https?:\/\//, '') ?? 'Não conectado'}</strong><small>{ja ? `em ${new Date(ja.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : `Artigo + capa, blog e sitemap · /${artigo.conteudo?.slug ?? ''}`}</small></div>
              </div>
              {d.site?.configurado && (() => {
                const s = d.site!, o = s.opcoes ?? {}
                const autores = s.autores ?? [], chamadas = s.chamadas ?? []
                const autorId = autores.find((x) => x.id === o.autorId)?.id ?? autores.find((x) => x.padrao)?.id ?? autores[0]?.id ?? ''
                const ch = o.semChamada ? null : chamadas.find((x) => x.id === o.chamadaId) ?? chamadas.find((x) => x.padrao) ?? chamadas[0] ?? null
                const bloqueado = !!ocupado || !d.podePublicar
                if (!autores.length && !chamadas.length) return <small className="pub-motivo">Sem autor e chamada cadastrados (Configurações, passo 2, Site / blog).</small>
                return (
                  <div className="pub-autoria">
                    {autores.length > 0 && <label className="campo">Autor
                      <select value={autorId} disabled={bloqueado} onChange={(x) => mudaOpcoes({ autorId: x.target.value })}>
                        {autores.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.padrao ? ' (padrão)' : ''}</option>)}
                      </select></label>}
                    {chamadas.length > 0 && <label className="campo">Chamada no fim
                      <select value={ch?.id ?? ''} disabled={bloqueado} onChange={(x) => mudaOpcoes(x.target.value ? { chamadaId: x.target.value, semChamada: false } : { semChamada: true })}>
                        {chamadas.map((x) => <option key={x.id} value={x.id}>{x.nome || x.titulo}{x.padrao ? ' (padrão)' : ''}</option>)}
                        <option value="">Sem chamada</option>
                      </select></label>}
                    {ch && <button type="button" className="site-ajuda-btn" onClick={() => setVerChamada(!verChamada)}>{verChamada ? '▾' : '▸'} Ajustar o texto da chamada só neste artigo</button>}
                    {ch && verChamada && <>
                      <label className="campo">Título<input type="text" disabled={bloqueado} placeholder={ch.titulo} defaultValue={o.tituloChamada ?? ''} onBlur={(x) => x.target.value !== (o.tituloChamada ?? '') && mudaOpcoes({ tituloChamada: x.target.value || null })} /></label>
                      <label className="campo">Texto<textarea rows={2} disabled={bloqueado} placeholder={ch.texto} defaultValue={o.textoChamada ?? ''} onBlur={(x) => x.target.value !== (o.textoChamada ?? '') && mudaOpcoes({ textoChamada: x.target.value || null })} /></label>
                      <small className="sub">Vazio usa o texto cadastrado.</small>
                    </>}
                  </div>
                )
              })()}
              {ja
                ? <a className="btn-pub ver" href={ja.link ?? '#'} target="_blank" rel="noreferrer"><span>Ver artigo no site</span><i aria-hidden>↗</i></a>
                : <button className="btn-pub" disabled={!!ocupado || !!motivo} onClick={() => enviarSite(false)}>
                    <span>{esta ? ocupado.split(':')[1] : 'Publicar artigo'}</span><i aria-hidden>{esta ? '' : '→'}</i>
                  </button>}
              {!ja && d.site?.configurado && <button type="button" className="site-ajuda-btn" disabled={!!ocupado} onClick={() => enviarSite(true)}>Simular antes (não grava nada)</button>}
              {ja && <button type="button" className="site-ajuda-btn" disabled={!!ocupado || !!motivo} onClick={() => enviarSite(false)}>Publicar de novo (atualiza a página)</button>}
              {motivo && !ja && <small className="pub-motivo">{motivo}</small>}
            </div>
          )
        })()}
        {d && visiveis.map((r) => {
          const esta = ocupado.startsWith(`${r.rede}:`)
          // Situação de cada botão: publicado (vira link), liberado, ou travado com o motivo (no título do botão).
          const botoes = FORMATOS_PUB.map((f) => {
            const peca = pecaDo(f.id)
            const ja = peca ? feita(r.rede, peca.id) : undefined
            const motivo = !peca ? `Esta produção não tem ${f.id === 'reels' ? 'vídeo' : f.nome}`
              : f.id === 'reels' && r.rede === 'linkedin' ? 'Vídeo no LinkedIn ainda não sai por aqui'
              : !r.conectada ? 'Conecte em Configurações, passo 2'
              : f.id === 'carrossel' && !pronto(r.rede) ? 'Aprove o carrossel e a legenda'
              : f.id === 'reels' && !videoPronto ? 'O vídeo ainda está sendo montado'
              : f.id === 'reels' && !okPeca(video) ? 'Aprove o vídeo'
              : f.id === 'reels' && !legendaOk ? 'Aprove a legenda do Instagram'
              : !d.podePublicar ? 'Só quem aprova pode publicar' : ''
            return { ...f, peca, ja, motivo }
          })
          const existentes = botoes.filter((b) => b.peca && !(b.id === 'reels' && r.rede === 'linkedin'))
          const feitas = existentes.filter((b) => b.ja)
          const liberados = existentes.filter((b) => !b.ja && !b.motivo)
          const tudoFeito = existentes.length > 0 && feitas.length === existentes.length
          const ultima = feitas.map((b) => b.ja!).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0]
          const pendente = existentes.find((b) => !b.ja && b.motivo)?.motivo
          const oQue = existentes.map((b) => (b.id === 'carrossel' && r.rede === 'linkedin' ? 'documento deslizável' : b.nome)).join(' e ')
          return (
            <div key={r.rede} className={`pub-rede${tudoFeito ? ' feita' : ''}${esta ? ' ocupada' : ''}`}>
              <div className="pub-cab"><IconeRede rede={r.rede} /><span>{NOME[r.rede]}</span>
                <em className={tudoFeito ? 'ok' : liberados.length ? 'pronta' : ''}>{tudoFeito ? 'Publicado' : esta ? 'Publicando' : liberados.length ? 'Pronto' : feitas.length ? 'Em parte' : 'Aguardando'}</em></div>
              <div className="pub-conta">
                <Avatar foto={r.foto} nome={r.conta ?? NOME[r.rede]} tamanho={36} />
                <div><strong>{r.conta ?? 'Não conectado'}</strong><small>{tudoFeito && ultima ? `em ${new Date(ultima.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : `${oQue ? oQue[0].toUpperCase() + oQue.slice(1) : 'Nada'} + legenda do ${r.rede === 'linkedin' && legendaLinkedin ? 'LinkedIn' : 'Instagram'}`}</small></div>
              </div>
              <div className="pub-botoes">
                {botoes.map((b) => {
                  const aqui = ocupado.startsWith(`${r.rede}:${b.id}:`)
                  if (b.ja) return (
                    <a key={b.id} className="btn-pub ver" href={b.ja.link ?? '#'} target="_blank" rel="noreferrer"><span>Ver {b.nome} publicado</span><i aria-hidden>↗</i></a>
                  )
                  return (
                    <button key={b.id} className={`btn-pub${b.peca ? '' : ' sem-peca'}`} disabled={!!ocupado || !!b.motivo} title={b.motivo}
                      onClick={() => (b.id === 'carrossel' ? publicar(r) : b.id === 'reels' ? publicarReels(r) : undefined)}>
                      <span>{aqui ? ocupado.split(':').slice(2).join(':') : `Publicar ${b.nome}`}</span><i aria-hidden>{aqui ? '' : '→'}</i>
                    </button>
                  )
                })}
              </div>
              {pendente && !tudoFeito && <small className="pub-motivo">{pendente}</small>}
            </div>
          )
        })}
      </div>
      {d && <div style={{ marginTop: 14 }}><ConviteIntegracao ids={faltam} texto={textoConvite} empresaId={producao.empresa?.id} comLink={comConfig} /></div>}
      {msg && <p className={msg.startsWith('Publicado') ? 'sub' : 'erro-msg'} style={{ fontSize: 14 }}>{msg}</p>}
      {(() => {
        const ult = d?.publicacoes.find((x) => x.rede === 'site')
        const mostrar = etapasSite ?? (ult?.etapas?.length && ult.status !== 'publicada' ? { titulo: ult.status === 'erro' ? 'Última tentativa no site parou' : 'Publicando no site…', etapas: ult.etapas, erro: ult.status === 'erro' } : null)
        if (!mostrar) return null
        return (
          <div className={mostrar.erro ? 'erro-msg' : 'sub'} style={{ fontSize: 14 }}>
            <strong>{mostrar.titulo}</strong>
            <ul className="site-etapas">{mostrar.etapas.map((e, i) => (
              <li key={i} className={e.ok === true ? 'ok' : e.ok === false ? 'falha' : 'andando'}>
                <i aria-hidden>{e.ok === true ? '✓' : e.ok === false ? '✕' : '•'}</i><b>{e.nome}</b>{e.detalhe && <small>{e.detalhe}</small>}
              </li>))}
            </ul>
          </div>
        )
      })()}
      {visiveis.length > 0 && ((!!carrossel && !prontoParaPublicar) || (!!video && !okPeca(video))) && <p className="sub" style={{ fontSize: 13 }}>Cada botão libera quando a peça dele e a legenda estiverem aprovadas. Nada é publicado sem você confirmar.</p>}
      {d && d.publicacoes.filter((x) => x.status === 'erro' && x.rede !== 'site').slice(0, 3).map((x) => (
        <div key={x.id} className="erro-msg" style={{ fontSize: 13 }}>{NOME[x.rede]}, {new Date(x.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: {x.erro}</div>
      ))}
    </div>
  )
}
