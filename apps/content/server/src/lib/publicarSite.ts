// Publica um artigo aprovado no site do cliente pelo cPanel, com segurança:
// 1. lê tudo e confere antes (endereço livre, como o site responde hoje);
// 2. grava com cópia de segurança (.htaccess, sitemap, blog) e edita o .htaccess só no bloco da VitiCONTENT;
// 3. confere no ar (artigo 200 com o título; home e páginas antigas respondendo como antes);
// 4. se algo falhar, devolve os arquivos originais sozinho e conta em qual passo parou.
import type { Autor, Chamada } from "./autoria.js";
import { Cpanel, ErroCpanel, consultar, type CredCpanel } from "./cpanel.js";
import {
  aplicarItemBlog, aplicarRotaHtaccess, aplicarSitemap, caminhoValido, datasDeHoje, escHtml, limparPasta, montarPagina,
  ErroSite, mioloDoModelo, rotasDoBloco, slugValido, urlsDoSitemap, type DadosArtigo,
} from "./site.js";
import { chamadaForaDoTema, consultarRetrato, trocarRelacionados, type Conflito, type Retrato } from "./retrato.js";

export type ConfigSite = {
  cpanel: { host: string; porta: number; usuario: string };
  dominio: string;              // https://www.exemplo.com.br
  raiz: string;                 // /home/usuario/public_html
  rota: "htaccess" | "pasta";   // htaccess: arquivo em pastaArtigos + regra; pasta: /<slug>/index.html
  pastaArtigos: string;         // relativo à raiz (ex. "lp")
  modelo: string | null;        // página de artigo existente usada como molde (relativo à raiz)
  blog: { arquivo: string; listaId: string; url: string | null } | null;
  sitemap: string | null;       // relativo à raiz (ex. "sitemap.xml")
  pastaImagens: string;         // relativo à raiz (ex. "wp-content/uploads"); a capa vai em AAAA/MM/
  nomeSite: string;
  autor: string | null;
  categoria: string | null;
};

export type Etapa = { nome: string; ok: boolean | null; detalhe?: string };
export type Plano = {
  url: string; arquivo: string; rota: string | null; sitemap: boolean; blog: boolean; capa: string | null; avisos: string[]; autor?: string | null; chamada?: string | null;
  // Do retrato do site: páginas com assunto parecido, links do "Leia também" e arquivos que a publicação toca.
  conflitos?: Conflito[]; relacionados?: string[]; arquivosAfetados?: string[];
};

export class ErroPublicacao extends Error {
  constructor(msg: string, public etapas: Etapa[], public restaurado: boolean) { super(msg); }
}

export const MARCA_VITI = "<!-- Publicado pela VitiCONTENT -->";

const juntar = (...p: string[]) => p.map((x, i) => (i === 0 ? x.replace(/\/+$/, "") : limparPasta(x))).filter(Boolean).join("/");
const separar = (caminho: string) => { const i = caminho.lastIndexOf("/"); return { dir: caminho.slice(0, i), arquivo: caminho.slice(i + 1) }; };
const carimbo = () => new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
const semBarra = (u: string) => u.replace(/\/+$/, "");
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function validarConfig(c: ConfigSite) {
  for (const [nome, v] of [["pasta dos artigos", c.pastaArtigos], ["página modelo", c.modelo ?? ""], ["arquivo do blog", c.blog?.arquivo ?? ""], ["sitemap", c.sitemap ?? ""], ["pasta das imagens", c.pastaImagens]] as const)
    if (!caminhoValido(v)) throw new ErroCpanel(`Caminho inválido em "${nome}": ${v}`);
  if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(semBarra(c.dominio))) throw new ErroCpanel("Endereço do site inválido. Use só o domínio, ex. https://www.exemplo.com.br");
  if (!c.raiz.startsWith("/") || c.raiz.includes("..")) throw new ErroCpanel("Pasta do site inválida.");
}

