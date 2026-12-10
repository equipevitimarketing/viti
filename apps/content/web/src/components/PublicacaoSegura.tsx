import { useEffect, useState } from 'react'
import { api } from '../api'

type Item = { item: string; estado: 'ok' | 'manual' | 'pendente' | 'nao_se_aplica'; detalhe: string }
type Dados = {
  apresentador: boolean
  redes: ('instagram' | 'facebook' | 'youtube' | 'tiktok')[]
  descricoes: Record<string, { titulo: string | null; texto: string }>
  fontes: { nome: string; url: string | null }[]
  arquivos: { srt: boolean; transcricao: boolean }
  schema: string | null
  autor: string | null
  checklist?: { grupo: string; itens: Item[] }[]
}
const NOME_REDE: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube Shorts', tiktok: 'TikTok' }
const MARCA: Record<Item['estado'], string> = { ok: '✓', manual: '!', pendente: '○', nao_se_aplica: '–' }

// Pacote de publicação do vídeo: descrição pronta por rede (resumo, fontes e aviso), legenda SRT, transcrição,
// código VideoObject para o site e, para a equipe, a conferência de publicação segura.
export default function PublicacaoSegura({ pecaId, versao }: { pecaId: string; versao: number }) {
  const [d, setD] = useState<Dados | null>(null)
  const [aberta, setAberta] = useState<string | null>(null)
  const [copiado, setCopiado] = useState('')
  useEffect(() => { api<Dados>(`/api/pecas/${pecaId}/publicacao-segura`).then(setD).catch(() => setD(null)) }, [pecaId, versao])
  if (!d) return null
  const copiar = async (chave: string, texto: string) => {
    try { await navigator.clipboard.writeText(texto); setCopiado(chave); setTimeout(() => setCopiado(''), 1800) } catch { /* sem permissão */ }
  }
  return (
    <div className="publicacao-segura">
      <div className="rotulo">Publicação</div>
      <div className="acoes" style={{ flexWrap: 'wrap', marginTop: 6 }}>
        {d.arquivos.srt && <a className="btn pequeno" href={`/api/pecas/${pecaId}/video/legenda.srt`}>Legenda SRT</a>}
        {d.arquivos.transcricao && <a className="btn pequeno" href={`/api/pecas/${pecaId}/video/transcricao.txt`}>Transcrição</a>}
        {d.redes.filter((r) => r !== 'facebook').map((r) => (
          <button key={r} className="btn pequeno" onClick={() => setAberta((v) => (v === r ? null : r))}>Descrição {NOME_REDE[r]}</button>
        ))}
        {d.schema && <button className="btn pequeno" onClick={() => copiar('schema', d.schema!)}>{copiado === 'schema' ? 'Copiado' : 'Código para o site'}</button>}
      </div>
      {aberta && d.descricoes[aberta] && (
        <div className="descricao-rede">
          {d.descricoes[aberta].titulo && <p><b>{d.descricoes[aberta].titulo}</b></p>}
          <pre>{d.descricoes[aberta].texto}</pre>
          <button className="btn pequeno" onClick={() => copiar(aberta, [d.descricoes[aberta].titulo, d.descricoes[aberta].texto].filter(Boolean).join('\n\n'))}>{copiado === aberta ? 'Copiado' : 'Copiar descrição'}</button>
        </div>
      )}
      {!!d.fontes.length && (
        <ul className="fontes-video">
          {d.fontes.map((f) => <li key={f.nome + (f.url ?? '')}>{f.url ? <a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a> : f.nome}</li>)}
        </ul>
      )}
      {d.checklist && (
        <div className="checklist-video">
          <div className="rotulo" style={{ marginTop: 12 }}>Publicação segura (só a equipe vê)</div>
          {d.checklist.map((g) => (
            <div key={g.grupo}>
              <div className="grupo">{g.grupo}</div>
              <ul>
                {g.itens.map((i) => (
                  <li key={i.item} className={i.estado}><span className="marca">{MARCA[i.estado]}</span><span><b>{i.item}</b>{i.detalhe}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
