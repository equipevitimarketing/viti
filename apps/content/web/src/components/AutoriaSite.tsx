import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { confirmar } from './Confirmar'
import { Avatar } from './IconeRede'

// Autores e chamadas para ação dos artigos publicados no site.
// Ficam guardados uma vez aqui; cada produção já vem com o padrão marcado e pode trocar.

type Redes = { instagram?: string | null; whatsapp?: string | null; site?: string | null; linkedin?: string | null }
export type Autor = {
  id: string; nome: string; rotulo: string; cargo: string; foto: string | null; fotoArquivo?: string | null
  bio: string; perfilUrl: string | null; redes: Redes; padrao: boolean
}
export type Chamada = { id: string; nome: string; titulo: string; texto: string; botao: string; acao: 'formulario' | 'link'; link: string | null; padrao: boolean }
type Autoria = { autores: Autor[]; chamadas: Chamada[] }
type Resposta = { podeEditar: boolean; autoria: Autoria; importado: boolean }

const novoId = () => Math.random().toString(36).slice(2, 10)
const REDES: { chave: keyof Redes; nome: string; dica: string }[] = [
  { chave: 'instagram', nome: 'Instagram', dica: 'https://www.instagram.com/perfil' },
  { chave: 'whatsapp', nome: 'WhatsApp', dica: 'https://wa.me/5562999999999' },
  { chave: 'linkedin', nome: 'LinkedIn', dica: 'https://www.linkedin.com/in/perfil' },
  { chave: 'site', nome: 'Site', dica: 'https://www.seusite.com.br' },
]

