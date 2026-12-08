// Autor e chamada para ação dos artigos publicados no site do cliente.
// O cadastro fica na configuração do site; cada produção escolhe o autor e a chamada (com o padrão já marcado).
// Na página, os blocos copiam a estrutura que o site já usa (section.author e section.final-cta); se o modelo
// não tiver esses blocos, entra uma versão própria, simples, com estilo embutido.
import { ErroSite, escAttr, escHtml } from "./site.js";

export type RedesAutor = { instagram?: string; whatsapp?: string; site?: string; linkedin?: string };
export type Autor = {
  id: string; nome: string; rotulo: string; cargo: string; foto: string | null; bio: string;
  // Foto enviada pelo painel (fica no servidor da plataforma e sobe para o site na publicação).
  fotoArquivo?: string | null;
  perfilUrl: string | null; redes: RedesAutor; padrao: boolean;
};
export type Chamada = {
  id: string; nome: string; titulo: string; texto: string; botao: string;
  acao: "formulario" | "link"; link: string | null; padrao: boolean;
};
export type Autoria = { autores: Autor[]; chamadas: Chamada[] };
// Escolha feita na produção (vazio = padrão).
export type OpcoesSite = { autorId?: string | null; chamadaId?: string | null; semChamada?: boolean; tituloChamada?: string | null; textoChamada?: string | null };

