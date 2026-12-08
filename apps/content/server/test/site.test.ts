// Testes das edições no site do cliente, com cópias reais das páginas públicas do site da Viti.
// Rodar: npm test -w server
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aplicarItemBlog, aplicarRotaHtaccess, aplicarSitemap, conferirForaDoBloco, montarPagina, rotasDoBloco, urlsDoSitemap, limparHtml, datasDeHoje } from "../src/lib/site.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const ler = (n: string) => readFileSync(path.join(dir, n), "utf8");

test(".htaccess: bloco entra antes do WordPress e não mexe no resto", () => {
  const original = ler("htaccess.txt");
  const r = aplicarRotaHtaccess(original, { slug: "meu-artigo", destino: "/lp/meu-artigo.html" });
  assert.equal(r.mudou, true);
  const bloco = r.conteudo.indexOf("# BEGIN VitiCONTENT");
  assert.ok(bloco > 0 && bloco < r.conteudo.indexOf("# BEGIN WordPress"));
  assert.ok(r.conteudo.includes("RewriteRule ^meu-artigo/?$ /lp/meu-artigo.html [L]"));
  assert.ok(r.conteudo.includes("RewriteRule ^crm-para-advogados-whatsapp/?$   /lp/crm-para-advogados-whatsapp.html [L]"));
  assert.ok(r.conteudo.endsWith("# END WordPress\n"));
  conferirForaDoBloco(original, r.conteudo);
});

test(".htaccess: idempotente e acumula rotas no mesmo bloco", () => {
  const a = aplicarRotaHtaccess(ler("htaccess.txt"), { slug: "um", destino: "/lp/um.html" }).conteudo;
  const b = aplicarRotaHtaccess(a, { slug: "um", destino: "/lp/um.html" });
  assert.equal(b.mudou, false);
  const c = aplicarRotaHtaccess(a, { slug: "dois", destino: "/lp/dois.html" }).conteudo;
  assert.deepEqual(rotasDoBloco(c).map((x) => x.slug), ["um", "dois"]);
  assert.equal(c.split("# BEGIN VitiCONTENT").length, 2);
  const d = aplicarRotaHtaccess(c, { slug: "um", destino: "/um/index.html" }).conteudo;
  assert.deepEqual(rotasDoBloco(d), [{ slug: "um", destino: "/um/index.html" }, { slug: "dois", destino: "/lp/dois.html" }]);
});

test(".htaccess: sem WordPress vai para o topo; vazio também funciona; CRLF preservado", () => {
  const r = aplicarRotaHtaccess("Options -Indexes\r\n", { slug: "x", destino: "/lp/x.html" }).conteudo;
  assert.ok(r.startsWith("# BEGIN VitiCONTENT\r\n"));
  assert.ok(r.endsWith("Options -Indexes\r\n"));
  assert.ok(aplicarRotaHtaccess("", { slug: "x", destino: "/lp/x.html" }).conteudo.includes("RewriteRule ^x/?$"));
});

test(".htaccess: recusa slug ou destino perigosos e bloco quebrado", () => {
  assert.throws(() => aplicarRotaHtaccess("", { slug: "a b", destino: "/lp/a.html" }));
  assert.throws(() => aplicarRotaHtaccess("", { slug: "ok", destino: "/lp/../x.html" }));
  assert.throws(() => aplicarRotaHtaccess("", { slug: "ok", destino: "/lp/x.html [R]" }));
  assert.throws(() => aplicarRotaHtaccess("# BEGIN VitiCONTENT\nRewriteEngine On\n", { slug: "ok", destino: "/lp/ok.html" }));
  assert.throws(() => conferirForaDoBloco("RewriteEngine On\n", "RewriteEngine Off\n"));
});

