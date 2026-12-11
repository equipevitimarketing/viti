import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { IconeRede } from './IconeRede'
import { gravarRascunho, lerRascunho } from '../lib/rascunho'
import { confirmar } from './Confirmar'
import AutoriaSite from './AutoriaSite'
import RetratoSite from './RetratoSite'

// Configuração do site do cliente para publicar artigos pelo cPanel.
// Três passos curtos: 1) acesso (site, servidor, usuário e chave de API), 2) o que a plataforma encontrou, 3) pronto.
// A senha do cPanel nunca é pedida: só uma chave de API, que vai cifrada e não volta para a tela.

type Config = {
  cpanel: { host: string; porta: number; usuario: string }; dominio: string; raiz: string; rota: 'htaccess' | 'pasta'
  pastaArtigos: string; modelo: string | null; blog: { arquivo: string; listaId: string; url: string | null } | null
  sitemap: string | null; pastaImagens: string; nomeSite: string; autor: string | null; categoria: string | null; tokenSalvo?: boolean
}
type Estado = { podeEditar: boolean; nomeEmpresa: string; status: string; config: Config | null; conectadoEm: string | null }
type Descoberta = { dominio: string; host: string; porta: number; achados: string[]; sugestao: Partial<Config> }

const vazio = (nome: string): Config => ({
  cpanel: { host: '', porta: 2083, usuario: '' }, dominio: '', raiz: '', rota: 'htaccess', pastaArtigos: 'artigos', modelo: null, blog: null,
  sitemap: null, pastaImagens: 'wp-content/uploads', nomeSite: nome, autor: null, categoria: null,
})

