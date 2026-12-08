// Edições seguras nos arquivos do site do cliente (.htaccess, sitemap, lista do blog e página do artigo).
// Tudo aqui é puro (texto entra, texto sai), para poder testar sem servidor. Quem grava é o publicarSite.ts.

import { aplicarAutoria, pessoaSchema, type Autor, type Chamada } from "./autoria.js";

// Erro com mensagem pronta para o cliente (vai para o painel como está).
export class ErroSite extends Error {}

export const INICIO_BLOCO = "# BEGIN VitiCONTENT";
export const FIM_BLOCO = "# END VitiCONTENT";
const AVISO_BLOCO = "# Rotas dos artigos publicados pela VitiCONTENT. Não edite entre estas linhas; o resto do arquivo não é tocado.";

export const slugValido = (s: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= 120;
export const caminhoValido = (s: string) => /^[A-Za-z0-9_\-./]*$/.test(s) && !s.split("/").includes("..");
const limparPasta = (s: string) => s.replace(/^\/+|\/+$/g, "");

export type Rota = { slug: string; destino: string };

// Separa o arquivo em: antes do bloco, regras do bloco, depois do bloco.
function partesHtaccess(conteudo: string) {
  const ini = conteudo.indexOf(INICIO_BLOCO);
  const fim = conteudo.indexOf(FIM_BLOCO);
  if ((ini < 0) !== (fim < 0) || (ini >= 0 && fim < ini) || conteudo.indexOf(INICIO_BLOCO, ini + 1) > 0)
    throw new ErroSite("O bloco da VitiCONTENT no .htaccess está incompleto ou repetido. Nada foi alterado; confira o arquivo no cPanel.");
  if (ini < 0) return null;
  const fimLinha = conteudo.indexOf("\n", fim);
  const ate = fimLinha < 0 ? conteudo.length : fimLinha + 1;
  const miolo = conteudo.slice(ini, ate);
  const rotas: Rota[] = [];
  for (const m of miolo.matchAll(/^RewriteRule \^([a-z0-9-]+)\/\?\$ (\S+) \[L\]$/gm)) rotas.push({ slug: m[1], destino: m[2] });
  return { antes: conteudo.slice(0, ini), depois: conteudo.slice(ate), rotas };
}

export function rotasDoBloco(conteudo: string): Rota[] {
  return partesHtaccess(conteudo)?.rotas ?? [];
}

function montarBloco(rotas: Rota[], eol: string) {
  const linhas = [INICIO_BLOCO, AVISO_BLOCO, "<IfModule mod_rewrite.c>", "RewriteEngine On",
    ...rotas.map((r) => `RewriteRule ^${r.slug}/?$ ${r.destino} [L]`), "</IfModule>", FIM_BLOCO];
  return linhas.join(eol) + eol;
}

// Põe (ou atualiza) a rota do artigo no bloco da VitiCONTENT. Idempotente: a mesma rota duas vezes não duplica.
// O bloco novo entra antes do "# BEGIN WordPress" (o WordPress manda tudo para o index.php e as nossas regras
// precisam vir antes); sem WordPress, entra no topo. Devolve o arquivo novo e se mudou algo.
export function aplicarRotaHtaccess(conteudo: string, rota: Rota): { conteudo: string; mudou: boolean } {
  if (!slugValido(rota.slug)) throw new ErroSite(`Endereço do artigo inválido: ${rota.slug}`);
  if (!/^\/[A-Za-z0-9_\-./]+$/.test(rota.destino) || rota.destino.includes("..")) throw new ErroSite(`Destino da rota inválido: ${rota.destino}`);
  const eol = conteudo.includes("\r\n") ? "\r\n" : "\n";
  const p = partesHtaccess(conteudo);
  const rotas = p ? [...p.rotas] : [];
  const atual = rotas.find((r) => r.slug === rota.slug);
  if (atual?.destino === rota.destino) return { conteudo, mudou: false };
  if (atual) atual.destino = rota.destino; else rotas.push(rota);
  const bloco = montarBloco(rotas, eol);
  let novo: string;
  if (p) novo = p.antes + bloco + p.depois;
  else {
    const wp = conteudo.indexOf("# BEGIN WordPress");
    if (wp >= 0) novo = conteudo.slice(0, wp) + bloco + eol + conteudo.slice(wp);
    else novo = bloco + (conteudo ? eol + conteudo : "");
  }
  conferirForaDoBloco(conteudo, novo);
  return { conteudo: novo, mudou: true };
}

// Garantia final: tirando o bloco da VitiCONTENT, o arquivo tem que ser idêntico ao original.
export function conferirForaDoBloco(original: string, novo: string) {
  const fora = (s: string) => { const p = partesHtaccess(s); return (p ? p.antes + p.depois : s).split(/\r?\n/).filter((l) => l.trim() !== "").join("\n"); };
  if (fora(original) !== fora(novo)) throw new ErroSite("A edição do .htaccess mexeria em regras fora do bloco da VitiCONTENT. Nada foi gravado.");
}

// --- sitemap.xml ---
export function aplicarSitemap(xml: string, url: string, data: string): { conteudo: string; mudou: boolean } {
  if (!/<urlset[\s>]/.test(xml) || !xml.includes("</urlset>")) throw new ErroSite("O sitemap.xml não tem o formato esperado (<urlset>). Nada foi alterado.");
  const esc = escXml(url);
  const existente = new RegExp(`<url>\\s*<loc>\\s*${reEsc(esc)}\\s*</loc>[\\s\\S]*?</url>`).exec(xml);
  if (existente) {
    const atualizado = existente[0].replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${data}</lastmod>`);
    if (atualizado === existente[0]) return { conteudo: xml, mudou: false };
    return { conteudo: xml.replace(existente[0], atualizado), mudou: true };
  }
  const eol = xml.includes("\r\n") ? "\r\n" : "\n";
  const entrada = ["  <url>", `    <loc>${esc}</loc>`, `    <lastmod>${data}</lastmod>`, "    <changefreq>weekly</changefreq>", "    <priority>0.7</priority>", "  </url>"].join(eol);
  const fim = xml.lastIndexOf("</urlset>");
  return { conteudo: xml.slice(0, fim).replace(/\s*$/, "") + eol + entrada + eol + xml.slice(fim), mudou: true };
}

export function urlsDoSitemap(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => desescXml(m[1]));
}

// --- Lista do blog ---
export type ItemBlog = { url: string; caminho: string; titulo: string; descricao: string; imagem: string | null; dataTexto: string; dataIso: string; categoria?: string };

const textoDe = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

// Copia o primeiro item da lista (o formato que o site já usa) e troca título, resumo, link, imagem e data.
// A lista é achada pelo id do elemento (ex. "edlist"). Idempotente: se o link já está na lista, não mexe.
export function aplicarItemBlog(html: string, listaId: string, item: ItemBlog): { conteudo: string; mudou: boolean } {
  const abre = new RegExp(`<(ul|ol|div|section)\\b[^>]*\\bid=["']${reEsc(listaId)}["'][^>]*>`).exec(html);
  if (!abre) throw new ErroSite(`Não achei a lista do blog (id="${listaId}"). Confira o id em Configurações.`);
  const tag = abre[1];
  const ini = abre.index + abre[0].length;
  const fimLista = fechamento(html, tag, abre.index);
  if (fimLista < 0) throw new ErroSite("A lista do blog não fecha. Nada foi alterado.");
  const lista = html.slice(ini, fimLista);
  if (new RegExp(`href=["'](${reEsc(item.url)}|${reEsc(item.caminho)})/?["']`).test(lista)) return { conteudo: html, mudou: false };

  const filho = /<(li|article|div)\b[^>]*>/.exec(lista);
  if (!filho) throw new ErroSite("A lista do blog está vazia; não há modelo de item para copiar.");
  const fimFilho = fechamento(lista, filho[1], filho.index);
  if (fimFilho < 0) throw new ErroSite("Não deu para ler o primeiro item da lista do blog.");
  const modelo = lista.slice(filho.index, fimFilho + `</${filho[1]}>`.length);

  const velhoHref = /href=["']([^"']+)["']/.exec(modelo)?.[1];
  const velhoTitulo = /<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/.exec(modelo)?.[1];
  const velhaDesc = /<p\b[^>]*>([\s\S]*?)<\/p>/.exec(modelo)?.[1];
  const velhaImg = /<img\b[^>]*\bsrc=["']([^"']+)["']/.exec(modelo)?.[1];
  const velhaData = /class=["'][^"']*date[^"']*["'][^>]*>([^<]*)</.exec(modelo)?.[1];
  const velhaCat = /class=["'][^"']*\b(?:ed-)?cat\b[^"']*["'][^>]*>([^<]*)</.exec(modelo)?.[1];
  if (!velhoHref || !velhoTitulo) throw new ErroSite("O item modelo do blog não tem link e título; não sei como copiar o formato.");

  let novo = modelo;
  const trocar = (de: string | undefined, para: string) => {
    if (!de) return;
    const t = textoDe(de);
    novo = novo.split(de).join(para);
    if (t && t !== de) novo = novo.split(t).join(textoDe(para));
    if (t) novo = novo.split(escAttr(t)).join(escAttr(textoDe(para)));
  };
  trocar(velhoTitulo, escHtml(item.titulo));
  if (velhaDesc) trocar(velhaDesc, escHtml(item.descricao));
  novo = novo.split(`"${velhoHref}"`).join(`"${item.caminho}"`).split(`'${velhoHref}'`).join(`'${item.caminho}'`);
  if (velhaImg) {
    if (item.imagem) novo = novo.split(velhaImg).join(item.imagem);
    else novo = novo.replace(/<a\b[^>]*>\s*<img\b[^>]*>\s*<\/a>/, "").replace(/<img\b[^>]*>/, "").replace(/\bhas-img\b/, "");
  }
  if (velhaData && velhaData.trim()) novo = novo.split(`>${velhaData}<`).join(`>${escHtml(item.dataTexto)}<`);
  novo = novo.replace(/(<time\b[^>]*\bdatetime=["'])[^"']*/, `$1${item.dataIso}`);
  if (item.categoria && velhaCat && velhaCat.trim()) novo = novo.split(velhaCat).join(escHtml(item.categoria));

  const espaco = /^\s*/.exec(lista)?.[0] ?? "\n";
  // Item novo no topo, com quebra de linha antes do item que era o primeiro.
  let resultado = html.slice(0, ini) + espaco + novo + "\n" + lista.replace(/^\s*/, "") + html.slice(fimLista);
  resultado = atualizarLdBlog(resultado, item);
  return { conteudo: resultado, mudou: true };
}

// Índice do fechamento do elemento que abre em `desde`, contando aninhamento da mesma tag.
function fechamento(html: string, tag: string, desde: number) {
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  re.lastIndex = desde;
  let nivel = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[0].endsWith("/>")) continue;
    nivel += m[1] ? -1 : 1;
    if (nivel === 0) return m.index;
  }
  return -1;
}

// Schema do blog: põe o artigo no topo do ItemList e no blogPost do Blog. Bloco que não abre como JSON fica como está.
function atualizarLdBlog(html: string, item: ItemBlog) {
  return html.replace(/(<script\b[^>]*application\/ld\+json[^>]*>)([\s\S]*?)(<\/script>)/g, (todo, a, json, f) => {
    let d: any;
    try { d = JSON.parse(json); } catch { return todo; }
    let mudou = false;
    const visitar = (n: any) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(visitar); return; }
      if (n["@type"] === "ItemList" && Array.isArray(n.itemListElement) && !n.itemListElement.some((x: any) => x?.url === item.url)) {
        n.itemListElement.unshift({ "@type": "ListItem", position: 1, url: item.url, name: item.titulo });
        n.itemListElement.forEach((x: any, i: number) => { if (x && typeof x === "object") x.position = i + 1; });
        mudou = true;
      }
      if (n["@type"] === "Blog" && Array.isArray(n.blogPost) && !n.blogPost.some((x: any) => x?.url === item.url)) {
        n.blogPost.unshift({ "@type": "BlogPosting", headline: item.titulo, url: item.url, datePublished: item.dataIso, description: item.descricao, ...(item.imagem ? { image: item.imagem } : {}) });
        mudou = true;
      }
      if (n["@graph"]) visitar(n["@graph"]);
    };
    visitar(d);
    if (!mudou) return todo;
    const formatado = json.trimStart().startsWith("{\n") || json.includes("\n  ") ? JSON.stringify(d, null, 2) : JSON.stringify(d);
    return `${a}${json.match(/^\s*/)?.[0] ?? ""}${formatado}${json.match(/\s*$/)?.[0] ?? ""}${f}`;
  });
}

// --- Página do artigo, montada a partir de uma página modelo do próprio site ---
export type DadosArtigo = {
  titulo: string; metaDescricao: string; slug: string; resumo: string; html: string;
  faq: { pergunta: string; resposta: string }[];
};
export type MetaPagina = {
  url: string; dominio: string; urlBlog: string | null; imagem: string | null; dataIso: string; dataTexto: string;
  autor: string | null; nomeSite: string; palavraChave?: string;
  // Autoria cadastrada: quando vem (mesmo null), troca o bloco do autor e a chamada do modelo pelos escolhidos.
  autoria?: { autor: Autor | null; chamada: Chamada | null };
  avisos?: string[];
};

// Remove o que não pode ir para o site do cliente: scripts, iframes, estilos e atributos de evento.
export function limparHtml(html: string) {
  return html
    .replace(/<(script|style|iframe|object|embed|form)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|link|meta|base)\b[^>]*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

const minutosDeLeitura = (html: string) => Math.max(1, Math.round(textoDe(html).split(" ").length / 200));

// Fim do miolo no modelo: o primeiro destes que aparecer depois do início (o que vem depois é mantido: autor, CTA, rodapé).
const FINS_MIOLO = ['<section class="author"', '<section class="final-cta"', '<section class="related"', "</article>", "</main>"];

// Onde fica o texto na página modelo. Só aceita um padrão claro: <article> com <h1> dentro (ou <main> com <h1>).
// Sem isso, devolve o motivo em vez de adivinhar.
export function mioloDoModelo(modelo: string): { ini: number; fim: number } | { motivo: string } {
  if (!/<\/head>/i.test(modelo) || !/<body\b/i.test(modelo)) return { motivo: "não é uma página HTML completa (sem <head> ou <body>)" };
  for (const tag of ["article", "main"]) {
    for (const abre of modelo.matchAll(new RegExp(`<${tag}\\b[^>]*>`, "gi"))) {
      const ini = abre.index! + abre[0].length;
      const fecha = fechamento(modelo, tag, abre.index!);
      const fins = FINS_MIOLO.map((f) => modelo.indexOf(f, ini)).filter((i) => i >= 0);
      if (fecha >= 0) fins.push(fecha);
      if (!fins.length) continue;
      const fim = Math.min(...fins);
      if (/<h1\b/i.test(modelo.slice(ini, fim))) return { ini, fim };
    }
  }
  return { motivo: "não tem um <article> (ou <main>) com o título <h1> do texto dentro, então não é uma página de artigo" };
}

export function montarPagina(modelo: string, a: DadosArtigo, m: MetaPagina): string {
  const r = mioloDoModelo(modelo);
  if ("motivo" in r) throw new ErroSite(`A página modelo ${r.motivo}.`);
  const { ini, fim } = r;

  const t = escHtml(a.titulo);
  const autorD = m.autoria?.autor ?? null;
  const nomeAutor = autorD?.nome ?? m.autor;
  const perfilAutor = autorD?.perfilUrl && /^https?:\/\//.test(autorD.perfilUrl) ? autorD.perfilUrl : null;
  const porAutor = nomeAutor ? `<strong>Por ${perfilAutor ? `<a href="${escAttr(perfilAutor)}" rel="author">${escHtml(nomeAutor)}</a>` : escHtml(nomeAutor)}</strong> · ` : "";
  const crumbs = `<div class="crumbs" aria-label="Breadcrumb"><a href="${escAttr(m.dominio)}/">Início</a> › ${m.urlBlog ? `<a href="${escAttr(m.urlBlog)}">Blog</a> › ` : ""}<span>${t}</span></div>`;
  const faq = a.faq.length
    ? `\n<h2 id="faq">Perguntas frequentes</h2>\n${a.faq.map((f) => `<h3>${escHtml(f.pergunta)}</h3>\n<p>${escHtml(f.resposta)}</p>`).join("\n")}`
    : "";
  const miolo = [
    "", crumbs,
    `<h1>${t}</h1>`,
    `<p class="sub">${escHtml(a.resumo)}</p>`,
    `<p class="meta">${porAutor}${escHtml(m.dataTexto)} · ${minutosDeLeitura(a.html)} min de leitura</p>`,
    m.imagem ? `<figure class="cover"><img src="${escAttr(m.imagem)}" width="1200" height="630" alt="${escAttr(a.titulo)}" fetchpriority="high" decoding="async"></figure>` : "",
    limparHtml(a.html).trim() + faq, "",
  ].filter((x, i, l) => x !== "" || i === 0 || i === l.length - 1).join("\n");

  let pagina = modelo.slice(0, ini) + miolo + modelo.slice(fim);
  if (m.autoria) {
    const r2 = aplicarAutoria(pagina, ini + miolo.length, m.autoria.autor, m.autoria.chamada);
    pagina = r2.pagina; m.avisos?.push(...r2.avisos);
  }
  pagina = trocarHead(pagina, a, m);
  return pagina;
}

function trocarHead(pagina: string, a: DadosArtigo, m: MetaPagina) {
  const fimHead = pagina.search(/<\/head>/i);
  let head = pagina.slice(0, fimHead);
  const resto = pagina.slice(fimHead);
  const tituloSeo = `${a.titulo} | ${m.nomeSite}`;
  head = /<title\b[^>]*>[\s\S]*?<\/title>/i.test(head)
    ? head.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${escHtml(tituloSeo)}</title>`)
    : head + `<title>${escHtml(tituloSeo)}</title>\n`;
  const metas: [string, string, string | null][] = [
    ["name", "description", a.metaDescricao],
    ["name", "keywords", m.palavraChave ?? null],
    ["property", "og:type", "article"],
    ["property", "og:title", tituloSeo],
    ["property", "og:description", a.metaDescricao],
    ["property", "og:url", m.url],
    ["property", "og:image", m.imagem],
    ["property", "og:image:alt", m.imagem ? a.titulo : null],
    ["property", "article:published_time", m.dataIso],
    ["property", "article:modified_time", m.dataIso],
    ["property", "article:author", m.autoria?.autor?.perfilUrl && /^https?:\/\//.test(m.autoria.autor.perfilUrl) ? m.autoria.autor.perfilUrl : (m.autoria?.autor?.nome ?? null)],
    ["name", "author", m.autoria?.autor?.nome ?? m.autor ?? null],
    ["name", "twitter:title", tituloSeo],
    ["name", "twitter:description", a.metaDescricao],
    ["name", "twitter:image", m.imagem],
  ];
  for (const [attr, nome, valor] of metas) head = trocarMeta(head, attr, nome, valor);
  // Sem imagem nova, tira as meta de imagem herdadas do modelo (seriam de outro artigo).
  if (!m.imagem) head = head.replace(/<meta\b[^>]*(?:property|name)=["'](?:og:image(?::[a-z]+)?|twitter:image)["'][^>]*>\s*/gi, "");
  // Artigo é para ser encontrado: nunca herda noindex do modelo.
  head = head.replace(/<meta\b[^>]*name=["']robots["'][^>]*>/gi, (t) => (/noindex/i.test(t) ? '<meta name="robots" content="index,follow">' : t));
  const canonical = `<link rel="canonical" href="${escAttr(m.url)}">`;
  head = /<link\b[^>]*rel=["']canonical["'][^>]*>/i.test(head) ? head.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/i, canonical) : head + canonical + "\n";
  // JSON-LD: troca os blocos do artigo (Article/BlogPosting, FAQPage, BreadcrumbList) e mantém os da empresa.
  const tirar = /"@type"\s*:\s*"(Article|BlogPosting|NewsArticle|FAQPage|BreadcrumbList)"/;
  const ldAntes = (h: string) => h.replace(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>\s*/gi, (todo, json) => {
    try {
      const d = JSON.parse(json);
      if (d && Array.isArray(d["@graph"])) {
        const g = d["@graph"].filter((n: any) => !tirar.test(`"@type":"${n?.["@type"]}"`));
        if (g.length === d["@graph"].length) return todo;
        return g.length ? todo.replace(json, JSON.stringify({ ...d, "@graph": g })) : "";
      }
    } catch { /* bloco que não abre como JSON é tratado pelo texto */ }
    return tirar.test(json) ? "" : todo;
  });
  head = ldAntes(head);
  const ld = ldArtigo(a, m);
  head = head.replace(/\s*$/, "\n") + ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`).join("\n") + "\n";
  return head + resto;
}

function trocarMeta(head: string, attr: string, nome: string, valor: string | null) {
  const re = new RegExp(`<meta\\b[^>]*${attr}=["']${reEsc(nome)}["'][^>]*>`, "i");
  if (valor === null) return head;
  const tag = `<meta ${attr}="${nome}" content="${escAttr(valor)}">`;
  return re.test(head) ? head.replace(re, tag) : head + tag + "\n";
}

function ldArtigo(a: DadosArtigo, m: MetaPagina) {
  const artigo: Record<string, unknown> = {
    "@context": "https://schema.org", "@type": "Article", headline: a.titulo, description: a.metaDescricao,
    mainEntityOfPage: { "@type": "WebPage", "@id": m.url }, url: m.url, datePublished: m.dataIso, dateModified: m.dataIso,
    inLanguage: "pt-BR", publisher: { "@type": "Organization", name: m.nomeSite, url: m.dominio },
  };
  if (m.imagem) artigo.image = m.imagem;
  if (m.autoria?.autor) artigo.author = pessoaSchema(m.autoria.autor);
  else if (m.autor) artigo.author = { "@type": "Person", name: m.autor };
  const lista: Record<string, unknown>[] = [artigo];
  if (a.faq.length) lista.push({ "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: a.faq.map((f) => ({ "@type": "Question", name: f.pergunta, acceptedAnswer: { "@type": "Answer", text: f.resposta } })) });
  const trilha = [{ name: "Início", item: `${m.dominio}/` }, ...(m.urlBlog ? [{ name: "Blog", item: m.urlBlog }] : []), { name: a.titulo, item: m.url }];
  lista.push({ "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: trilha.map((x, i) => ({ "@type": "ListItem", position: i + 1, ...x })) });
  return lista;
}

// --- utilidades ---
export const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = (s: string) => escHtml(s).replace(/"/g, "&quot;");
const escXml = (s: string) => escAttr(s).replace(/'/g, "&apos;");
const desescXml = (s: string) => s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
// Datas no fuso de Brasília.
export function datasDeHoje(agora = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
  const [ano, mes, dia] = p.split("-").map(Number);
  return { iso: p, curta: `${dia} ${MESES[mes - 1]} ${ano}`, longa: `${dia} de ${MESES_LONGOS[mes - 1]} de ${ano}`, ano: String(ano), mes: String(mes).padStart(2, "0") };
}
export { limparPasta };