test("sitemap: nova URL no fim, idempotente, atualiza a data", () => {
  const xml = ler("sitemap.xml");
  const url = "https://www.vitimarketing.com.br/meu-artigo";
  const r = aplicarSitemap(xml, url, "2026-12-07");
  assert.equal(r.mudou, true);
  assert.equal(urlsDoSitemap(r.conteudo).at(-1), url);
  assert.equal(urlsDoSitemap(r.conteudo).length, urlsDoSitemap(xml).length + 1);
  assert.ok(r.conteudo.trimEnd().endsWith("</urlset>"));
  assert.equal(aplicarSitemap(r.conteudo, url, "2026-12-07").mudou, false);
  const outra = aplicarSitemap(r.conteudo, url, "2026-12-08");
  assert.equal(outra.mudou, true);
  assert.equal(urlsDoSitemap(outra.conteudo).length, urlsDoSitemap(r.conteudo).length);
  assert.throws(() => aplicarSitemap("<html></html>", url, "2026-12-07"));
});

const item = {
  url: "https://www.vitimarketing.com.br/meu-artigo", caminho: "/meu-artigo", titulo: "Título novo do artigo",
  descricao: "Resumo novo do artigo, com vírgula.", imagem: "https://www.vitimarketing.com.br/wp-content/uploads/2026/12/meu-artigo.jpg",
  dataTexto: "7 Dez 2026", dataIso: "2026-12-07",
};