const ICONES: Record<keyof RedesAutor, { nome: string; svg: string }> = {
  instagram: { nome: "Instagram", svg: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/>' },
  whatsapp: { nome: "WhatsApp", svg: '<path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.5L3 21z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5z"/>' },
  linkedin: { nome: "LinkedIn", svg: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7.5 10.5V17M7.5 7.2v.1M11 17v-6.5M11 13.4c0-1.7 1.1-2.9 2.6-2.9s2.4 1 2.4 2.8V17"/>' },
  site: { nome: "Site", svg: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>' },
};
const ORDEM_REDES: (keyof RedesAutor)[] = ["instagram", "whatsapp", "linkedin", "site"];

const urlSegura = (u: string | null | undefined) => (u && /^(https?:\/\/|mailto:|tel:)/i.test(u.trim()) ? u.trim() : null);

export const autorEscolhido = (a: Autoria | null | undefined, id?: string | null) =>
  a?.autores.find((x) => x.id === id) ?? a?.autores.find((x) => x.padrao) ?? a?.autores[0] ?? null;
export const chamadaEscolhida = (a: Autoria | null | undefined, o?: OpcoesSite | null) => {
  if (o?.semChamada) return null;
  const c = a?.chamadas.find((x) => x.id === o?.chamadaId) ?? a?.chamadas.find((x) => x.padrao) ?? a?.chamadas[0] ?? null;
  if (!c) return null;
  return { ...c, titulo: o?.tituloChamada?.trim() || c.titulo, texto: o?.textoChamada?.trim() || c.texto };
};

// --- Blocos da página ---

function secao(html: string, classe: string): { ini: number; fim: number; html: string } | null {
  const m = new RegExp(`<section\\b[^>]*class=["'][^"']*\\b${classe}\\b[^"']*["'][^>]*>`, "i").exec(html);
  if (!m) return null;
  const fim = html.indexOf("</section>", m.index);
  if (fim < 0) return null;
  return { ini: m.index, fim: fim + "</section>".length, html: html.slice(m.index, fim + "</section>".length) };
}

function htmlAutor(a: Autor, proprio: boolean) {
  const perfil = urlSegura(a.perfilUrl);
  const nome = perfil ? `<a href="${escAttr(perfil)}" rel="author">${escHtml(a.nome)}</a>` : escHtml(a.nome);
  const foto = urlSegura(a.foto)
    ? `<img src="${escAttr(a.foto!)}" width="72" height="72" alt="${escAttr(a.cargo ? `${a.nome}, ${a.cargo}` : a.nome)}" loading="lazy"${proprio ? ' style="width:72px;height:72px;border-radius:50%;object-fit:cover"' : ""}>`
    : "";
  const icones = ORDEM_REDES.map((r) => {
    const u = urlSegura(a.redes[r]);
    return u ? `<a href="${escAttr(u)}" aria-label="${ICONES[r].nome} de ${escAttr(a.nome)}" rel="noopener"${proprio ? ' style="display:inline-grid;place-items:center;width:40px;height:40px;border:1px solid currentColor;border-radius:50%;color:inherit"' : ""}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[r].svg}</svg></a>` : "";
  }).filter(Boolean);
  const bio = `${escHtml(a.bio)}${perfil ? ` <a href="${escAttr(perfil)}" rel="author">Ver perfil completo</a>.` : ""}`;
  if (!proprio) return [
    '<section class="author" aria-label="Sobre o autor">',
    '<div class="author-head">', foto,
    `<div><strong>${nome}</strong><span>${escHtml(a.rotulo || "Autor")}</span></div>`, "</div>",
    `<p>${bio}</p>`, icones.length ? `<div class="icons">\n${icones.join("\n")}\n</div>` : "", "</section>",
  ].filter(Boolean).join("\n");
  return [
    '<section class="author" aria-label="Sobre o autor" style="margin:48px 0 24px;padding:24px;border:1px solid rgba(0,0,0,.1);border-radius:16px">',
    `<div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">${foto}<div><strong style="display:block;font-size:18px">${nome}</strong><span style="opacity:.7">${escHtml(a.rotulo || "Autor")}</span></div></div>`,
    `<p style="margin:0 0 12px">${bio}</p>`,
    icones.length ? `<div style="display:flex;gap:10px">${icones.join("")}</div>` : "", "</section>",
  ].filter(Boolean).join("\n");
}

// Botão do formulário do próprio site (ex. <button data-vm-open>), tirado da chamada que o modelo já tem.
function botaoFormulario(modeloCta: string | null): string | null {
  if (!modeloCta) return null;
  const m = /<(button|a)\b([^>]*\bdata-[a-z0-9-]+[^>]*)>/i.exec(modeloCta);
  if (!m) return null;
  const attrs = m[2].replace(/\s(href|onclick)=("[^"]*"|'[^']*')/gi, "");
  return `<${m[1].toLowerCase() === "a" ? "button type=\"button\"" : "button"}${attrs.replace(/\stype=("[^"]*"|'[^']*')/i, "")}>`;
}

function htmlChamada(c: Chamada, modeloCta: string | null): { html: string; aviso?: string } {
  const proprio = !modeloCta;
  let botao: string;
  const link = urlSegura(c.link);
  const abreForm = c.acao === "formulario" ? botaoFormulario(modeloCta) : null;
  if (abreForm) botao = `${abreForm}${escHtml(c.botao)}</button>`;
  else if (link) botao = `<a class="btn" href="${escAttr(link)}" rel="noopener"${proprio ? ' style="display:inline-block;padding:12px 24px;border-radius:999px;background:#fff;color:#111;font-weight:600;text-decoration:none"' : ""}>${escHtml(c.botao)}</a>`;
  else return { html: "", aviso: "A chamada para ação abre o formulário do site, mas o modelo não tem esse botão e não há link cadastrado; a página saiu sem a chamada." };
  const aviso = c.acao === "formulario" && !abreForm ? "O modelo não tem o botão do formulário; a chamada usou o link cadastrado." : undefined;
  if (!proprio) return { html: ['<section class="final-cta">', `<h2>${escHtml(c.titulo)}</h2>`, c.texto ? `<p>${escHtml(c.texto)}</p>` : "", botao, "</section>"].filter(Boolean).join("\n"), aviso };
  return { html: ['<section class="final-cta" style="margin:24px 0 48px;padding:40px 28px;border-radius:20px;background:#0b0b0c;color:#fff;text-align:center">',
    `<h2 style="margin:0 0 10px;color:#fff">${escHtml(c.titulo)}</h2>`, c.texto ? `<p style="margin:0 0 20px;opacity:.85">${escHtml(c.texto)}</p>` : "", botao, "</section>"].filter(Boolean).join("\n"), aviso };
}

// Troca (ou insere) o bloco do autor e a chamada para ação na página já montada. `fimMiolo` é onde terminam o texto
// e o FAQ: blocos novos entram ali. Sem autor, remove o bloco do modelo (seria de outra pessoa).
export function aplicarAutoria(pagina: string, fimMiolo: number, autor: Autor | null, chamada: Chamada | null): { pagina: string; avisos: string[] } {
  const avisos: string[] = [];
  const sa = secao(pagina, "author");
  const sc = secao(pagina, "final-cta");
  const novoAutor = autor ? htmlAutor(autor, !sa) : "";
  const ch = chamada ? htmlChamada(chamada, sc?.html ?? null) : { html: "" };
  if (ch.aviso) avisos.push(ch.aviso);
  // Substitui de trás para frente para não mexer nos índices.
  const trocas: { ini: number; fim: number; html: string }[] = [];
  if (sa) trocas.push({ ini: sa.ini, fim: sa.fim, html: novoAutor });
  if (sc) trocas.push({ ini: sc.ini, fim: sc.fim, html: ch.html });
  const inserir = [!sa ? novoAutor : "", !sc ? ch.html : ""].filter(Boolean).join("\n");
  if (inserir) trocas.push({ ini: fimMiolo, fim: fimMiolo, html: `\n${inserir}\n` });
  let p = pagina;
  for (const t of trocas.sort((a, b) => b.ini - a.ini)) p = p.slice(0, t.ini) + t.html + p.slice(t.fim);
  return { pagina: p, avisos };
}

// --- Importar do site: lê o bloco do autor e a chamada de um artigo já publicado ---
const texto = (h: string) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (tag: string, nome: string) => new RegExp(`\\s${nome}=["']([^"']*)["']`, "i").exec(tag)?.[1]?.replace(/&amp;/g, "&") ?? null;

export function extrairAutoria(html: string): { autor: Omit<Autor, "id" | "padrao"> | null; chamada: Omit<Chamada, "id" | "padrao" | "nome"> | null } {
  let autor: Omit<Autor, "id" | "padrao"> | null = null;
  const sa = secao(html, "author");
  if (sa) {
    const h = sa.html;
    const img = /<img\b[^>]*>/i.exec(h)?.[0] ?? "";
    const nomeTag = /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(h)?.[1] ?? "";
    const rotulo = /<\/strong>\s*<span\b[^>]*>([\s\S]*?)<\/span>/i.exec(h)?.[1] ?? "Autor";
    const p = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(h)?.[1] ?? "";
    const perfil = attr(/<a\b[^>]*rel=["']author["'][^>]*>/i.exec(h)?.[0] ?? "", "href");
    const redes: RedesAutor = {};
    for (const m of h.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)) {
      const u = m[1].replace(/&amp;/g, "&");
      if (/instagram\.com/i.test(u)) redes.instagram ??= u;
      else if (/wa\.me|whatsapp/i.test(u)) redes.whatsapp ??= u.split("?")[0];
      else if (/linkedin\.com/i.test(u)) redes.linkedin ??= u;
      else if (/aria-label=["'][^"']*site/i.test(m[0])) redes.site ??= u;
    }
    const alt = attr(img, "alt") ?? "";
    const nome = texto(nomeTag);
    if (nome) autor = {
      nome, rotulo: texto(rotulo) || "Autor", cargo: alt.includes(",") ? alt.slice(alt.indexOf(",") + 1).trim() : "",
      foto: attr(img, "src"), bio: texto(p.replace(/<a\b[^>]*rel=["']author["'][^>]*>[\s\S]*?<\/a>\.?/i, "")),
      perfilUrl: perfil, redes,
    };
  }
  let chamada: Omit<Chamada, "id" | "padrao" | "nome"> | null = null;
  const sc = secao(html, "final-cta");
  if (sc) {
    const h = sc.html;
    const bt = /<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(h);
    const form = !!bt && /\bdata-[a-z0-9-]+/i.test(bt[0].slice(0, bt[0].indexOf(">")));
    chamada = {
      titulo: texto(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(h)?.[1] ?? ""), texto: texto(/<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(h)?.[1] ?? ""),
      botao: texto(bt?.[2] ?? "") || "Fale conosco", acao: form ? "formulario" : "link", link: bt ? attr(bt[0], "href") : null,
    };
    if (!chamada.titulo) chamada = null;
  }
  return { autor, chamada };
}

export function validarAutoria(a: Autoria) {
  for (const x of a.autores) {
    if (!x.nome.trim()) throw new ErroSite("Todo autor precisa de nome.");
    for (const u of [x.foto, x.perfilUrl, ...Object.values(x.redes)]) if (u && !urlSegura(u)) throw new ErroSite(`Endereço inválido no autor ${x.nome}: ${u}`);
  }
  for (const c of a.chamadas) {
    if (!c.titulo.trim() || !c.botao.trim()) throw new ErroSite("Toda chamada para ação precisa de título e texto do botão.");
    if (c.acao === "link" && !urlSegura(c.link)) throw new ErroSite(`A chamada "${c.nome || c.titulo}" precisa de um link (https://...).`);
  }
}

// Dados do autor para o schema (Person) e os metadados da página.
export function pessoaSchema(a: Autor) {
  const sameAs = ORDEM_REDES.map((r) => urlSegura(a.redes[r])).filter((u): u is string => !!u && !/wa\.me/.test(u));
  return {
    "@type": "Person", name: a.nome, ...(a.cargo ? { jobTitle: a.cargo } : {}), ...(urlSegura(a.perfilUrl) ? { url: a.perfilUrl } : {}),
    ...(urlSegura(a.foto) ? { image: a.foto } : {}), ...(sameAs.length ? { sameAs } : {}),
  };
}