export default function AutoriaSite({ empresaId }: { empresaId: string }) {
  const [r, setR] = useState<Resposta | null>(null)
  const [a, setA] = useState<Autoria | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')
  const arquivo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(() => api<Resposta>(`/api/site/${empresaId}/autoria`).then((x) => {
    setR(x); setA(x.autoria)
    if (x.importado) setMsg('Trouxemos o autor e a chamada que já aparecem nos artigos do site. Confira abaixo.')
  }).catch((x) => setErro(x.message)), [empresaId])
  useEffect(() => { carregar() }, [carregar])
  if (!r || !a) return erro ? <div className="erro-msg">{erro}</div> : null

  const mudou = JSON.stringify(a) !== JSON.stringify(r.autoria)
  const ed = r.podeEditar
  const mudaAutor = (id: string, p: Partial<Autor>) => setA({ ...a, autores: a.autores.map((x) => (x.id === id ? { ...x, ...p } : p.padrao ? { ...x, padrao: false } : x)) })
  const mudaChamada = (id: string, p: Partial<Chamada>) => setA({ ...a, chamadas: a.chamadas.map((x) => (x.id === id ? { ...x, ...p } : p.padrao ? { ...x, padrao: false } : x)) })
  const fotoDe = (x: Autor) => (x.fotoArquivo ? `/api/site/${empresaId}/autores/foto/${x.fotoArquivo}` : x.foto)

  const salvar = async () => {
    setErro(''); setMsg(''); setOcupado('salvar')
    try {
      const x = await api<{ autoria: Autoria }>(`/api/site/${empresaId}/autoria`, { metodo: 'PUT', corpo: a })
      setR({ ...r, autoria: x.autoria, importado: false }); setA(x.autoria); setAberto(null); setMsg('Autores e chamadas salvos.')
    } catch (x: any) { setErro(x.message) } finally { setOcupado('') }
  }
  const importar = async () => {
    if ((a.autores.length || a.chamadas.length) && !(await confirmar({
      eyebrow: 'Artigos', titulo: 'Trazer de novo do site?', botao: 'Trazer do site',
      topicos: ['Lemos o artigo mais recente do blog e trocamos a lista abaixo pelo autor e pela chamada que aparecem nele.', 'Nada é salvo até você clicar em Salvar.'],
    }))) return
    setErro(''); setMsg(''); setOcupado('importar')
    try {
      const x = await api<{ autoria: Autoria }>(`/api/site/${empresaId}/autoria/importar`, { corpo: {} })
      if (!x.autoria.autores.length && !x.autoria.chamadas.length) setMsg('Não achamos autor nem chamada nos artigos do site. Cadastre abaixo.')
      else { setA(x.autoria); setMsg('Trouxemos do site. Confira e salve.') }
    } catch (x: any) { setErro(x.message) } finally { setOcupado('') }
  }
  const enviarFoto = async (id: string, f: File) => {
    setErro(''); setOcupado(`foto:${id}`)
    try {
      const fd = new FormData(); fd.append('foto', f, f.name)
      const resp = await fetch(`/api/site/${empresaId}/autores/foto`, { method: 'POST', body: fd, credentials: 'same-origin' })
      const corpo = await resp.json().catch(() => ({}))
      if (!resp.ok) throw new Error(corpo.erro ?? 'Não deu para enviar a foto')
      mudaAutor(id, { fotoArquivo: corpo.fotoArquivo })
    } catch (x: any) { setErro(x.message) } finally { setOcupado('') }
  }
  const novoAutor = () => {
    const id = novoId()
    setA({ ...a, autores: [...a.autores, { id, nome: '', rotulo: 'Autor', cargo: '', foto: null, fotoArquivo: null, bio: '', perfilUrl: null, redes: {}, padrao: a.autores.length === 0 }] }); setAberto(id)
  }
  const novaChamada = () => {
    const id = novoId()
    setA({ ...a, chamadas: [...a.chamadas, { id, nome: '', titulo: '', texto: '', botao: '', acao: 'link', link: null, padrao: a.chamadas.length === 0 }] }); setAberto(id)
  }
  const tirar = async (tipo: 'autores' | 'chamadas', id: string, nome: string) => {
    if (!(await confirmar({ eyebrow: 'Artigos', titulo: `Remover ${nome || (tipo === 'autores' ? 'este autor' : 'esta chamada')}?`, tom: 'perigo', botao: 'Remover',
      topicos: ['Os artigos já publicados não mudam.', 'Só vale depois de clicar em Salvar.'] }))) return
    const lista = (a[tipo] as { id: string; padrao: boolean }[]).filter((x) => x.id !== id)
    if (lista.length && !lista.some((x) => x.padrao)) lista[0] = { ...lista[0], padrao: true }
    setA({ ...a, [tipo]: lista })
  }
  const okAutor = (x: Autor) => x.nome.trim() !== ''
  const okChamada = (x: Chamada) => x.titulo.trim() !== '' && x.botao.trim() !== '' && (x.acao === 'formulario' || !!x.link?.trim())
  const tudoOk = a.autores.every(okAutor) && a.chamadas.every(okChamada)

  return (
    <div className="autoria">
      <div className="autoria-cab">
        <div><strong>Autor e chamada no fim dos artigos</strong>
          <small>Entram no final de cada artigo, no mesmo visual do site. O padrão já vem marcado em cada produção e pode ser trocado lá.</small></div>
        {ed && <button type="button" className="btn pequeno" disabled={!!ocupado} onClick={importar}>{ocupado === 'importar' ? 'Lendo o site…' : 'Trazer do site'}</button>}
      </div>

      {msg && <div className="autoria-msg">{msg}</div>}
      <div className="autoria-grupo"><span className="rotulo">Autores</span>
        {a.autores.length === 0 && <p className="sub" style={{ fontSize: 14 }}>Nenhum autor. Sem autor, o artigo sai sem o cartão de autoria.</p>}
        {a.autores.map((x) => (
          <div key={x.id} className={`autoria-item${aberto === x.id ? ' aberto' : ''}`}>
            <button type="button" className="autoria-linha" onClick={() => setAberto(aberto === x.id ? null : x.id)}>
              {fotoDe(x) ? <img className="autoria-foto" src={fotoDe(x)!} alt="" /> : <Avatar nome={x.nome || '?'} tamanho={40} />}
              <span className="autoria-txt"><strong>{x.nome || 'Novo autor'}</strong><small>{x.cargo || x.rotulo}</small></span>
              {x.padrao && <span className="autoria-padrao">Padrão</span>}
              <i aria-hidden>{aberto === x.id ? '▾' : '▸'}</i>
            </button>
            {aberto === x.id && <fieldset className="autoria-form" disabled={!ed}>
              <div className="autoria-foto-campo">
                {fotoDe(x) ? <img className="autoria-foto grande" src={fotoDe(x)!} alt="" /> : <Avatar nome={x.nome || '?'} tamanho={72} />}
                <div style={{ display: 'grid', gap: 6, justifyItems: 'start' }}>
                  <button type="button" className="btn pequeno" disabled={ocupado === `foto:${x.id}`} onClick={() => { arquivo.current!.dataset.id = x.id; arquivo.current!.click() }}>
                    {ocupado === `foto:${x.id}` ? 'Enviando…' : fotoDe(x) ? 'Trocar foto' : 'Enviar foto'}</button>
                  {fotoDe(x) && <button type="button" className="site-ajuda-btn" onClick={() => mudaAutor(x.id, { foto: null, fotoArquivo: null })}>Tirar a foto</button>}
                  <small className="sub">JPG, PNG ou WebP, quadrada, até 2 MB.</small>
                </div>
              </div>
              <div className="grade-2">
                <label className="campo">Nome<input type="text" value={x.nome} onChange={(v) => mudaAutor(x.id, { nome: v.target.value })} /></label>
                <label className="campo">Cargo<input type="text" placeholder="CEO e fundador da empresa" value={x.cargo} onChange={(v) => mudaAutor(x.id, { cargo: v.target.value })} /></label>
                <label className="campo">Rótulo acima do nome<input type="text" placeholder="Autor" value={x.rotulo} onChange={(v) => mudaAutor(x.id, { rotulo: v.target.value })} /></label>
                <label className="campo">Link “Ver perfil completo”<input type="url" placeholder="https://www.seusite.com.br/nome" value={x.perfilUrl ?? ''} onChange={(v) => mudaAutor(x.id, { perfilUrl: v.target.value || null })} /></label>
              </div>
              <label className="campo">Mini bio<textarea rows={4} value={x.bio} onChange={(v) => mudaAutor(x.id, { bio: v.target.value })} /></label>
              <div className="grade-2">
                {REDES.map((n) => (
                  <label key={n.chave} className="campo">{n.nome}<input type="url" placeholder={n.dica} value={x.redes[n.chave] ?? ''} onChange={(v) => mudaAutor(x.id, { redes: { ...x.redes, [n.chave]: v.target.value || null } })} /></label>
                ))}
              </div>
              {ed && <div className="acoes">
                {!x.padrao && <button type="button" className="btn pequeno" onClick={() => mudaAutor(x.id, { padrao: true })}>Usar como padrão</button>}
                <button type="button" className="btn pequeno" onClick={() => tirar('autores', x.id, x.nome)}>Remover</button>
              </div>}
            </fieldset>}
          </div>
        ))}
        {ed && <button type="button" className="site-ajuda-btn" onClick={novoAutor}>+ Adicionar autor</button>}
      </div>

      <div className="autoria-grupo"><span className="rotulo">Chamadas para ação</span>
        {a.chamadas.length === 0 && <p className="sub" style={{ fontSize: 14 }}>Nenhuma chamada. Sem ela, o artigo termina no autor.</p>}
        {a.chamadas.map((x) => (
          <div key={x.id} className={`autoria-item${aberto === x.id ? ' aberto' : ''}`}>
            <button type="button" className="autoria-linha" onClick={() => setAberto(aberto === x.id ? null : x.id)}>
              <span className="autoria-cta-ico" aria-hidden>→</span>
              <span className="autoria-txt"><strong>{x.nome || x.titulo || 'Nova chamada'}</strong><small>{x.botao ? `Botão: ${x.botao}` : 'Sem botão ainda'}</small></span>
              {x.padrao && <span className="autoria-padrao">Padrão</span>}
              <i aria-hidden>{aberto === x.id ? '▾' : '▸'}</i>
            </button>
            {aberto === x.id && <fieldset className="autoria-form" disabled={!ed}>
              <div className="grade-2">
                <label className="campo">Nome interno (só aparece aqui)<input type="text" placeholder="Ex.: Diagnóstico gratuito" value={x.nome} onChange={(v) => mudaChamada(x.id, { nome: v.target.value })} /></label>
                <label className="campo">Texto do botão<input type="text" value={x.botao} onChange={(v) => mudaChamada(x.id, { botao: v.target.value })} /></label>
              </div>
              <label className="campo">Título<input type="text" value={x.titulo} onChange={(v) => mudaChamada(x.id, { titulo: v.target.value })} /></label>
              <label className="campo">Texto curto<textarea rows={3} value={x.texto} onChange={(v) => mudaChamada(x.id, { texto: v.target.value })} /></label>
              <div className="grade-2">
                <label className="campo">O botão…
                  <select value={x.acao} onChange={(v) => mudaChamada(x.id, { acao: v.target.value as Chamada['acao'] })}>
                    <option value="formulario">abre o formulário do site</option>
                    <option value="link">leva para um link</option>
                  </select>
                  {x.acao === 'formulario' && <small>Usa o mesmo formulário que os artigos atuais já abrem.</small>}
                </label>
                {x.acao === 'link' && <label className="campo">Link do botão<input type="url" placeholder="https://wa.me/55…" value={x.link ?? ''} onChange={(v) => mudaChamada(x.id, { link: v.target.value || null })} /></label>}
              </div>
              {ed && <div className="acoes">
                {!x.padrao && <button type="button" className="btn pequeno" onClick={() => mudaChamada(x.id, { padrao: true })}>Usar como padrão</button>}
                <button type="button" className="btn pequeno" onClick={() => tirar('chamadas', x.id, x.nome || x.titulo)}>Remover</button>
              </div>}
            </fieldset>}
          </div>
        ))}
        {ed && <button type="button" className="site-ajuda-btn" onClick={novaChamada}>+ Adicionar chamada</button>}
      </div>

      <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(v) => {
        const f = v.target.files?.[0]; const id = v.target.dataset.id; v.target.value = ''
        if (f && id) enviarFoto(id, f)
      }} />
      {erro && <div className="erro-msg">{erro}</div>}
      {ed && mudou && <div className="acoes">
        <button type="button" className="btn primario" disabled={!!ocupado || !tudoOk} onClick={salvar}>{ocupado === 'salvar' ? 'Salvando…' : 'Salvar autores e chamadas'}</button>
        {<button type="button" className="btn" onClick={() => { setA(r.autoria); setAberto(null) }}>Descartar mudanças</button>}
        {!tudoOk && <small className="sub">Falta nome do autor ou título, botão e link da chamada.</small>}
      </div>}
    </div>
  )
}
