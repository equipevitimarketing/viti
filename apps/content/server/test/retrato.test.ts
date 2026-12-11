// Testes do retrato do site, com cópias reais de páginas do site da Viti.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analisarPagina, blocoRetratoParaPedido, chamadaForaDoTema, consultarRetrato, montarRetrato, retratoEmMarkdown,
  rotasDoHtaccess, termos, trocarRelacionados, type PaginaRetrato,
} from "../src/lib/retrato.js";
import { gerarRetrato } from "../src/lib/retratoSite.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const ler = (n: string) => readFileSync(path.join(dir, n), "utf8");
const D = "https://www.vitimarketing.com.br";

// Página mínima de artigo, no formato do site.
const pagina = (titulo: string, kw: string, extra = "") => `<!DOCTYPE html><html><head><title>${titulo} | Vitimarketing</title>
<meta name="description" content="Sobre ${titulo}."><meta name="keywords" content="${kw}">
<meta property="og:type" content="article"><meta property="article:published_time" content="2026-11-12T09:00:00-03:00">
</head><body><header><a href="/vitipro">menu</a></header><main><article><h1>${titulo}</h1><h2>Parte um</h2><p>texto ${extra}</p></article></main>
<footer><a href="/quem-somos">rodapé</a></footer></body></html>`;

test("retrato: lê um artigo real (título, palavras-chave, Leia também, chamada, links do texto)", () => {
  const p = analisarPagina(`${D}/ia-para-escalar-vendas-distribuidora-de-autopecas`, ler("artigo-recente.html"));
  assert.equal(p.tipo, "artigo");
  assert.match(p.h1, /^IA para distribuidora de autopeças/);
  assert.equal(p.palavrasChave[0], "IA para distribuidora de autopeças");
  assert.ok(p.relacionados.includes("/agente-de-ia-para-distribuidora-de-autopecas"));
  assert.ok(p.chamada && p.chamada.length > 5);
  assert.ok(p.h2.length >= 5 && !p.h2.includes("Neste artigo"));
  assert.ok(p.faq.length >= 1);
  assert.ok(p.palavras > 500);
});

test("retrato: rotas do .htaccess viram arquivo de cada endereço (redirecionamento fica de fora)", () => {
  const rotas = rotasDoHtaccess(ler("htaccess.txt"));
  assert.deepEqual(rotas, [{ slug: "blog-viti", destino: "/lp/blog.html" }, { slug: "crm-para-advogados-whatsapp", destino: "/lp/crm-para-advogados-whatsapp.html" }]);
  const r = montarRetrato({ dominio: D, htaccess: ler("htaccess.txt"), paginas: [analisarPagina(`${D}/crm-para-advogados-whatsapp`, ler("artigo-modelo.html"))], sitemapXml: ler("sitemap.xml") });
  assert.equal(r.paginas[0].arquivo, "lp/crm-para-advogados-whatsapp.html");
  assert.ok(r.paginas[0].sitemap);
});

function retratoJuridico() {
  const ps: PaginaRetrato[] = [
    analisarPagina(`${D}/trafego-pago-para-advogados`, pagina("Tráfego pago para advogados: como anunciar no Google", "tráfego pago para advogados, google ads advocacia")),
    analisarPagina(`${D}/quanto-investir-em-trafego-pago`, pagina("Quanto investir em tráfego pago", "quanto investir em tráfego pago")),
    analisarPagina(`${D}/marketing-juridico`, pagina("Marketing jurídico: guia para escritórios de advocacia", "marketing jurídico")),
    analisarPagina(`${D}/agente-de-ia-para-distribuidora-de-autopecas`, pagina("Agente de IA para distribuidora de autopeças", "agente de ia autopeças")),
    analisarPagina(`${D}/blog-viti`, pagina("Blog", "")),
  ];
  return montarRetrato({ dominio: D, paginas: ps });
}

test("consulta: acusa canibalização e sugere links só do mesmo assunto", () => {
  const r = retratoJuridico();
  const c = consultarRetrato(r, { titulo: "Por que o tráfego pago, sozinho, não sustenta o marketing jurídico", palavraChave: "tráfego pago para advogados", slug: "trafego-pago-marketing-juridico-longo-prazo" },
    { rota: "htaccess", pastaArtigos: "lp", blogArquivo: "lp/blog.html", sitemap: "sitemap.xml" });
  assert.equal(c.conflitos[0].url, `${D}/trafego-pago-para-advogados`);
  assert.equal(c.conflitos[0].nivel, "alto");
  const urls = c.links.map((l) => l.caminho);
  assert.ok(urls.includes("/marketing-juridico") && urls.includes("/trafego-pago-para-advogados"));
  assert.ok(!urls.includes("/agente-de-ia-para-distribuidora-de-autopecas") && !urls.includes("/blog-viti"));
  assert.ok(c.arquivos.includes("lp/trafego-pago-marketing-juridico-longo-prazo.html (novo)"));
  assert.ok(c.arquivos.some((a) => a.startsWith(".htaccess")) && c.arquivos.some((a) => a.startsWith("lp/blog.html")));
  assert.ok(c.avisos.some((a) => a.includes("canibalização")));
});