// Página simples para sites que não têm um artigo modelo: cabeçalho com o nome, texto legível, cor da marca.
export function modeloPadrao(nomeSite: string, cor: string | null, dominio: string) {
  const c = /^#[0-9a-f]{3,8}$/i.test(cor ?? "") ? cor : "#b3122e";
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(nomeSite)}</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d1f24;background:#fff;line-height:1.7}
header,footer{padding:18px 24px;border-bottom:1px solid #eee}footer{border-top:1px solid #eee;border-bottom:0;color:#666;font-size:14px}
header a{color:#1d1f24;text-decoration:none;font-weight:700}
.wrap{max-width:760px;margin:0 auto;padding:32px 24px 64px}
.crumbs{font-size:13px;color:#777}.crumbs a{color:#777}
h1{font-size:clamp(28px,5vw,42px);line-height:1.15;margin:.4em 0}
h2{margin-top:2em;line-height:1.25}h3{line-height:1.3}
.sub{font-size:19px;color:#444}.meta{font-size:14px;color:#777;border-left:3px solid ${c};padding-left:10px}
.cover img{width:100%;height:auto;border-radius:10px}
a{color:${c}}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px}
</style>
</head>
<body>
<header><a href="${dominio}/">${escHtml(nomeSite)}</a></header>
<main><article class="wrap">
</article></main>
<footer>© ${new Date().getFullYear()} ${escHtml(nomeSite)}</footer>
</body>
</html>
`;
}

type Alteracao = { dir: string; arquivo: string; original: string | null };

export async function publicarArtigo(opcoes: {
  cfg: ConfigSite; token: string; artigo: DadosArtigo; capa: Buffer | null; palavraChave?: string; corMarca?: string | null;
  simular?: boolean; aoAvancar?: (etapas: Etapa[]) => void;
  // Autor e chamada escolhidos (undefined = mantém os blocos do modelo como estão).
  autoria?: { autor: Autor | null; chamada: Chamada | null; fotoAutor?: { nome: string; dados: Buffer; mime: string } | null };
  // Retrato do site (o mais recente): confere canibalização e troca o "Leia também" herdado do modelo.
  retrato?: Retrato | null;
}): Promise<{ url: string; etapas: Etapa[]; plano: Plano }> {
  const { cfg, artigo } = opcoes;
  const etapas: Etapa[] = [];
  const marcar = (nome: string, ok: boolean | null, detalhe?: string) => {
    const e = etapas.find((x) => x.nome === nome);
    if (e) Object.assign(e, { ok, detalhe }); else etapas.push({ nome, ok, detalhe });
    opcoes.aoAvancar?.(etapas);
  };
  const feitas: Alteracao[] = [];
  let gravou = false;

  const cp = new Cpanel({ ...cfg.cpanel, token: opcoes.token } as CredCpanel);
  const dominio = semBarra(cfg.dominio);
  const raiz = cfg.raiz.replace(/\/+$/, "");
  const slug = artigo.slug;
  const url = `${dominio}/${slug}`;
  const datas = datasDeHoje();

  try {
    // --- 1. Conferências antes de mexer em qualquer coisa ---
    marcar("Conectar ao cPanel", null);
    validarConfig(cfg);
    if (!slugValido(slug)) throw new ErroCpanel(`O endereço do artigo (/${slug}) tem caracteres inválidos. Use só letras minúsculas, números e hífens.`);
    await cp.listar(raiz);
    marcar("Conectar ao cPanel", true, `${cfg.cpanel.usuario}@${cfg.cpanel.host}`);

    marcar("Ler os arquivos do site", null);
    const destinoArtigo = cfg.rota === "htaccess" ? juntar(raiz, cfg.pastaArtigos, `${slug}.html`) : juntar(raiz, slug, "index.html");
    const art = separar(destinoArtigo);
    const [htaccess, sitemap, blog, modeloSite, existente] = await Promise.all([
      cfg.rota === "htaccess" ? cp.ler(raiz, ".htaccess") : Promise.resolve(null),
      cfg.sitemap ? cp.ler(...Object.values(separar(juntar(raiz, cfg.sitemap))) as [string, string]) : Promise.resolve(null),
      cfg.blog ? cp.ler(...Object.values(separar(juntar(raiz, cfg.blog.arquivo))) as [string, string]) : Promise.resolve(null),
      cfg.modelo ? cp.ler(...Object.values(separar(juntar(raiz, cfg.modelo))) as [string, string]) : Promise.resolve(null),
      cp.ler(art.dir, art.arquivo).catch(() => null),
    ]);
    if (cfg.sitemap && sitemap === null) throw new ErroCpanel(`Não achei o sitemap em ${cfg.sitemap}. Ajuste em Configurações ou deixe o campo vazio.`);
    if (cfg.blog && blog === null) throw new ErroCpanel(`Não achei a página do blog em ${cfg.blog.arquivo}. Ajuste em Configurações ou deixe o campo vazio.`);
    // A página modelo precisa ser um artigo (com <article>/<main> e o <h1> dentro). Se a escolhida não for,
    // tenta o artigo mais recente da lista do blog; se nenhum servir, para aqui sem mexer em nada.
    let modeloUsado = cfg.modelo;
    let modeloTexto = modeloSite;
    if (cfg.modelo) {
      const ok = modeloSite !== null && !("motivo" in mioloDoModelo(modeloSite));
      if (!ok) {
        const alt = blog && cfg.blog && htaccess !== null ? arquivoDoPrimeiroArtigo(blog, cfg.blog.listaId, htaccess) : null;
        const altTexto = alt && alt !== cfg.modelo ? await cp.ler(...(Object.values(separar(juntar(raiz, alt))) as [string, string])) : null;
        if (alt && altTexto && !("motivo" in mioloDoModelo(altTexto))) { modeloUsado = alt; modeloTexto = altTexto; }
        else {
          const motivo = modeloSite === null ? "não foi encontrada" : (mioloDoModelo(modeloSite) as { motivo: string }).motivo;
          throw new ErroSite(`A página modelo /${cfg.modelo} ${motivo}. Em Configurações > Site / blog, clique em Alterar e escolha um artigo já publicado como modelo.`);
        }
      }
    }
    marcar("Ler os arquivos do site", true, modeloUsado ? `modelo: /${modeloUsado}${modeloUsado !== cfg.modelo ? ` (o modelo configurado /${cfg.modelo} não é um artigo; usei o artigo mais recente do blog)` : ""}` : undefined);

    marcar("Conferir se o endereço está livre", null);
    const nossa = cfg.rota === "htaccess" && htaccess !== null && rotasDoBloco(htaccess).some((r) => r.slug === slug);
    if (existente !== null && !existente.includes(MARCA_VITI))
      throw new ErroCpanel(`Já existe o arquivo ${destinoArtigo.replace(raiz, "")} no site e ele não foi publicado pela VitiCONTENT. Troque o endereço (slug) do artigo para não sobrescrever.`);
    if (cfg.rota === "htaccess" && htaccess !== null && !nossa && new RegExp(`^\\s*RewriteRule\\s+\\^${slug}[/$?]`, "m").test(htaccess))
      throw new ErroCpanel(`O .htaccess já tem uma regra para /${slug} fora do bloco da VitiCONTENT. Troque o endereço do artigo.`);
    const antes = await consultar(url);
    if (antes.status === 200 && semBarra(new URL(antes.final).pathname) === `/${slug}` && !antes.texto.includes(MARCA_VITI))
      throw new ErroCpanel(`O endereço ${url} já abre uma página no site. Troque o endereço (slug) do artigo para não substituir conteúdo existente.`);
    marcar("Conferir se o endereço está livre", true, existente !== null ? "Atualizando um artigo que a VitiCONTENT já publicou" : undefined);

    // Como o site responde agora (para comparar depois).
    marcar("Anotar como o site responde hoje", null);
    const referencias = [`${dominio}/`, ...(cfg.blog?.url ? [cfg.blog.url] : []),
      ...(sitemap ? urlsDoSitemap(sitemap).filter((u) => semBarra(u) !== url && /^https?:\/\//.test(u)).slice(0, 3) : [])];
    const base = new Map<string, number>();
    for (const u of [...new Set(referencias)]) base.set(u, (await consultar(u)).status);
    if ((base.get(`${dominio}/`) ?? 0) >= 500 || base.get(`${dominio}/`) === 0)
      throw new ErroCpanel(`A home do site já está fora do ar (status ${base.get(`${dominio}/`)}). Nada foi alterado.`);
    marcar("Anotar como o site responde hoje", true, [...base].map(([u, s]) => `${u.replace(dominio, "") || "/"} ${s}`).join(" · "));

    // --- 2. Monta tudo antes de gravar ---
    marcar("Montar a página e as listas", null);
    const avisos: string[] = [];
    const nomeCapa = `${slug}-capa.jpg`;
    const pastaCapa = juntar(cfg.pastaImagens, datas.ano, datas.mes);
    const urlCapa = opcoes.capa ? `${dominio}/${pastaCapa}/${nomeCapa}` : null;
    if (!opcoes.capa) avisos.push("Sem imagem de capa: a página e o blog saem sem foto.");
    const modelo = modeloTexto ?? modeloPadrao(cfg.nomeSite, opcoes.corMarca ?? null, dominio);
    // Foto do autor enviada pelo painel: vai para <pasta das imagens>/autores/ no site.
    const fa = opcoes.autoria?.fotoAutor ?? null;
    const pastaAutores = juntar(cfg.pastaImagens, "autores");
    const autorFinal = opcoes.autoria?.autor && fa ? { ...opcoes.autoria.autor, foto: `${dominio}/${pastaAutores}/${fa.nome}` } : opcoes.autoria?.autor ?? null;
    let pagina = MARCA_VITI + "\n" + montarPagina(modelo.replace(MARCA_VITI + "\n", ""), artigo, {
      url, dominio, urlBlog: cfg.blog?.url ?? null, imagem: urlCapa, dataIso: datas.iso, dataTexto: datas.longa,
      autor: cfg.autor, nomeSite: cfg.nomeSite, palavraChave: opcoes.palavraChave, avisos,
      autoria: opcoes.autoria ? { autor: autorFinal, chamada: opcoes.autoria.chamada } : undefined,
    });
    // Retrato do site: o "Leia também" do modelo é de outro artigo; vira páginas do mesmo assunto que existem no ar.
    const consulta = opcoes.retrato
      ? consultarRetrato(opcoes.retrato, { titulo: artigo.titulo, palavraChave: opcoes.palavraChave, slug }, { rota: cfg.rota, pastaArtigos: cfg.pastaArtigos, blogArquivo: cfg.blog?.arquivo ?? null, sitemap: cfg.sitemap })
      : null;
    if (consulta) {
      avisos.push(...consulta.avisos.filter((a) => !a.startsWith("O endereço")));
      const rel = trocarRelacionados(pagina, consulta.links);
      if (rel.trocou) pagina = rel.pagina;
      else if (/<section\b[^>]*class=["'][^"']*\brelated\b/i.test(pagina)) avisos.push("O bloco Leia também ficou como no modelo: nenhuma página do mesmo assunto no retrato do site.");
    } else if (/<section\b[^>]*class=["'][^"']*\brelated\b/i.test(pagina)) {
      avisos.push("Sem retrato do site: o bloco Leia também saiu igual ao do modelo (links de outro artigo). Gere o retrato em Configurações > Site / blog.");
    }
    const chamadaFinal = /<section\b[^>]*class=["'][^"']*\bfinal-cta\b[^>]*>[\s\S]*?<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(pagina)?.[1]?.replace(/<[^>]+>/g, "").trim() ?? null;
    if (chamadaForaDoTema(chamadaFinal, { titulo: artigo.titulo, palavraChave: opcoes.palavraChave, texto: artigo.html.replace(/<[^>]+>/g, " ") }))
      avisos.push(`A chamada final "${chamadaFinal}" parece ser de outro assunto. Escolha a chamada certa em Autor e chamada antes de publicar.`);
    const rota = cfg.rota === "htaccess" ? { slug, destino: `/${juntar(limparPasta(cfg.pastaArtigos), `${slug}.html`)}` } : null;
    const novoHt = rota ? aplicarRotaHtaccess(htaccess ?? "", rota) : null;
    const novoSm = sitemap !== null ? aplicarSitemap(sitemap, url, datas.iso) : null;
    const novoBlog = blog !== null && cfg.blog
      ? aplicarItemBlog(blog, cfg.blog.listaId, { url, caminho: `/${slug}`, titulo: artigo.titulo, descricao: artigo.metaDescricao, imagem: urlCapa, dataTexto: datas.curta, dataIso: datas.iso, categoria: cfg.categoria ?? undefined })
      : null;
    if (!cfg.blog) avisos.push("Sem página de blog configurada: o artigo não entra na lista do blog.");
    if (!cfg.sitemap) avisos.push("Sem sitemap configurado.");
    const plano: Plano = {
      url, arquivo: destinoArtigo.replace(raiz, "") || destinoArtigo, rota: rota ? `RewriteRule ^${slug}/?$ ${rota.destino} [L]` : null,
      sitemap: !!novoSm?.mudou, blog: !!novoBlog?.mudou, capa: urlCapa, avisos,
      autor: autorFinal?.nome ?? cfg.autor ?? null, chamada: opcoes.autoria ? (opcoes.autoria.chamada?.titulo ?? null) : undefined,
      conflitos: consulta?.conflitos, relacionados: consulta?.links.slice(0, 3).map((l) => l.url), arquivosAfetados: consulta?.arquivos,
    };
    marcar("Montar a página e as listas", true, `${Math.round(pagina.length / 1024)} KB`);
    if (opcoes.simular) return { url, etapas, plano };

    // --- 3. Grava, com cópia de segurança ---
    const grava = async (dir: string, arquivo: string, conteudo: string, original: string | null) => {
      feitas.push({ dir, arquivo, original });
      gravou = true;
      await cp.salvar(dir, arquivo, conteudo);
    };
    const copia = async (dir: string, arquivo: string, original: string) => {
      const nome = `${arquivo}.viticontent-${carimbo()}.bak`;
      await cp.salvar(dir, nome, original);
      return nome;
    };

    if (opcoes.capa) {
      marcar("Enviar a imagem de capa", null);
      const dir = await cp.garantirPasta(raiz, pastaCapa);
      const jaTinha = await cp.existe(dir, nomeCapa);
      if (!jaTinha) feitas.push({ dir, arquivo: nomeCapa, original: null });
      gravou = true;
      await cp.enviar(dir, nomeCapa, opcoes.capa, "image/jpeg");
      marcar("Enviar a imagem de capa", true, urlCapa!);
    }

    if (fa) {
      marcar("Enviar a foto do autor", null);
      const dir = await cp.garantirPasta(raiz, pastaAutores);
      if (!(await cp.existe(dir, fa.nome))) feitas.push({ dir, arquivo: fa.nome, original: null });
      gravou = true;
      await cp.enviar(dir, fa.nome, fa.dados, fa.mime);
      marcar("Enviar a foto do autor", true, autorFinal!.foto!);
    }

    marcar("Salvar a página do artigo", null);
    if (cfg.rota === "pasta") await cp.garantirPasta(raiz, slug);
    else await cp.garantirPasta(raiz, limparPasta(cfg.pastaArtigos));
    await grava(art.dir, art.arquivo, pagina, existente);
    marcar("Salvar a página do artigo", true, plano.arquivo);

    if (novoHt?.mudou) {
      marcar("Atualizar as rotas (.htaccess)", null);
      const bak = htaccess !== null ? await copia(raiz, ".htaccess", htaccess) : null;
      await grava(raiz, ".htaccess", novoHt.conteudo, htaccess);
      // Um erro de sintaxe no .htaccess derruba o site inteiro (erro 500): confere a home na hora.
      const home = await consultar(`${dominio}/`);
      if (home.status >= 500 || home.status === 0 || home.status !== base.get(`${dominio}/`))
        throw new ErroCpanel(`Depois de mudar o .htaccess a home respondeu ${home.status} (antes ${base.get(`${dominio}/`)}).`);
      marcar("Atualizar as rotas (.htaccess)", true, bak ? `cópia de segurança: ${bak}` : "arquivo criado");
    }

    if (novoSm?.mudou && cfg.sitemap) {
      marcar("Atualizar o sitemap", null);
      const s = separar(juntar(raiz, cfg.sitemap));
      const bak = await copia(s.dir, s.arquivo, sitemap!);
      await grava(s.dir, s.arquivo, novoSm.conteudo, sitemap);
      marcar("Atualizar o sitemap", true, `cópia de segurança: ${bak}`);
    }

    if (novoBlog?.mudou && cfg.blog) {
      marcar("Atualizar a lista do blog", null);
      const b = separar(juntar(raiz, cfg.blog.arquivo));
      const bak = await copia(b.dir, b.arquivo, blog!);
      await grava(b.dir, b.arquivo, novoBlog.conteudo, blog);
      marcar("Atualizar a lista do blog", true, `cópia de segurança: ${bak}`);
    }

    // --- 4. Confere no ar ---
    marcar("Conferir o artigo no ar", null);
    let ok = false; let ultimo = 0;
    for (let i = 0; i < 4 && !ok; i++) {
      if (i) await espera(2500);
      const r = await consultar(url);
      ultimo = r.status;
      ok = r.status === 200 && r.texto.includes(escHtml(artigo.titulo).slice(0, 60));
    }
    if (!ok) throw new ErroCpanel(ultimo === 200 ? `${url} abriu, mas sem o título do artigo (outra página respondeu no lugar).` : `${url} respondeu ${ultimo} em vez de 200.`);
    marcar("Conferir o artigo no ar", true, `${url} · 200`);

    marcar("Conferir se o resto do site continua igual", null);
    const mudaram: string[] = [];
    for (const [u, s] of base) { const agora = (await consultar(u)).status; if (agora !== s) mudaram.push(`${u} respondia ${s} e agora ${agora}`); }
    if (mudaram.length) throw new ErroCpanel(`Depois da publicação, outras páginas mudaram: ${mudaram.join("; ")}.`);
    if (cfg.blog?.url && novoBlog?.mudou) {
      const b = await consultar(cfg.blog.url);
      if (!b.texto.includes(`/${slug}`)) avisos.push("A lista do blog no ar ainda não mostra o artigo (pode ser cache do site). O arquivo no servidor já está certo.");
    }
    marcar("Conferir se o resto do site continua igual", true, `${base.size} páginas conferidas`);
    return { url, etapas, plano };
  } catch (e) {
    const msg = e instanceof ErroCpanel || e instanceof ErroSite ? e.message : `Erro inesperado: ${(e as Error).message}`;
    const aberta = etapas.find((x) => x.ok === null);
    if (aberta) { aberta.ok = false; aberta.detalhe = msg; }
    let restaurado = false;
    if (gravou) restaurado = await desfazer(cp, feitas, etapas, `${dominio}/`);
    opcoes.aoAvancar?.(etapas);
    throw new ErroPublicacao(gravou
      ? `${msg} ${restaurado ? "Os arquivos do site foram restaurados como estavam antes." : "ATENÇÃO: não deu para restaurar tudo sozinho; veja o passo a passo e as cópias de segurança no cPanel."}`
      : `${msg} Nada foi alterado no site.`, etapas, restaurado);
  }
}

// Volta cada arquivo ao conteúdo de antes, na ordem inversa. Arquivos novos vão para a Lixeira do cPanel.
async function desfazer(cp: Cpanel, feitas: Alteracao[], etapas: Etapa[], home: string) {
  const falhas: string[] = [];
  for (const f of [...feitas].reverse()) {
    try {
      if (f.original === null) { if (!(await cp.paraLixeira(`${f.dir}/${f.arquivo}`))) falhas.push(`${f.arquivo} (novo, não foi para a lixeira)`); }
      else await cp.salvar(f.dir, f.arquivo, f.original);
    } catch (e) { falhas.push(`${f.arquivo}: ${(e as Error).message}`); }
  }
  const h = await consultar(home);
  const ok = !falhas.length && h.status > 0 && h.status < 500;
  etapas.push({ nome: "Restaurar o site como estava", ok, detalhe: falhas.length ? `Falhou: ${falhas.join("; ")}` : `${feitas.length} arquivo(s) restaurado(s); home respondendo ${h.status}` });
  return ok;
}

// --- Descoberta automática: o cliente informa só site, servidor, usuário e chave; o resto a plataforma acha. ---
export type Descoberta = {
  dominios: { dominio: string; raiz: string }[];
  sugestao: Partial<ConfigSite>;
  achados: string[];
};

export async function descobrirSite(cred: CredCpanel, dominio: string): Promise<Descoberta> {
  const cp = new Cpanel(cred);
  const achados: string[] = [];
  const host = new URL(dominio).hostname.replace(/^www\./, "");
  const dominios = await cp.dominios();
  const doSite = dominios.find((d) => d.dominio.replace(/^www\./, "") === host);
  if (!doSite) throw new ErroCpanel(`A conta ${cred.usuario} não tem o domínio ${host}. Domínios desta conta: ${dominios.map((d) => d.dominio).join(", ") || "nenhum"}.`);
  const raiz = doSite.raiz.replace(/\/+$/, "");
  achados.push(`Pasta do site: ${raiz}`);
  const arquivos = await cp.listar(raiz);
  const tem = (n: string) => arquivos.some((x) => x.nome === n);
  const wordpress = tem("wp-config.php") || tem("wp-content");
  if (wordpress) achados.push("Site em WordPress");
  const sugestao: Partial<ConfigSite> = { raiz, pastaImagens: tem("wp-content") ? "wp-content/uploads" : "imagens", sitemap: tem("sitemap.xml") ? "sitemap.xml" : null, modelo: null, blog: null };
  if (sugestao.sitemap) achados.push("sitemap.xml encontrado");
  else achados.push("Sem sitemap.xml em arquivo (se o sitemap é gerado por plugin, ele se atualiza sozinho)");

  // Rotas que já existem no .htaccess (ex. RewriteRule ^artigo/?$ /lp/artigo.html [L]) mostram onde ficam os artigos.
  const ht = tem(".htaccess") ? await cp.ler(raiz, ".htaccess") : null;
  const regras = [...(ht ?? "").matchAll(/^\s*RewriteRule\s+\^([a-z0-9-]+)\/?\??\$?\s+\/([A-Za-z0-9_\-/]+)\/([a-z0-9-]+)\.html\s+\[[^\]]*L[^\]]*\]/gim)]
    .map((m) => ({ slug: m[1], pasta: m[2], arquivo: `${m[2]}/${m[3]}.html` }));
  if (regras.length) {
    const contagem = new Map<string, number>();
    regras.forEach((r) => contagem.set(r.pasta, (contagem.get(r.pasta) ?? 0) + 1));
    const pasta = [...contagem].sort((a, b) => b[1] - a[1])[0][0];
    sugestao.rota = "htaccess";
    sugestao.pastaArtigos = pasta;
    achados.push(`${regras.length} rota(s) de página no .htaccess, artigos em /${pasta}`);
    const blogR = regras.find((r) => /blog/.test(r.slug));
    const artigos = regras.filter((r) => r !== blogR && r.pasta === pasta);
    if (artigos.length) { sugestao.modelo = artigos[artigos.length - 1].arquivo; achados.push(`Modelo de artigo: /${artigos[artigos.length - 1].slug}`); }
    if (blogR) {
      const html = await cp.ler(...(Object.values(separar(juntar(raiz, blogR.arquivo))) as [string, string]));
      const listaId = html ? idDaLista(html) : null;
      if (listaId) { sugestao.blog = { arquivo: blogR.arquivo, listaId, url: `${semBarra(dominio)}/${blogR.slug}` }; achados.push(`Blog: /${blogR.slug} (lista "${listaId}")`); }
    }
  } else {
    // Sem rotas manuais: cada artigo vira uma pasta própria (/slug/index.html), sem mexer no .htaccess.
    sugestao.rota = wordpress ? "htaccess" : "pasta";
    sugestao.pastaArtigos = "artigos";
    achados.push(wordpress ? "Nenhuma página HTML com rota no .htaccess ainda; os artigos vão para /artigos com rota própria" : "Os artigos vão em pastas próprias (/endereco-do-artigo/)");
  }
  return { dominios, sugestao, achados };
}

// A lista do blog é o elemento com id que reúne mais itens (primeiro procura <ul>/<ol>, depois <div>/<section>).
export function idDaLista(html: string): string | null {
  return idDaListaCom(html, "ul|ol") ?? idDaListaCom(html, "div|section");
}
function idDaListaCom(html: string, tags: string): string | null {
  let melhor: { id: string; n: number } | null = null;
  for (const m of html.matchAll(new RegExp(`<(${tags})\\b[^>]*\\bid=["']([^"']+)["'][^>]*>`, "g"))) {
    const trecho = html.slice(m.index! + m[0].length, m.index! + m[0].length + 60_000);
    const fim = trecho.search(new RegExp(`</${m[1]}>`));
    const dentro = trecho.slice(0, fim < 0 ? trecho.length : fim);
    const n = (dentro.match(/<li\b|<article\b/g) ?? []).length;
    if (n >= 2 && (!melhor || n > melhor.n)) melhor = { id: m[2], n };
  }
  return melhor?.id ?? null;
}

// Arquivo do artigo mais recente da lista do blog (primeiro link da lista -> regra do .htaccess -> arquivo).
export function arquivoDoPrimeiroArtigo(blogHtml: string, listaId: string, htaccess: string): string | null {
  const abre = new RegExp(`\\bid=["']${listaId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`).exec(blogHtml);
  if (!abre) return null;
  const href = /href=["']([^"']+)["']/.exec(blogHtml.slice(abre.index, abre.index + 20_000))?.[1];
  if (!href) return null;
  let slug: string;
  try { slug = new URL(href, "https://x.invalid").pathname.replace(/^\/+|\/+$/g, ""); } catch { return null; }
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const m = new RegExp(`^\\s*RewriteRule\\s+\\^${slug}\\/?\\??\\$?\\s+\\/([A-Za-z0-9_\\-/]+\\.html)\\s`, "m").exec(htaccess);
  return m ? m[1] : null;
}
