// Retrato do site do cliente: o que já existe publicado (páginas, artigos, temas, arquivos e links),
// guardado para consultar antes de cada artigo novo. Serve para:
// - não repetir um tema que o site já cobre (canibalização) e não reusar um endereço;
// - sugerir links internos só para páginas que existem de verdade;
// - dizer quais arquivos do site a publicação vai tocar.
// Tudo aqui é puro (texto entra, texto sai). Quem busca as páginas é o retratoSite.ts.

import { escAttr, escHtml, type Rota } from "./site.js";

export type TipoPagina = "artigo" | "blog" | "autor" | "pagina";

export type PaginaRetrato = {
  url: string;
  caminho: string;              // /trafego-pago-para-advogados
  arquivo: string | null;       // lp/trafego-pago-para-advogados.html (pela rota do .htaccess), ou null se não se sabe
  status: number;
  tipo: TipoPagina;
  titulo: string;               // <title>
  h1: string;
  descricao: string;
  palavrasChave: string[];
  h2: string[];
  canonical: string | null;
  indexavel: boolean;
  publicadoEm: string | null;
  modificadoEm: string | null;
  autor: string | null;
  schema: string[];             // tipos JSON-LD encontrados (Article, FAQPage, ...)
  faq: string[];                // perguntas do FAQ
  linksInternos: string[];      // caminhos internos citados no conteúdo (sem menu e rodapé, quando dá para separar)
  relacionados: string[];       // caminhos do bloco "Leia também"
  chamada: string | null;       // título da chamada final (section.final-cta)
  palavras: number;
  viti: boolean;                // publicada pela VitiCONTENT
  sitemap: { lastmod: string | null } | null;
};

export type Retrato = {
  versao: 1;
  dominio: string;
  geradoEm: string;
  paginas: PaginaRetrato[];
  rotas: Rota[];                // regras do .htaccess (manuais e da VitiCONTENT): caminho -> arquivo
  avisos: string[];
};