test("consulta: slug já usado por página que não é da VitiCONTENT", () => {
  const c = consultarRetrato(retratoJuridico(), { titulo: "Marketing jurídico", slug: "marketing-juridico" });
  assert.equal(c.slugEmUso?.caminho, "/marketing-juridico");
  assert.ok(c.avisos[0].includes("já existe"));
});

test("pedido: bloco do retrato lista as páginas reais e avisa do conflito", () => {
  const b = blocoRetratoParaPedido(retratoJuridico(), { titulo: "Tráfego pago para advogados", palavraChave: "tráfego pago para advogados" });
  assert.ok(b.includes("Não invente URL") || b.includes("Não invente"));
  assert.ok(b.includes(`${D}/marketing-juridico`));
  assert.ok(b.includes("canibalização"));
  assert.ok(!b.includes("/blog-viti |"));
});

test("Leia também: troca os links herdados do modelo e mantém o formato", () => {
  const html = ler("artigo-recente.html");
  const r = trocarRelacionados(html, [
    { url: `${D}/marketing-juridico`, titulo: "Marketing jurídico", descricao: "Guia para escritórios." },
    { url: `${D}/quanto-investir-em-trafego-pago`, titulo: "Quanto investir em tráfego pago", descricao: "Como calcular a verba." },
  ]);
  assert.equal(r.trocou, true);
  const sec = r.pagina.slice(r.pagina.indexOf('<section class="related"'), r.pagina.indexOf("</section>", r.pagina.indexOf('<section class="related"')));
  assert.ok(sec.includes(`${D}/marketing-juridico`) && sec.includes("Quanto investir em tráfego pago"));
  assert.ok(!sec.includes("autopecas") && !sec.includes('class="tag"'));
  assert.equal((sec.match(/<li\b/g) ?? []).length, 2);
  assert.ok(sec.includes('class="rel-list"'));
  // Fora do bloco, nada muda.
  assert.equal(r.pagina.slice(0, html.indexOf('<section class="related"')), html.slice(0, html.indexOf('<section class="related"')));
});

test("chamada de outro assunto é detectada", () => {
  const artigo = { titulo: "Por que o tráfego pago não sustenta o marketing jurídico", palavraChave: "tráfego pago advogados", texto: "escritório advocacia leads comercial tráfego pago" };
  assert.equal(chamadaForaDoTema("Quer uma distribuidora que vende mais sem inchar o time?", artigo), true);
  assert.equal(chamadaForaDoTema("Seu escritório depende só do tráfego pago?", artigo), false);
  assert.equal(chamadaForaDoTema(null, artigo), false);
});

test("termos: sem acento, sem palavras vazias, plural simples", () => {
  assert.deepEqual(termos("Tráfego pago para Advogados"), ["trafego", "pago", "advogado"]);
});

test("gerarRetrato: lê o sitemap e as páginas pelo buscador e marca o que falhou", async () => {
  const sitemap = `<?xml version="1.0"?><urlset><url><loc>${D}/marketing-juridico</loc><lastmod>2026-11-12</lastmod></url><url><loc>${D}/sumiu</loc></url></urlset>`;
  const r = await gerarRetrato({
    dominio: D + "/",
    buscar: async (u) => u.endsWith("/sitemap.xml") ? { status: 200, texto: sitemap, final: u }
      : u.endsWith("/marketing-juridico") ? { status: 200, texto: pagina("Marketing jurídico", "marketing jurídico"), final: u }
      : { status: 404, texto: "", final: u },
  });
  assert.equal(r.paginas.length, 2);
  assert.equal(r.paginas[0].sitemap?.lastmod, "2026-11-12");
  assert.equal(r.paginas[1].status, 404);
  assert.ok(r.avisos.some((a) => a.includes("/sumiu respondeu 404")));
  assert.ok(retratoEmMarkdown(r).includes("| /marketing-juridico | Marketing jurídico |"));
});
