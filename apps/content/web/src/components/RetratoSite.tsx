import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

// Retrato do site: o que já está publicado (artigos, páginas, temas e arquivos).
// A plataforma consulta antes de cada artigo novo para não repetir assunto e linkar só o que existe.

type Pagina = {
  url: string; caminho: string; arquivo: string | null; status: number; tipo: 'artigo' | 'blog' | 'autor' | 'pagina'
  titulo: string; h1: string; palavrasChave: string[]; publicadoEm: string | null; modificadoEm: string | null; palavras: number
  sitemap: { lastmod: string | null } | null
}
type Retrato = { dominio: string; geradoEm: string; paginas: Pagina[]; avisos: string[] }
type Resposta = { retrato: Retrato | null; geradoEm: string | null; gerando: boolean }

const data = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('pt-BR') : '')

export default function RetratoSite({ empresaId, podeEditar }: { empresaId: string; podeEditar: boolean }) {
  const [r, setR] = useState<Resposta | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState(false)

  const carregar = useCallback(() => api<Resposta>(`/api/site/${empresaId}/retrato`).then(setR).catch((x) => setErro(x.message)), [empresaId])
  useEffect(() => { carregar() }, [carregar])

  const gerar = async () => {
    setOcupado(true); setErro('')
    try { const x = await api<{ retrato: Retrato; geradoEm: string }>(`/api/site/${empresaId}/retrato`, { corpo: {} }); setR({ retrato: x.retrato, geradoEm: x.geradoEm, gerando: false }); setAberto(true) }
    catch (x: any) { setErro(x.message) } finally { setOcupado(false) }
  }

  if (!r) return erro ? <div className="erro-msg">{erro}</div> : null
  const t = r.retrato
  const artigos = t?.paginas.filter((p) => p.tipo === 'artigo') ?? []
  const outras = t?.paginas.filter((p) => p.tipo !== 'artigo') ?? []
  const fora = t?.paginas.filter((p) => p.status !== 200) ?? []

  return (
    <div className="autoria">
      <div className="autoria-cab">
        <div><strong>Retrato do site</strong>
          <small>{t
            ? `${artigos.length} artigos e ${outras.length} páginas, lido em ${data(r.geradoEm)}. Consultado antes de cada artigo novo para não repetir assunto e linkar só o que existe.`
            : 'Ainda não lido. A plataforma lê o sitemap e as páginas (sem alterar nada) para não repetir assunto e linkar só o que existe.'}</small></div>
        {podeEditar && <button type="button" className="btn pequeno" disabled={ocupado || r.gerando} onClick={gerar}>
          {ocupado || r.gerando ? 'Lendo o site…' : t ? 'Atualizar' : 'Ler o site'}</button>}
      </div>
      {erro && <div className="erro-msg">{erro}</div>}
      {t && fora.length > 0 && <div className="autoria-msg">{fora.length} endereço(s) do sitemap não abriram: {fora.slice(0, 4).map((p) => `${p.caminho} (${p.status || 'sem resposta'})`).join(', ')}{fora.length > 4 ? '…' : ''}</div>}
      {t && <button type="button" className="site-ajuda-btn" onClick={() => setAberto(!aberto)}>{aberto ? 'Esconder a lista' : 'Ver a lista'}</button>}
      {t && aberto && <div style={{ overflowX: 'auto' }}>
        <table className="tabela-retrato" style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead><tr><th align="left">Endereço</th><th align="left">Título</th><th align="left">Palavra-chave</th><th align="left">Arquivo</th><th align="left">Data</th></tr></thead>
          <tbody>{[...artigos, ...outras].map((p) => (
            <tr key={p.url} style={{ borderTop: '1px solid var(--linha, #eee)' }}>
              <td><a href={p.url} target="_blank" rel="noreferrer">{p.caminho}</a>{p.tipo !== 'artigo' && <small className="sub"> · {p.tipo}</small>}</td>
              <td>{p.h1 || p.titulo}</td>
              <td>{p.palavrasChave[0] ?? ''}</td>
              <td><small>{p.arquivo ?? ''}</small></td>
              <td><small>{data(p.modificadoEm ?? p.publicadoEm ?? p.sitemap?.lastmod)}</small></td>
            </tr>))}</tbody>
        </table>
        <a className="site-ajuda-btn" href={`/api/site/${empresaId}/retrato?formato=md`} target="_blank" rel="noreferrer">Baixar o retrato completo (temas que se sobrepõem, artigos sem link)</a>
      </div>}
    </div>
  )
}