// --- Leitura de uma página ---
const ent = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const texto = (h: string) => ent(h.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag: string, nome: string) => {
  const m = new RegExp(`\\s${nome}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? ent(m[2] ?? m[3] ?? "") : null;
};
function meta(head: string, chave: string): string | null {
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const n = (attr(m[0], "name") ?? attr(m[0], "property") ?? "").toLowerCase();
    if (n === chave) return attr(m[0], "content");
  }
  return null;
}
const semBarra = (u: string) => u.replace(/\/+$/, "");
export const caminhoDe = (url: string) => { try { return semBarra(new URL(url).pathname) || "/"; } catch { return url; } };

// Tira menu, cabeçalho, rodapé e scripts: o que sobra é o conteúdo da página.
function conteudoPrincipal(html: string) {
  const sem = html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const art = /<article\b[\s\S]*?<\/article>/i.exec(sem)?.[0] ?? /<main\b[\s\S]*?<\/main>/i.exec(sem)?.[0];
  if (art) return art;
  return sem.replace(/<(header|nav|footer)\b[\s\S]*?<\/\1\s*>/gi, " ");
}

function tiposSchema(html: string): string[] {
  const tipos = new Set<string>();
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const visitar = (n: unknown) => {
      if (Array.isArray(n)) return n.forEach(visitar);
      if (!n || typeof n !== "object") return;
      const t = (n as Record<string, unknown>)["@type"];
      for (const x of Array.isArray(t) ? t : [t]) if (typeof x === "string") tipos.add(x);
      const g = (n as Record<string, unknown>)["@graph"];
      if (g) visitar(g);
    };
    try { visitar(JSON.parse(m[1])); } catch { for (const t of m[1].matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)) tipos.add(t[1]); }
  }
  return [...tipos];
}

function secaoClasse(html: string, classe: string) {
  const m = new RegExp(`<section\\b[^>]*class=["'][^"']*\\b${classe}\\b[^"']*["'][^>]*>`, "i").exec(html);
  if (!m) return null;
  const fim = html.indexOf("</section>", m.index);
  return fim < 0 ? null : { ini: m.index, fim: fim + "</section>".length, html: html.slice(m.index, fim + "</section>".length) };
}

function linksInternos(html: string, dominio: string): string[] {
  const host = (() => { try { return new URL(dominio).host.replace(/^www\./, ""); } catch { return ""; } })();
  const out = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)(?:#[^"']*)?["']/gi)) {
    const href = ent(m[1]).trim();
    if (/^(mailto|tel|javascript|whatsapp):/i.test(href)) continue;
    try {
      const u = new URL(href, dominio + "/");
      if (u.host.replace(/^www\./, "") !== host) continue;
      const c = semBarra(u.pathname) || "/";
      if (/\.(jpe?g|png|webp|gif|svg|pdf|css|js|xml)$/i.test(c)) continue;
      out.add(c);
    } catch { /* link quebrado: ignora */ }
  }
  return [...out];
}

export function analisarPagina(url: string, html: string, status = 200, dominio = new URL(url).origin): PaginaRetrato {
  const fimHead = html.search(/<\/head>/i);
  const head = fimHead >= 0 ? html.slice(0, fimHead) : html;
  const schema = tiposSchema(html);
  const corpo = conteudoPrincipal(html);
  const rel = secaoClasse(corpo, "related");
  const cta = secaoClasse(corpo, "final-cta");
  // Conteúdo sem os blocos herdados (Leia também, chamada, autor), para contar palavras e links do texto.
  let miolo = corpo;
  for (const s of [rel, cta, secaoClasse(corpo, "author")].filter(Boolean).sort((a, b) => b!.ini - a!.ini)) miolo = miolo.slice(0, s!.ini) + miolo.slice(s!.fim);
  const h1 = texto(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "");
  const h2 = [...miolo.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => texto(m[1])).filter((t) => t && !/^neste artigo$/i.test(t));
  const iFaq = miolo.search(/<h2\b[^>]*id=["']faq["']|<h2\b[^>]*>\s*perguntas frequentes/i);
  const faq = iFaq >= 0 ? [...miolo.slice(iFaq).matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)].map((m) => texto(m[1])) : [];
  const robots = (meta(head, "robots") ?? "").toLowerCase();
  const caminho = caminhoDe(url);
  const publicadoEm = meta(head, "article:published_time");
  const ogType = (meta(head, "og:type") ?? "").toLowerCase();
  const tipo: TipoPagina =
    /(^|\/)blog[^/]*$/i.test(caminho) || schema.includes("Blog") || schema.includes("CollectionPage") ? "blog"
    : schema.includes("ProfilePage") || (schema.includes("Person") && !schema.some((t) => /Article|BlogPosting/.test(t)) && !publicadoEm) ? "autor"
    : publicadoEm || ogType === "article" || schema.some((t) => /^(Article|BlogPosting|NewsArticle)$/.test(t)) ? "artigo"
    : "pagina";
  const canon = /<link\b[^>]*rel=["']canonical["'][^>]*>/i.exec(head)?.[0];
  return {
    url, caminho, arquivo: null, status, tipo,
    titulo: texto(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? ""),
    h1, descricao: meta(head, "description") ?? "",
    palavrasChave: (meta(head, "keywords") ?? "").split(",").map((x) => x.trim()).filter(Boolean),
    h2, canonical: canon ? attr(canon, "href") : null, indexavel: !/noindex/.test(robots),
    publicadoEm, modificadoEm: meta(head, "article:modified_time"),
    autor: meta(head, "author"), schema, faq,
    linksInternos: linksInternos(miolo, dominio).filter((c) => c !== caminho),
    relacionados: rel ? linksInternos(rel.html, dominio) : [],
    chamada: cta ? texto(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(cta.html)?.[1] ?? "") || null : null,
    palavras: texto(miolo).split(" ").filter(Boolean).length,
    viti: html.includes("<!-- Publicado pela VitiCONTENT -->"),
    sitemap: null,
  };
}

// Regras do .htaccess (todas, não só as da VitiCONTENT) que apontam um caminho para um arquivo .html.
export function rotasDoHtaccess(ht: string): Rota[] {
  const rotas: Rota[] = [];
  for (const m of ht.matchAll(/^\s*RewriteRule\s+\^([A-Za-z0-9_\-/.]+?)\/?\??\$\s+(\/\S+\.html?)\s+\[[^\]]*\bL\b[^\]]*\]/gim)) {
    if (/R=?\d*/.test(m[0].split("[")[1] ?? "")) continue; // redirecionamento não é arquivo
    rotas.push({ slug: m[1].replace(/\/$/, ""), destino: m[2] });
  }
  return rotas;
}

export function montarRetrato(opcoes: {
  dominio: string; paginas: PaginaRetrato[]; htaccess?: string | null; sitemapXml?: string | null; avisos?: string[]; agora?: Date;
}): Retrato {
  const rotas = opcoes.htaccess ? rotasDoHtaccess(opcoes.htaccess) : [];
  const lastmod = new Map<string, string | null>();
  if (opcoes.sitemapXml) for (const m of opcoes.sitemapXml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/.exec(m[1])?.[1];
    if (loc) lastmod.set(caminhoDe(ent(loc)), /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(m[1])?.[1] ?? null);
  }
  const paginas = opcoes.paginas.map((p) => {
    const rota = rotas.find((r) => `/${r.slug}` === p.caminho);
    return { ...p, arquivo: p.arquivo ?? (rota ? rota.destino.replace(/^\//, "") : null), sitemap: lastmod.has(p.caminho) ? { lastmod: lastmod.get(p.caminho)! } : null };
  });
  return { versao: 1, dominio: semBarra(opcoes.dominio), geradoEm: (opcoes.agora ?? new Date()).toISOString(), paginas, rotas, avisos: opcoes.avisos ?? [] };
}

// --- Temas: termos normalizados para comparar assuntos ---
const PARADAS = new Set(("a o as os um uma uns umas de da do das dos em na no nas nos para pra por pelo pela pelos pelas com sem e ou que se " +
  "seu sua seus suas meu minha nosso nossa como mais menos muito muita ja nao sim ao aos entre sobre ate quando onde qual quais quem porque por que " +
  "isso isto esse essa este esta ser ter sao foi vai vale pode guia completo completa dicas passo voce vitimarketing viti blog artigo 2025 2026 2027").split(" "));
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const raiz = (p: string) => (p.length > 4 && p.endsWith("s") ? p.slice(0, -1) : p).replace(/(cao|coes|ções)$/, "cao");
export function termos(s: string): string[] {
  return [...new Set(normalizar(s).split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !PARADAS.has(p)).map(raiz))];
}
const juntar = (a: string[], b: string[]) => { const B = new Set(b); return a.filter((x) => B.has(x)); };

// Assunto principal da página: título, H1, palavras-chave e endereço (o que o Google e as IAs usam para entender o tema).
const assunto = (p: PaginaRetrato) => termos([p.h1 || p.titulo, p.palavrasChave.slice(0, 3).join(" "), p.caminho.replace(/[-/]/g, " ")].join(" "));

export type Consulta = { titulo: string; palavraChave?: string | null; slug?: string | null };
export type Conflito = { url: string; titulo: string; nivel: "alto" | "medio"; semelhanca: number; emComum: string[]; motivo: string };
export type LinkSugerido = { url: string; caminho: string; titulo: string; descricao: string; semelhanca: number };
export type ResultadoConsulta = {
  slugEmUso: PaginaRetrato | null;
  conflitos: Conflito[];
  links: LinkSugerido[];
  arquivos: string[];
  avisos: string[];
};

export function consultarRetrato(r: Retrato, c: Consulta, cfg?: { rota?: "htaccess" | "pasta"; pastaArtigos?: string; blogArquivo?: string | null; sitemap?: string | null }): ResultadoConsulta {
  const alvo = termos([c.titulo, c.palavraChave ?? "", (c.slug ?? "").replace(/-/g, " ")].join(" "));
  const chave = normalizar(c.palavraChave ?? "").trim();
  const slug = (c.slug ?? "").replace(/^\/+|\/+$/g, "");
  const slugEmUso = slug ? r.paginas.find((p) => p.caminho === `/${slug}`) ?? null : null;
  const notas = r.paginas.filter((p) => p.status === 200 && p.caminho !== `/${slug}`).map((p) => {
    const a = assunto(p);
    const comum = juntar(alvo, a);
    const sem = alvo.length && a.length ? comum.length / Math.min(alvo.length, a.length) : 0;
    const mesmaChave = !!chave && chave.length > 5 && [p.titulo, p.h1, ...p.palavrasChave.slice(0, 1)].some((t) => normalizar(t).includes(chave));
    return { p, comum, sem: Math.min(1, sem + (mesmaChave ? 0.3 : 0)), mesmaChave };
  });
  const conflitos: Conflito[] = notas
    .filter((n) => (n.p.tipo === "artigo" || n.p.tipo === "pagina") && (n.mesmaChave || (n.sem >= 0.5 && n.comum.length >= 2)))
    .map((n) => ({
      url: n.p.url, titulo: n.p.h1 || n.p.titulo, semelhanca: Math.round(n.sem * 100) / 100, emComum: n.comum,
      nivel: (n.mesmaChave || n.sem >= 0.75 ? "alto" : "medio") as Conflito["nivel"],
      motivo: n.mesmaChave ? `já usa a palavra-chave "${c.palavraChave}" no título ou nas palavras-chave` : `assunto parecido (${n.comum.join(", ")})`,
    }))
    .sort((a, b) => b.semelhanca - a.semelhanca);
  const links: LinkSugerido[] = notas
    .filter((n) => n.p.indexavel && n.p.tipo !== "blog" && n.p.tipo !== "autor" && n.comum.length >= 1 && n.sem >= 0.2)
    .sort((a, b) => b.sem - a.sem || (a.p.tipo === "artigo" ? -1 : 1))
    .slice(0, 6)
    .map((n) => ({ url: n.p.url, caminho: n.p.caminho, titulo: n.p.h1 || n.p.titulo, descricao: n.p.descricao, semelhanca: Math.round(n.sem * 100) / 100 }));

  const avisos: string[] = [];
  if (slugEmUso && !slugEmUso.viti) avisos.push(`O endereço /${slug} já existe no site e não foi publicado pela VitiCONTENT. Use outro.`);
  for (const k of conflitos.filter((x) => x.nivel === "alto"))
    avisos.push(`Risco de canibalização com ${k.url}: ${k.motivo}. Diferencie o ângulo e linke para essa página, ou atualize ela em vez de criar outra.`);
  if (!links.length) avisos.push("Nenhuma página do site trata de assunto próximo: o artigo fica sem link interno de contexto.");

  const arquivos: string[] = [];
  if (slug) arquivos.push(cfg?.rota === "pasta" ? `${slug}/index.html (novo)` : `${(cfg?.pastaArtigos ?? "lp").replace(/^\/+|\/+$/g, "")}/${slug}.html (novo)`);
  if (cfg?.rota !== "pasta") arquivos.push(".htaccess (rota no bloco da VitiCONTENT)");
  if (cfg?.sitemap !== null) arquivos.push(`${cfg?.sitemap ?? "sitemap.xml"} (nova URL)`);
  if (cfg?.blogArquivo) arquivos.push(`${cfg.blogArquivo} (item na lista do blog)`);
  for (const l of links.slice(0, 3)) {
    const p = r.paginas.find((x) => x.caminho === l.caminho);
    if (p?.tipo === "artigo") arquivos.push(`${p.arquivo ?? p.caminho} (sugestão: link de volta para o artigo novo)`);
  }
  return { slugEmUso, conflitos, links, arquivos, avisos };
}

// Bloco de texto para o pedido à IA: o que o site já tem sobre o assunto e os links que existem de verdade.
export function blocoRetratoParaPedido(r: Retrato, c: Consulta | null, limite = 40): string {
  const artigos = r.paginas.filter((p) => p.status === 200 && p.indexavel && (p.tipo === "artigo" || p.tipo === "pagina"));
  if (!artigos.length) return "";
  const res = c ? consultarRetrato(r, c) : null;
  const ordem = res ? [...res.conflitos.map((x) => x.url), ...res.links.map((x) => x.url)] : [];
  const lista = [...artigos].sort((a, b) => {
    const ia = ordem.indexOf(a.url), ib = ordem.indexOf(b.url);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (b.publicadoEm ?? "").localeCompare(a.publicadoEm ?? "");
  }).slice(0, limite);
  return `
Retrato do site do cliente (gerado em ${r.geradoEm.slice(0, 10)}): páginas que já existem. Use para:
- NÃO repetir o assunto nem o endereço (slug) de uma página existente. Se o tema já é coberto, escolha um ângulo diferente e diga qual é.
- Links internos: cite só endereços desta lista, com texto âncora descritivo. Não invente URL.
${res?.conflitos.length ? `ATENÇÃO, páginas com assunto parecido (risco de canibalização): ${res.conflitos.map((k) => `${k.url} (${k.motivo})`).join("; ")}.\n` : ""}
${lista.map((p) => `- ${p.url} | ${p.tipo} | ${p.h1 || p.titulo}${p.palavrasChave[0] ? ` | palavra-chave: ${p.palavrasChave[0]}` : ""}`).join("\n")}`;
}

// --- "Leia também" com páginas do mesmo assunto ---
// Copia o formato do primeiro item do bloco que o modelo já tem e troca link, título e resumo.
// Sem bloco no modelo ou sem links, não mexe.
export function trocarRelacionados(pagina: string, links: { url: string; titulo: string; descricao: string }[], max = 3): { pagina: string; trocou: boolean } {
  const s = secaoClasse(pagina, "related");
  if (!s || !links.length) return { pagina, trocou: false };
  const li = /<li\b[\s\S]*?<\/li>/i.exec(s.html)?.[0];
  if (!li) return { pagina, trocou: false };
  const itens = links.slice(0, max).map((l) => {
    let x = li.replace(/href=(["'])[^"']*\1/i, `href="${escAttr(l.url)}"`);
    x = x.replace(/(<strong\b[^>]*>)[\s\S]*?(<\/strong>)/i, `$1${escHtml(l.titulo)}$2`);
    x = /<p\b/i.test(x) ? x.replace(/(<p\b[^>]*>)[\s\S]*?(<\/p>)/i, `$1${escHtml(resumoCurto(l.descricao))}$2`) : x;
    // A etiqueta (categoria) do modelo era de outro assunto: sai.
    x = x.replace(/<span\b[^>]*class=["'][^"']*\btag\b[^"']*["'][^>]*>[\s\S]*?<\/span>/i, "");
    return x;
  });
  const listaIni = s.html.indexOf(li);
  const ultimo = s.html.lastIndexOf("</li>") + "</li>".length;
  const novo = s.html.slice(0, listaIni) + itens.join("\n") + s.html.slice(ultimo);
  return { pagina: pagina.slice(0, s.ini) + novo + pagina.slice(s.fim), trocou: true };
}
const resumoCurto = (s: string) => (s.length <= 110 ? s : s.slice(0, 107).replace(/\s+\S*$/, "") + "...");

// A chamada final herdada do modelo fala de outro assunto? (ex.: "distribuidora" num artigo jurídico)
export function chamadaForaDoTema(chamada: string | null, artigo: { titulo: string; palavraChave?: string | null; texto: string }): boolean {
  if (!chamada) return false;
  const t = termos(chamada);
  if (t.length < 2) return false;
  const doArtigo = new Set(termos([artigo.titulo, artigo.palavraChave ?? "", artigo.texto].join(" ")));
  return juntar(t, [...doArtigo]).length / t.length < 0.34;
}

// --- Resumo legível (Markdown), para conferir e guardar junto ---
export function retratoEmMarkdown(r: Retrato): string {
  const por = (t: TipoPagina) => r.paginas.filter((p) => p.tipo === t);
  const linha = (p: PaginaRetrato) => `| ${p.caminho} | ${(p.h1 || p.titulo).replace(/\|/g, "/")} | ${p.palavrasChave[0] ?? ""} | ${p.arquivo ?? "?"} | ${(p.publicadoEm ?? "").slice(0, 10)} | ${(p.modificadoEm ?? p.sitemap?.lastmod ?? "").slice(0, 10)} | ${p.palavras} | ${p.status} |`;
  const tabela = (ps: PaginaRetrato[]) => ["| Caminho | Título (H1) | Palavra-chave | Arquivo | Publicado | Modificado | Palavras | Status |", "|---|---|---|---|---|---|---|---|", ...ps.map(linha)].join("\n");
  // Grupos de assunto: páginas que dividem 2+ termos do assunto principal.
  const arts = r.paginas.filter((p) => p.tipo === "artigo" || p.tipo === "pagina");
  const grupos: string[] = [];
  for (let i = 0; i < arts.length; i++) for (let j = i + 1; j < arts.length; j++) {
    const comum = juntar(assunto(arts[i]), assunto(arts[j]));
    if (comum.length >= 3) grupos.push(`- ${arts[i].caminho} × ${arts[j].caminho}: ${comum.join(", ")}`);
  }
  const semLinks = r.paginas.filter((p) => p.tipo === "artigo" && !p.linksInternos.length).map((p) => `- ${p.caminho}`);
  const orfas = (() => {
    const citadas = new Set(r.paginas.flatMap((p) => [...p.linksInternos, ...p.relacionados]));
    return r.paginas.filter((p) => p.tipo === "artigo" && !citadas.has(p.caminho)).map((p) => `- ${p.caminho}`);
  })();
  return `# Retrato do site ${r.dominio}

Gerado em ${r.geradoEm}. ${r.paginas.length} páginas: ${por("artigo").length} artigos, ${por("pagina").length} páginas, ${por("blog").length} blog, ${por("autor").length} autores.
${r.avisos.length ? `\nAvisos:\n${r.avisos.map((a) => `- ${a}`).join("\n")}\n` : ""}
## Artigos
${tabela(por("artigo"))}

## Páginas
${tabela([...por("pagina"), ...por("blog"), ...por("autor")])}

## Assuntos que se sobrepõem (conferir canibalização)
${grupos.join("\n") || "- nenhum"}

## Artigos sem link interno no texto
${semLinks.join("\n") || "- nenhum"}

## Artigos que nenhuma outra página linka
${orfas.join("\n") || "- nenhum"}
`;
}