export default function SiteCpanel({ empresaId }: { empresaId: string }) {
  const [e, setE] = useState<Estado | null>(null)
  const [editando, setEditando] = useState(false)
  const [c, setC] = useState<Config | null>(null)
  const [token, setToken] = useState('')
  const [achados, setAchados] = useState<string[] | null>(null)
  const [avancado, setAvancado] = useState(false)
  const [ajuda, setAjuda] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')

  // Rascunho do que foi digitado (sem a chave), para não perder nada se a aba recarregar.
  type Rascunho = { c: Config; achados: string[] | null; editando: boolean }
  const chaveRascunho = `site:${empresaId}`
  const carregar = useCallback((usarRascunho = false) => api<Estado>(`/api/site/${empresaId}`).then((x) => {
    setE(x)
    const r = usarRascunho ? lerRascunho<Rascunho>(chaveRascunho) : null
    if (r) { setC(r.c); setAchados(r.achados); setEditando(r.editando); return }
    setC(x.config ?? vazio(x.nomeEmpresa)); setEditando(!x.config || x.status !== 'conectada')
  }), [empresaId, chaveRascunho])
  useEffect(() => { carregar(true) }, [carregar])
  useEffect(() => {
    if (!c || !e) return
    const mexeu = editando && JSON.stringify(c) !== JSON.stringify(e.config ?? vazio(e.nomeEmpresa))
    gravarRascunho(chaveRascunho, mexeu || achados ? { c: { ...c, tokenSalvo: undefined }, achados, editando } : null)
  }, [c, achados, editando, e, chaveRascunho])
  if (!e || !c) return null

  const conectado = e.status === 'conectada' && !!e.config
  const muda = (p: Partial<Config>) => setC({ ...c, ...p })
  const mudaCp = (p: Partial<Config['cpanel']>) => setC({ ...c, cpanel: { ...c.cpanel, ...p } })
  const temChave = token.trim() !== '' || !!e.config?.tokenSalvo
  const prontoParaProcurar = c.dominio.trim() && c.cpanel.host.trim() && c.cpanel.usuario.trim() && temChave
  const linkCpanel = c.cpanel.host ? `https://${c.cpanel.host.replace(/^https?:\/\//, '').split('/')[0].split(':')[0]}:2083/` : null

  const procurar = async () => {
    setErro(''); setMsg(''); setOcupado('procurar')
    try {
      const d = await api<Descoberta>(`/api/site/${empresaId}/descobrir`, { corpo: { dominio: c.dominio, host: c.cpanel.host, porta: c.cpanel.porta, usuario: c.cpanel.usuario, token: token.trim() || undefined } })
      setC({ ...c, ...d.sugestao, dominio: d.dominio, cpanel: { ...c.cpanel, host: d.host, porta: d.porta }, nomeSite: c.nomeSite || e.nomeEmpresa })
      setAchados(d.achados); setToken('')
      setE({ ...e, config: { ...(e.config ?? c), tokenSalvo: true } })
    } catch (x: any) { setErro(x.message) } finally { setOcupado('') }
  }
  const salvar = async () => {
    setErro(''); setOcupado('salvar')
    try {
      await api(`/api/site/${empresaId}`, { metodo: 'PUT', corpo: { ...c, host: c.cpanel.host, porta: c.cpanel.porta, usuario: c.cpanel.usuario, token: token.trim() || undefined } })
      setMsg('Site conectado. Os artigos aprovados já podem ser publicados.'); setAchados(null); setToken(''); gravarRascunho(chaveRascunho, null); await carregar(); setEditando(false)
    } catch (x: any) { setErro(x.message) } finally { setOcupado('') }
  }
  const desconectar = async () => {
    if (!(await confirmar({
      eyebrow: 'Site', titulo: 'Desconectar o site?', tom: 'perigo', botao: 'Desconectar',
      topicos: ['A chave de acesso ao cPanel é apagada daqui.', 'Os artigos param de ser publicados até conectar de novo.', <><strong>Nada muda no site:</strong> as páginas já publicadas continuam no ar.</>],
    }))) return
    await api(`/api/site/${empresaId}`, { metodo: 'DELETE' }); setMsg(''); carregar()
  }

  // --- Já conectado: resumo ---
  if (conectado && !editando) {
    const k = e.config!
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        <div className="conta-ligada">
          <span className="avatar" style={{ width: 44, height: 44 }}><IconeRede rede="site" tamanho={22} /></span>
          <div className="conta-ligada-txt">
            <strong>{k.dominio.replace(/^https?:\/\//, '')}</strong>
            <span>cPanel {k.cpanel.usuario}@{k.cpanel.host} · artigos em {k.rota === 'htaccess' ? `/${k.pastaArtigos} com rota no .htaccess` : 'pastas próprias'}</span>
          </div>
          <span className="conta-ok">Publicando por aqui</span>
        </div>
        <ul className="site-achados">
          <li>{k.modelo ? `Visual copiado de /${k.modelo}` : 'Página simples com a cor da marca (sem modelo do site)'}</li>
          <li>{k.blog ? `Entra no topo da lista do blog (${k.blog.url?.replace(k.dominio, '') || k.blog.arquivo})` : 'Sem lista de blog'}</li>
          <li>{k.sitemap ? `Entra no ${k.sitemap}` : 'Sem sitemap em arquivo'}</li>
        </ul>
        {msg && <span className="rotulo">{msg}</span>}
        {e.podeEditar && <div className="acoes">
          <button type="button" className="btn pequeno" onClick={() => { setEditando(true); setAchados(null) }}>Alterar</button>
          <button type="button" className="btn pequeno" onClick={desconectar}>Desconectar</button>
        </div>}
        <AutoriaSite empresaId={empresaId} />
        <RetratoSite empresaId={empresaId} podeEditar={e.podeEditar} />
      </div>
    )
  }

  if (!e.podeEditar) return <p className="sub" style={{ fontSize: 14 }}>O site ainda não foi conectado. Peça ao dono da conta para conectar.</p>

  return (
    <div className="site-assistente">
      {/* Passo 1: acesso */}
      {achados && <div className="site-passo feito">
        <div className="site-passo-cab"><span className="passo-n">✓</span><strong>Acesso ao cPanel</strong>
          <span className="rotulo" style={{ marginLeft: 'auto' }}>{c.cpanel.usuario}@{c.cpanel.host} · {c.dominio.replace(/^https?:\/\//, '')}</span></div>
      </div>}
      {!achados && <div className="site-passo">
        <div className="site-passo-cab"><span className="passo-n">1</span><strong>Acesso ao cPanel</strong></div>
        <div className="grade-2">
          <label className="campo">Endereço do site
            <input type="text" placeholder="www.seusite.com.br" value={c.dominio} onChange={(x) => muda({ dominio: x.target.value })} />
          </label>
          <label className="campo">Servidor do cPanel
            <input type="text" placeholder="srv123.prodns.com.br" value={c.cpanel.host} onChange={(x) => mudaCp({ host: x.target.value })} />
            <small>É o endereço que aparece no navegador quando você entra no cPanel. Pode colar o link inteiro.</small>
          </label>
          <label className="campo">Usuário do cPanel
            <input type="text" autoComplete="off" value={c.cpanel.usuario} onChange={(x) => mudaCp({ usuario: x.target.value.trim() })} />
          </label>
          <label className="campo">Chave de API do cPanel
            <input type="password" autoComplete="new-password" placeholder={e.config?.tokenSalvo ? 'Chave guardada (deixe vazio para manter)' : 'Cole a chave aqui'} value={token} onChange={(x) => setToken(x.target.value)} />
            <small>Não é a senha. A chave fica guardada cifrada e não aparece de novo.</small>
          </label>
        </div>
        <button type="button" className="site-ajuda-btn" onClick={() => setAjuda(!ajuda)}>{ajuda ? '▾' : '▸'} Como criar a chave de API (1 minuto)</button>
        {ajuda && <ol className="site-ajuda">
          <li>Entre no cPanel do site{linkCpanel && <> (<a href={linkCpanel} target="_blank" rel="noreferrer">abrir o cPanel</a>)</>}.</li>
          <li>Na seção <strong>Segurança</strong>, clique em <strong>Gerenciar tokens de API</strong> (em inglês, <em>Manage API Tokens</em>).</li>
          <li>Clique em <strong>Criar</strong>, dê o nome <strong>VitiCONTENT</strong> e marque <strong>“O token de API não expirará”</strong>.</li>
          <li>Clique em <strong>Criar</strong>, copie a chave que aparece (ela só é mostrada uma vez) e cole aqui.</li>
          <li>Para cortar o acesso a qualquer momento, apague o token lá no cPanel.</li>
        </ol>}
        <div className="acoes" style={{ marginTop: 12 }}>
          <button type="button" className="btn primario" disabled={!prontoParaProcurar || !!ocupado} onClick={procurar}>
            {ocupado === 'procurar' ? 'Conectando e procurando…' : 'Conectar e procurar o site'}</button>
          {conectado && <button type="button" className="btn" onClick={() => { gravarRascunho(chaveRascunho, null); setAchados(null); carregar() }}>Cancelar</button>}
        </div>
      </div>}

      {/* Passo 2: o que foi encontrado */}
      {achados && <div className="site-passo">
        <div className="site-passo-cab"><span className="passo-n">2</span><strong>O que encontramos no site</strong></div>
        <ul className="site-achados ok">{achados.map((a) => <li key={a}>{a}</li>)}</ul>
        <div className="grade-2">
          <label className="campo">Nome do site (vai no título das páginas)
            <input type="text" value={c.nomeSite} onChange={(x) => muda({ nomeSite: x.target.value })} />
          </label>
        </div>
        <button type="button" className="site-ajuda-btn" onClick={() => setAvancado(!avancado)}>{avancado ? '▾' : '▸'} Ajustes avançados (só se algo acima estiver errado)</button>
        {avancado && <div className="grade-2" style={{ marginTop: 8 }}>
          <label className="campo">Pasta do site no servidor
            <input type="text" value={c.raiz} onChange={(x) => muda({ raiz: x.target.value })} />
          </label>
          <label className="campo">Como o endereço do artigo funciona
            <select value={c.rota} onChange={(x) => muda({ rota: x.target.value as Config['rota'] })}>
              <option value="htaccess">Rota no .htaccess (site.com.br/artigo)</option>
              <option value="pasta">Pasta própria para cada artigo</option>
            </select>
          </label>
          {c.rota === 'htaccess' && <label className="campo">Pasta dos arquivos dos artigos
            <input type="text" value={c.pastaArtigos} onChange={(x) => muda({ pastaArtigos: x.target.value })} />
          </label>}
          <label className="campo">Página modelo (de onde vem o visual)
            <input type="text" placeholder="vazio = página simples com a cor da marca" value={c.modelo ?? ''} onChange={(x) => muda({ modelo: x.target.value || null })} />
          </label>
          <label className="campo">Arquivo da página do blog
            <input type="text" placeholder="vazio = não mexe no blog" value={c.blog?.arquivo ?? ''} onChange={(x) => muda({ blog: x.target.value ? { arquivo: x.target.value, listaId: c.blog?.listaId ?? '', url: c.blog?.url ?? null } : null })} />
          </label>
          {c.blog && <>
            <label className="campo">Id da lista de artigos no blog
              <input type="text" value={c.blog.listaId} onChange={(x) => muda({ blog: { ...c.blog!, listaId: x.target.value } })} />
            </label>
            <label className="campo">Endereço do blog no ar
              <input type="text" value={c.blog.url ?? ''} onChange={(x) => muda({ blog: { ...c.blog!, url: x.target.value || null } })} />
            </label>
          </>}
          <label className="campo">Sitemap
            <input type="text" placeholder="vazio = não mexe no sitemap" value={c.sitemap ?? ''} onChange={(x) => muda({ sitemap: x.target.value || null })} />
          </label>
          <label className="campo">Pasta das imagens
            <input type="text" value={c.pastaImagens} onChange={(x) => muda({ pastaImagens: x.target.value })} />
          </label>
          <label className="campo">Categoria no blog (opcional)
            <input type="text" value={c.categoria ?? ''} onChange={(x) => muda({ categoria: x.target.value || null })} />
          </label>
        </div>}
        <div className="site-seguranca">
          <strong>Como a publicação protege o site</strong>
          <span>Antes de gravar, guarda uma cópia do .htaccess, do sitemap e do blog. No .htaccess só mexe no bloco da VitiCONTENT, antes do WordPress. Depois confere o artigo, a home e as páginas antigas no ar. Se algo falhar, devolve os arquivos originais sozinha e mostra o motivo na produção.</span>
        </div>
        <div className="acoes" style={{ marginTop: 12 }}>
          <button type="button" className="btn primario" disabled={!!ocupado || !c.nomeSite.trim() || (!!c.blog && !c.blog.listaId)} onClick={salvar}>{ocupado === 'salvar' ? 'Salvando…' : 'Salvar e ativar a publicação'}</button>
          <button type="button" className="btn" onClick={() => setAchados(null)}>Voltar ao acesso</button>
        </div>
      </div>}

      {erro && <div className="erro-msg">{erro}</div>}
    </div>
  )
}
