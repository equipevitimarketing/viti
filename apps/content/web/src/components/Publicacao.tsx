import { useCallback, useEffect, useState } from 'react'
import { api, ErroApi, NOME_REDE, type Peca, type Producao } from '../api'
import { slidesEmJpeg } from './exportarSlides'
import { Avatar, IconeRede } from './IconeRede'

type Dados = {
  podePublicar: boolean
  redes: { rede: 'instagram' | 'facebook' | 'linkedin'; ativa: boolean; conectada: boolean; conta: string | null; foto: string | null }[]
  publicacoes: { id: string; rede: string; status: string; link: string | null; erro: string | null; criadoEm: string }[]
}
const NOME: Record<string, string> = { ...NOME_REDE, facebook: 'Facebook' }

// Publica o carrossel aprovado no Instagram e na Página do Facebook do cliente, sempre com confirmação.
export default function Publicacao({ producao, carrossel, legenda, legendaLinkedin, aprovadas, total, aoMudar }: {
  producao: Producao; carrossel?: Peca; legenda?: Peca; legendaLinkedin?: Peca; aprovadas: number; total: number; aoMudar: () => void
}) {
  const [d, setD] = useState<Dados | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [msg, setMsg] = useState('')
  const carregar = useCallback(() => api<Dados>(`/api/producoes/${producao.id}/publicacoes`).then(setD), [producao.id])
  useEffect(() => { carregar() }, [carregar])

  const okPeca = (x?: Peca) => !!x && ['aprovada', 'publicada'].includes(x.status)
  const legendaDe = (rede: string) => (rede === 'linkedin' && legendaLinkedin ? legendaLinkedin : legenda)
  const pronto = (rede: string) => { const l = legendaDe(rede); return okPeca(carrossel) && (!l || okPeca(l)) }
  const prontoParaPublicar = pronto('instagram')
  const textoDe = (rede: string) => { const l = legendaDe(rede); return l?.conteudo ? [l.conteudo.texto, (l.conteudo.hashtags ?? []).map((h: string) => `#${h}`).join(' ')].filter(Boolean).join('\n\n') : '' }

  const publicar = async (r: Dados['redes'][number]) => {
    if (!carrossel?.conteudo) return
    const t = textoDe(r.rede)
    const resumo = t ? `\n\nLegenda:\n${t.slice(0, 300)}${t.length > 300 ? '…' : ''}` : '\n\n(sem legenda)'
    if (!confirm(`Publicar agora o carrossel de ${carrossel.conteudo.slides.length} slides no ${NOME[r.rede]} (${r.conta})${r.rede === 'linkedin' ? ', como documento deslizável' : ''}? O post fica público na hora.${resumo}`)) return
    setMsg('')
    try {
      setOcupado(`${r.rede}:Preparando as imagens…`)
      const jpgs = await slidesEmJpeg(carrossel.conteudo.slides, producao.marca, carrossel.conteudo.modelo)
      setOcupado(`${r.rede}:Publicando no ${NOME[r.rede]}…`)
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

  const visiveis = d?.redes.filter((r) => r.ativa || r.conectada) ?? []
  const feita = (rede: string) => d?.publicacoes.find((x) => x.rede === rede && x.status === 'publicada')

  return (
    <div className="cartao peca">
      <div className="peca-topo"><h2>Publicação</h2><span className="rotulo">{aprovadas} de {total} peças aprovadas</span></div>
      {d && visiveis.length === 0 && <p className="sub" style={{ fontSize: 14 }}>Nenhuma rede ligada. Marque e conecte Instagram ou Facebook em Configurações, passo 2.</p>}
      <div className="pub-grade">
        {d && visiveis.map((r) => {
          const ja = feita(r.rede)
          const esta = ocupado.startsWith(`${r.rede}:`)
          const motivo = !r.conectada ? 'Conecte em Configurações, passo 2' : !pronto(r.rede) ? 'Aprove o carrossel e a legenda' : !d.podePublicar ? 'Só quem aprova pode publicar' : ''
          return (
            <div key={r.rede} className={`pub-rede${ja ? ' feita' : ''}${esta ? ' ocupada' : ''}`}>
              <div className="pub-cab"><IconeRede rede={r.rede} /><span>{NOME[r.rede]}</span>
                <em className={ja ? 'ok' : motivo ? '' : 'pronta'}>{ja ? 'Publicado' : esta ? 'Publicando' : motivo ? 'Aguardando' : 'Pronto'}</em></div>
              <div className="pub-conta">
                <Avatar foto={r.foto} nome={r.conta ?? NOME[r.rede]} tamanho={36} />
                <div><strong>{r.conta ?? 'Não conectado'}</strong><small>{ja ? `em ${new Date(ja.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : r.rede === 'linkedin' ? `Documento deslizável + legenda do ${legendaLinkedin ? 'LinkedIn' : 'Instagram'}` : 'Carrossel + legenda do Instagram'}</small></div>
              </div>
              {ja
                ? <a className="btn-pub ver" href={ja.link ?? '#'} target="_blank" rel="noreferrer"><span>Ver post publicado</span><i aria-hidden>↗</i></a>
                : <button className="btn-pub" disabled={!!ocupado || !!motivo} onClick={() => publicar(r)}>
                    <span>{esta ? ocupado.split(':')[1] : 'Publicar carrossel'}</span><i aria-hidden>{esta ? '' : '→'}</i>
                  </button>}
              {motivo && !ja && <small className="pub-motivo">{motivo}</small>}
            </div>
          )
        })}
      </div>
      {msg && <p className={msg.startsWith('Publicado') ? 'sub' : 'erro-msg'} style={{ fontSize: 14 }}>{msg}</p>}
      {!prontoParaPublicar && visiveis.length > 0 && <p className="sub" style={{ fontSize: 13 }}>Os botões liberam quando o carrossel e a legenda do Instagram estiverem aprovados. Nada é publicado sem você confirmar.</p>}
      {d && d.publicacoes.filter((x) => x.status === 'erro').slice(0, 3).map((x) => (
        <div key={x.id} className="erro-msg" style={{ fontSize: 13 }}>{NOME[x.rede]}, {new Date(x.criadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}: {x.erro}</div>
      ))}
    </div>
  )
}
