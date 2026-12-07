import { useCallback, useEffect, useState } from 'react'
import { api, ErroApi, NOME_REDE, type Peca, type Producao } from '../api'
import { slidesEmJpeg } from './exportarSlides'

type Dados = {
  podePublicar: boolean
  redes: { rede: 'instagram' | 'facebook'; ativa: boolean; conectada: boolean; conta: string | null }[]
  publicacoes: { id: string; rede: string; status: string; link: string | null; erro: string | null; criadoEm: string }[]
}
const NOME: Record<string, string> = { ...NOME_REDE, facebook: 'Facebook' }

// Publica o carrossel aprovado no Instagram e na Página do Facebook do cliente, sempre com confirmação.
export default function Publicacao({ producao, carrossel, legenda, aprovadas, total, aoMudar }: {
  producao: Producao; carrossel?: Peca; legenda?: Peca; aprovadas: number; total: number; aoMudar: () => void
}) {
  const [d, setD] = useState<Dados | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [msg, setMsg] = useState('')
  const carregar = useCallback(() => api<Dados>(`/api/producoes/${producao.id}/publicacoes`).then(setD), [producao.id])
  useEffect(() => { carregar() }, [carregar])

  const okPeca = (x?: Peca) => !!x && ['aprovada', 'publicada'].includes(x.status)
  const prontoParaPublicar = okPeca(carrossel) && (!legenda || okPeca(legenda))
  const textoLegenda = legenda?.conteudo ? [legenda.conteudo.texto, (legenda.conteudo.hashtags ?? []).map((h: string) => `#${h}`).join(' ')].filter(Boolean).join('\n\n') : ''

  const publicar = async (r: Dados['redes'][number]) => {
    if (!carrossel?.conteudo) return
    const resumo = textoLegenda ? `\n\nLegenda:\n${textoLegenda.slice(0, 300)}${textoLegenda.length > 300 ? '…' : ''}` : '\n\n(sem legenda)'
    if (!confirm(`Publicar agora o carrossel de ${carrossel.conteudo.slides.length} slides no ${NOME[r.rede]} (${r.conta})? O post fica público na hora.${resumo}`)) return
    setMsg('')
    try {
      setOcupado(`${r.rede}:Preparando as imagens…`)
      const jpgs = await slidesEmJpeg(carrossel.conteudo.slides, producao.marca)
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
      <div className="publicar">
        {d && visiveis.map((r) => {
          const ja = feita(r.rede)
          const esta = ocupado.startsWith(`${r.rede}:`)
          return ja
            ? <a key={r.rede} className="btn ok" href={ja.link ?? '#'} target="_blank" rel="noreferrer">Publicado no {NOME[r.rede]} · ver post</a>
            : <button key={r.rede} className="btn primario" disabled={!!ocupado || !r.conectada || !prontoParaPublicar || !d.podePublicar}
                title={!r.conectada ? 'Conecte em Configurações, passo 2' : !prontoParaPublicar ? 'Aprove o carrossel e a legenda do Instagram' : !d.podePublicar ? 'Só quem aprova pode publicar' : undefined}
                onClick={() => publicar(r)}>{esta ? ocupado.split(':')[1] : `Publicar carrossel no ${NOME[r.rede]}${r.conta ? ` (${r.conta})` : ''}`}</button>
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
