import { useState } from 'react'
import { api, NOME_STATUS, type Peca } from '../api'
import { CampoTexto } from './Microfone'
import { confirmar } from './Confirmar'
import BotaoInterromper from './Interromper'
import PublicacaoSegura from './PublicacaoSegura'

const NOME_CENA: Record<string, string> = {
  manchete: 'Frase na tela', lista: 'Lista', numero: 'Número', comparacao: 'Comparação', tela_cheia: 'Tela cheia',
  destaque_fonte: 'Destaque da fonte', prova_fonte: 'Prova da fonte', mostrar_imagem: 'Imagem do fato', cta: 'Chamada',
  capa: 'Abertura', icones: 'Grade de ícones', hub: 'Recursos ligados', checklist: 'Passo a passo', fluxo: 'Fluxo', painel: 'Painel',
  colunas: 'Colunas', celular: 'Conversa no celular', janela: 'Tela do site', contraste: 'Virada', broll: 'Imagem de apoio', fonte: 'Print da fonte',
}

// Vídeo de opinião (com o apresentador) ou narrado: roteiro, andamento da montagem, prévia, download e aprovação.
// A publicação fica no cartão de cada rede, em Publicação (Publicacao.tsx).
export default function CartaoVideo({ peca, podeAprovar, aoMudar }: {
  peca: Peca; podeAprovar: boolean; aoMudar: () => void
}) {
  const [painel, setPainel] = useState<'ajuste' | 'refazer' | null>(null)
  const [pedido, setPedido] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState('')
  const c = peca.conteudo as { modo?: 'clone' | 'narrado'; roteiro?: any; render?: { status: string; etapa: string; progresso?: number; video?: string; capa?: string; duracao?: number; avisos?: string[]; erro?: string } } | null
  const r = c?.render
  const roteiro = c?.roteiro
  const pronto = r?.status === 'pronto' && r.video
  const andamento = ['na_fila', 'gerando'].includes(peca.status)
  // nova versão pedida: o roteiro antigo ainda está salvo até o novo ficar pronto
  const escrevendo = andamento && (!roteiro || !r || r.status === 'pronto' || r.status === 'erro')

  const acao = async (url: string, corpo?: unknown) => {
    setOcupado(true); setMsg('')
    try { await api(url, { metodo: 'POST', corpo }); setPainel(null); setPedido(''); aoMudar() }
    catch (e: any) { setMsg(e.message) }
    finally { setOcupado(false) }
  }
  const titulo = c?.modo === 'clone' ? 'Vídeo de opinião' : c?.modo === 'narrado' ? 'Vídeo narrado' : 'Vídeo'

  return (
    <div className="cartao peca">
      <div className="peca-topo">
        <div className="titulo">
          <h2>{titulo}</h2>
          <span className={`chip ${peca.status}`}>{NOME_STATUS[peca.status] ?? peca.status}</span>
          {peca.versao > 1 && <span className="versao">versão {peca.versao}</span>}
        </div>
        {andamento && <BotaoInterromper peca={peca} aoMudar={aoMudar} />}
        {!andamento && roteiro && (
          <div className="acoes">
            {pronto && <a className="btn pequeno" href={`/api/pecas/${peca.id}/video?baixar=1`}>Baixar MP4</a>}
            {peca.status !== 'aprovada' && peca.status !== 'publicada' && <>
              <button className="btn pequeno" disabled={ocupado} title="Monta de novo com o mesmo roteiro" onClick={() => acao(`/api/pecas/${peca.id}/remontar`)}>Montar de novo</button>
              <button className="btn pequeno" disabled={ocupado} onClick={() => setPainel((v) => (v === 'refazer' ? null : 'refazer'))}>Refazer</button>
              <button className="btn pequeno" disabled={ocupado} onClick={() => setPainel((v) => (v === 'ajuste' ? null : 'ajuste'))}>Pedir ajuste</button>
            </>}
            {podeAprovar && (peca.status === 'aprovada'
              ? <button className="btn pequeno" disabled={ocupado} onClick={() => acao(`/api/pecas/${peca.id}/desaprovar`)}>Reabrir</button>
              : peca.status !== 'publicada' && <button className="btn pequeno ok" disabled={ocupado || peca.status !== 'pronta'} onClick={() => acao(`/api/pecas/${peca.id}/aprovar`)}>Aprovar</button>)}
          </div>
        )}
      </div>

      {escrevendo && <div className="carregando">{peca.versao === 1 ? 'Escrevendo o roteiro e o plano de cenas…' : `Refazendo o roteiro${peca.pedidoAjuste ? `: “${peca.pedidoAjuste}”` : '…'}`}</div>}
      {!roteiro && peca.status === 'erro' && <div className="erro-msg">{peca.erro} <button className="btn pequeno" onClick={() => acao(`/api/pecas/${peca.id}/ajuste`, { pedido: 'Tente de novo.' })}>Tentar de novo</button></div>}

      {roteiro && !escrevendo && (
        <div className="video-peca">
          <div>
            {pronto
              ? <video key={r!.video} src={r!.video} poster={r!.capa} controls playsInline preload="metadata" />
              : <div className="video-vazio">
                  <div>
                    {r?.status === 'erro' ? <span className="erro-msg">{r.erro ?? peca.erro}</span> : <>{r?.etapa ?? 'Na fila da montagem'}…</>}
                    {r?.progresso != null && r.status !== 'erro' && <div className="barra"><i style={{ width: `${Math.round((r.progresso ?? 0) * 100)}%` }} /></div>}
                  </div>
                </div>}
            {pronto && <p className="sub" style={{ fontSize: 13, marginTop: 8 }}>{r!.duracao} s · 1080x1920 · legenda palavra por palavra</p>}
            {pronto && podeAprovar && (peca.status === 'aprovada' || peca.status === 'publicada') && <p className="sub" style={{ fontSize: 13, marginTop: 6 }}>Para publicar, use o cartão da rede em Publicação, logo abaixo.</p>}
            {msg && <p className="sub" style={{ fontSize: 13, marginTop: 8, wordBreak: 'break-all' }}>{msg}</p>}
          </div>
          <div>
            <div className="rotulo">Fala ({roteiro.fala.split(/\s+/).length} palavras)</div>
            <p className="roteiro-fala">{roteiro.fala}</p>
            <div className="rotulo" style={{ marginTop: 16 }}>Cenas</div>
            <ul className="cenas-video">
              {roteiro.cenas.map((s: any, i: number) => (
                <li key={i}><b>{NOME_CENA[s.tipo] ?? s.tipo}</b><span>“{s.inicio}”{s.linhas?.length ? ` · ${s.linhas.map((l: any) => l.texto).filter(Boolean).join(' / ')}` : s.itens?.length ? ` · ${s.itens.map((l: any) => l.texto).filter(Boolean).join(' / ')}` : ''}{s.numero ? ` · ${s.numero}` : ''}</span></li>
              ))}
            </ul>
            {!!r?.avisos?.length && <ul className="avisos-video">{r.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
            {pronto && <PublicacaoSegura pecaId={peca.id} versao={peca.versao} />}
          </div>
        </div>
      )}

      {painel && (
        <div className="ajuste">
          <p className="sub" style={{ fontSize: 13 }}>{painel === 'refazer' ? 'O roteiro atual é descartado, outro é escrito do zero e o vídeo é montado de novo.' : 'O roteiro e as cenas são ajustados e o vídeo é montado de novo.'}</p>
          <CampoTexto rows={3} autoFocus valor={pedido} aoMudar={setPedido} placeholder="Ex.: gancho mais forte, cite o número do processo que está na matéria, menos telas cheias." />
          <div className="acoes">
            {painel === 'ajuste'
              ? <button className="btn primario pequeno" disabled={ocupado || pedido.trim().length < 3} onClick={() => acao(`/api/pecas/${peca.id}/ajuste`, { pedido })}>Gerar nova versão</button>
              : <button className="btn primario pequeno" disabled={ocupado} onClick={async () => (await confirmar({ titulo: 'Refazer o vídeo do zero?', topicos: ['O roteiro atual é descartado e um novo vídeo é montado.', 'Leva alguns minutos. Você acompanha o andamento aqui e pode interromper para voltar ao vídeo atual.'], botao: 'Refazer do zero', tom: 'perigo' })) && acao(`/api/pecas/${peca.id}/refazer`, { comandos: pedido })}>Refazer do zero</button>}
            <button className="btn pequeno" onClick={() => setPainel(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  )
}