test("blog: copia o formato do primeiro item e põe o novo no topo, com schema", () => {
  const html = ler("blog.html");
  const r = aplicarItemBlog(html, "edlist", item);
  assert.equal(r.mudou, true);
  const lista = r.conteudo.slice(r.conteudo.indexOf('id="edlist"'));
  const primeiro = lista.slice(0, lista.indexOf("</li>"));
  assert.ok(primeiro.includes('href="/meu-artigo"'));
  assert.ok(primeiro.includes("<h3>Título novo do artigo</h3>"));
  assert.ok(primeiro.includes("Resumo novo do artigo, com vírgula."));
  assert.ok(primeiro.includes(item.imagem));
  assert.ok(primeiro.includes(">7 Dez 2026<"));
  assert.ok(primeiro.includes('aria-label="Ler artigo: Título novo do artigo"'));
  assert.ok(!primeiro.includes("autopeças"), "não pode sobrar texto do artigo modelo");
  // o item antigo continua logo depois
  assert.ok(lista.indexOf("ia-para-escalar-vendas-distribuidora-de-autopecas") > primeiro.length);
  // schema: ItemList com o novo na posição 1 e posições renumeradas
  const blocos = [...r.conteudo.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const lst = blocos.find((b) => b["@type"] === "ItemList");
  assert.equal(lst.itemListElement[0].url, item.url);
  assert.deepEqual(lst.itemListElement.map((x: any) => x.position), lst.itemListElement.map((_: unknown, i: number) => i + 1));
  const blog = blocos.find((b) => b["@graph"])["@graph"].find((n: any) => n["@type"] === "Blog");
  if (blog.blogPost) assert.equal(blog.blogPost[0].url, item.url);
  // o resto do arquivo é igual
  assert.equal(aplicarItemBlog(r.conteudo, "edlist", item).mudou, false);
  assert.ok(r.conteudo.length - html.length < 3000);
  assert.throws(() => aplicarItemBlog(html, "nao-existe", item));
});

test("página: miolo trocado, autor/CTA mantidos, head e JSON-LD do artigo novo", () => {
  const modelo = ler("artigo-modelo.html");
  const pagina = montarPagina(modelo, {
    titulo: "Título novo do artigo", metaDescricao: "Descrição nova.", slug: "meu-artigo", resumo: "Resumo direto.",
    html: '<h2>Parte 1</h2><p onclick="x()">Texto <script>alert(1)</script>bom.</p>', faq: [{ pergunta: "Pergunta?", resposta: "Resposta." }],
  }, {
    url: item.url, dominio: "https://www.vitimarketing.com.br", urlBlog: "https://www.vitimarketing.com.br/blog-viti", imagem: item.imagem,
    dataIso: "2026-12-07", dataTexto: "7 de dezembro de 2026", autor: "Gleisson Nascimento", nomeSite: "Vitimarketing",
  });
  assert.ok(pagina.includes("<h1>Título novo do artigo</h1>"));
  assert.ok(pagina.includes("<title>Título novo do artigo | Vitimarketing</title>"));
  assert.ok(pagina.includes(`<link rel="canonical" href="${item.url}">`));
  assert.ok(pagina.includes(`<meta property="og:image" content="${item.imagem}">`));
  assert.ok(!pagina.includes("Triagem e Agendamento |"), "título do modelo não pode sobrar");
  assert.ok(!pagina.includes("crm-para-advogados-whatsapp-capa.jpg"), "imagem do modelo não pode sobrar");
  assert.ok(!pagina.includes("alert(1)") && !pagina.includes("onclick"));
  assert.ok(pagina.includes('<section class="author"'), "seção do autor do modelo continua");
  assert.ok(pagina.includes('<section class="final-cta"'));
  const tipos = [...pagina.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => {
    const d = JSON.parse(m[1]); return d["@graph"] ? d["@graph"].map((n: any) => n["@type"]) : [d["@type"]];
  }).flat();
  for (const t of ["Article", "FAQPage", "BreadcrumbList"]) assert.equal(tipos.filter((x) => x === t).length, 1, t);
  assert.ok(tipos.includes("ProfessionalService"), "schema da empresa continua");
});

test("limpeza e datas", () => {
  assert.equal(limparHtml('<p>a<iframe src="x"></iframe><a href="javascript:alert(1)">b</a></p>'), '<p>a<a href="#">b</a></p>');
  assert.deepEqual(datasDeHoje(new Date("2026-12-08T01:00:00Z")).iso, "2026-12-07");
  assert.equal(datasDeHoje(new Date("2026-12-07T15:00:00Z")).curta, "7 Dez 2026");
});

test("descoberta: acha a lista do blog pelo id", async () => {
  const { idDaLista } = await import("../src/lib/publicarSite.js");
  assert.equal(idDaLista(ler("blog.html")), "edlist");
});

test("modelo: página sem artigo é recusada com motivo; artigo do blog é aceito; noindex não passa", async () => {
  const { mioloDoModelo, montarPagina } = await import("../src/lib/site.js");
  const r = mioloDoModelo(ler("politica.html"));
  assert.ok("motivo" in r);
  assert.ok(!("motivo" in mioloDoModelo(ler("artigo-modelo.html"))));
  assert.throws(() => montarPagina(ler("politica.html"), { titulo: "t", metaDescricao: "d", slug: "s", resumo: "r", html: "", faq: [] },
    { url: "https://x/s", dominio: "https://x", urlBlog: null, imagem: null, dataIso: "2026-12-07", dataTexto: "7", autor: null, nomeSite: "X" }), /não é uma página de artigo/);
  const comNoindex = ler("artigo-modelo.html").replace("<head>", '<head><meta name="robots" content="noindex,follow">');
  const p = montarPagina(comNoindex, { titulo: "t", metaDescricao: "d", slug: "s", resumo: "r", html: "<p>x</p>", faq: [] },
    { url: "https://x/s", dominio: "https://x", urlBlog: null, imagem: null, dataIso: "2026-12-07", dataTexto: "7", autor: null, nomeSite: "X" });
  assert.ok(!/noindex/.test(p));
});

test("descoberta: arquivo do artigo mais recente do blog pela regra do .htaccess", async () => {
  const { arquivoDoPrimeiroArtigo } = await import("../src/lib/publicarSite.js");
  const ht = ler("htaccess.txt") + "\nRewriteRule ^ia-para-escalar-vendas-distribuidora-de-autopecas/?$ /lp/ia-para-escalar-vendas-distribuidora-de-autopecas.html [L]\n";
  assert.equal(arquivoDoPrimeiroArtigo(ler("blog.html"), "edlist", ht), "lp/ia-para-escalar-vendas-distribuidora-de-autopecas.html");
  assert.equal(arquivoDoPrimeiroArtigo(ler("blog.html"), "edlist", ler("htaccess.txt")), null);
});
