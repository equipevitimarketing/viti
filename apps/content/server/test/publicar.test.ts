// Publicação de ponta a ponta contra um cPanel e um site falsos (fetch simulado):
// caminho feliz, endereço já ocupado e site quebrando depois do .htaccess (tem que restaurar sozinho).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ErroPublicacao, MARCA_VITI, descobrirSite, publicarArtigo, type ConfigSite } from "../src/lib/publicarSite.js";

const fx = (n: string) => readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", n), "utf8");
const RAIZ = "/home4/cliente/public_html";
const SITE = "https://www.cliente.test";

let arquivos: Map<string, string>;
let quebrarComBloco = false;
let lixeira: string[];
const fetchOriginal = globalThis.fetch;

const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
const html = (t: string, status = 200) => new Response(t, { status, headers: { "content-type": "text/html" } });

beforeEach(() => {
  arquivos = new Map([
    [`${RAIZ}/.htaccess`, fx("htaccess.txt")],
    [`${RAIZ}/sitemap.xml`, fx("sitemap.xml")],
    [`${RAIZ}/lp/blog.html`, fx("blog.html")],
    [`${RAIZ}/lp/crm-para-advogados-whatsapp.html`, fx("artigo-modelo.html")],
    [`${RAIZ}/lp/politicas-de-privacidade.html`, fx("politica.html")],
    [`${RAIZ}/wp-config.php`, "<?php"],
    [`${RAIZ}/wp-content/uploads/.keep`, ""],
  ]);
  quebrarComBloco = false;
  lixeira = [];
  globalThis.fetch = (async (entrada: string | URL, init?: RequestInit) => {
    const u = new URL(String(entrada));
    if (u.port === "2083") {
      assert.equal((init?.headers as Record<string, string>).Authorization, "cpanel cliente:TOKEN");
      const q = u.searchParams;
      const fn = u.pathname.replace("/execute/", "");
      if (fn === "DomainInfo/domains_data") return json({ status: 1, data: [{ domain: "cliente.test", documentroot: RAIZ }] });
      if (fn === "Fileman/list_files") {
        const dir = q.get("dir")!;
        const nomes = new Set<string>();
        for (const k of arquivos.keys()) if (k.startsWith(dir + "/")) nomes.add(k.slice(dir.length + 1).split("/")[0]);
        return json({ status: 1, data: [...nomes].map((file) => ({ file, type: "file" })) });
      }
      if (fn === "Fileman/get_file_content") {
        const c = arquivos.get(`${q.get("dir")}/${q.get("file")}`);
        return c === undefined ? json({ status: 0, errors: ["The file does not exist."] }) : json({ status: 1, data: { content: c } });
      }
      if (fn === "Fileman/save_file_content") {
        const f = new URLSearchParams(String(init!.body));
        arquivos.set(`${f.get("dir")}/${f.get("file")}`, f.get("content")!);
        return json({ status: 1, data: {} });
      }
      if (fn === "Fileman/upload_files") {
        const f = init!.body as FormData;
        const arq = f.get("file-1") as File;
        arquivos.set(`${f.get("dir")}/${arq.name}`, `[imagem ${arq.size} bytes]`);
        return json({ status: 1, data: { succeeded: 1, failed: 0 } });
      }
      if (u.pathname === "/json-api/cpanel") {
        if (q.get("cpanel_jsonapi_func") === "fileop") { lixeira.push(q.get("sourcefiles")!); arquivos.delete(q.get("sourcefiles")!); }
        if (q.get("cpanel_jsonapi_func") === "mkdir") arquivos.set(`${q.get("path")}/${q.get("name")}/.keep`, "");
        return json({ cpanelresult: { event: { result: 1 }, data: [{ result: 1 }] } });
      }
      return json({ status: 0, errors: [`desconhecido ${fn}`] });
    }
    // Site público: .htaccess com o nosso bloco pode "quebrar" o site (erro 500), como um erro de sintaxe faria.
    const ht = arquivos.get(`${RAIZ}/.htaccess`) ?? "";
    if (quebrarComBloco && ht.includes("# BEGIN VitiCONTENT")) return html("Internal Server Error", 500);
    const caminho = u.pathname.replace(/\/$/, "") || "/";
    if (caminho === "/") return html("<h1>Home</h1>");
    const slug = caminho.slice(1);
    const regra = new RegExp(`^RewriteRule \\^${slug}/\\?\\$ (\\S+) \\[L\\]`, "m").exec(ht);
    if (regra && arquivos.has(RAIZ + regra[1])) return html(arquivos.get(RAIZ + regra[1])!);
    if (slug === "blog-viti") return html(arquivos.get(`${RAIZ}/lp/blog.html`)!);
    if (/^(quem-somos|gleisson-nascimento|daniel-brito|crm-para-advogados-whatsapp|[a-z-]+)$/.test(slug) && fx("sitemap.xml").includes(`/${slug}<`)) return html("<h1>página</h1>");
    return html("não encontrada", 404);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = fetchOriginal; });

const cfg: ConfigSite = {
  cpanel: { host: "srv1.hospedagem.test", porta: 2083, usuario: "cliente" }, dominio: SITE, raiz: RAIZ, rota: "htaccess",
  pastaArtigos: "lp", modelo: "lp/crm-para-advogados-whatsapp.html", blog: { arquivo: "lp/blog.html", listaId: "edlist", url: `${SITE}/blog-viti` },
  sitemap: "sitemap.xml", pastaImagens: "wp-content/uploads", nomeSite: "Cliente", autor: "Fulano", categoria: "Artigos",
};
const artigo = { titulo: "Como vender mais com IA", metaDescricao: "Resumo curto.", slug: "como-vender-mais-com-ia", resumo: "Direto.", html: "<h2>Parte</h2><p>Texto.</p>", faq: [] };

test("modelo configurado que não é artigo: usa o artigo mais recente do blog e não deixa noindex", async () => {
  arquivos.set(`${RAIZ}/.htaccess`, fx("htaccess.txt").replace("RewriteRule ^crm", "RewriteRule ^ia-para-escalar-vendas-distribuidora-de-autopecas/?$ /lp/crm-para-advogados-whatsapp.html [L]\nRewriteRule ^politicas-de-privacidade/?$ /lp/politicas-de-privacidade.html [L]\nRewriteRule ^crm"));
  const r = await publicarArtigo({ cfg: { ...cfg, modelo: "lp/politicas-de-privacidade.html" }, token: "TOKEN", artigo, capa: null, simular: true });
  assert.match(r.etapas.find((e) => e.nome === "Ler os arquivos do site")!.detalhe!, /usei o artigo mais recente do blog/);
});

test("modelo que não é artigo e sem alternativa: para antes de gravar, com instrução", async () => {
  await assert.rejects(publicarArtigo({ cfg: { ...cfg, modelo: "lp/politicas-de-privacidade.html" }, token: "TOKEN", artigo, capa: null }), (e: ErroPublicacao) => {
    assert.match(e.message, /não é uma página de artigo.*escolha um artigo já publicado como modelo.*Nada foi alterado/s);
    assert.doesNotMatch(e.message, /Erro inesperado/);
    return true;
  });
  assert.equal(arquivos.get(`${RAIZ}/.htaccess`), fx("htaccess.txt"));
});

test("descobre pasta, modelo, blog e sitemap sozinho", async () => {
  const d = await descobrirSite({ host: "srv1.hospedagem.test", porta: 2083, usuario: "cliente", token: "TOKEN" }, SITE);
  assert.equal(d.sugestao.raiz, RAIZ);
  assert.equal(d.sugestao.rota, "htaccess");
  assert.equal(d.sugestao.pastaArtigos, "lp");
  assert.equal(d.sugestao.modelo, "lp/crm-para-advogados-whatsapp.html");
  assert.deepEqual(d.sugestao.blog, { arquivo: "lp/blog.html", listaId: "edlist", url: `${SITE}/blog-viti` });
  assert.equal(d.sugestao.sitemap, "sitemap.xml");
});

test("publica: página, capa, rota, sitemap, blog, cópias de segurança e conferência no ar", async () => {
  const r = await publicarArtigo({ cfg, token: "TOKEN", artigo, capa: Buffer.from([0xff, 0xd8, 1, 2]) });
  assert.equal(r.url, `${SITE}/como-vender-mais-com-ia`);
  assert.ok(r.etapas.every((e) => e.ok === true), JSON.stringify(r.etapas));
  assert.ok(arquivos.get(`${RAIZ}/lp/como-vender-mais-com-ia.html`)!.startsWith(MARCA_VITI));
  assert.ok(arquivos.get(`${RAIZ}/.htaccess`)!.includes("RewriteRule ^como-vender-mais-com-ia/?$ /lp/como-vender-mais-com-ia.html [L]"));
  assert.ok(arquivos.get(`${RAIZ}/sitemap.xml`)!.includes(`${SITE}/como-vender-mais-com-ia`));
  assert.ok(arquivos.get(`${RAIZ}/lp/blog.html`)!.includes('href="/como-vender-mais-com-ia"'));
  const backups = [...arquivos.keys()].filter((k) => k.endsWith(".bak"));
  assert.equal(backups.length, 3, backups.join(", "));
  assert.ok([...arquivos.keys()].some((k) => /wp-content\/uploads\/\d{4}\/\d{2}\/como-vender-mais-com-ia-capa\.jpg$/.test(k)));
  // de novo: idempotente (sem regra duplicada nem item repetido no blog)
  await publicarArtigo({ cfg, token: "TOKEN", artigo, capa: null });
  assert.equal(arquivos.get(`${RAIZ}/.htaccess`)!.split("^como-vender-mais-com-ia/").length, 2);
  assert.equal(arquivos.get(`${RAIZ}/lp/blog.html`)!.split('class="ed-thumb" href="/como-vender-mais-com-ia"').length, 2);
});

test("simulação não grava nada", async () => {
  const antes = new Map(arquivos);
  const r = await publicarArtigo({ cfg, token: "TOKEN", artigo, capa: null, simular: true });
  assert.ok(r.plano.rota?.includes("como-vender-mais-com-ia"));
  assert.deepEqual([...arquivos], [...antes]);
});

test("endereço ocupado por página que não é da VitiCONTENT: para antes de mexer", async () => {
  await assert.rejects(publicarArtigo({ cfg, token: "TOKEN", artigo: { ...artigo, slug: "quem-somos" }, capa: null }), (e: ErroPublicacao) => {
    assert.match(e.message, /já abre uma página/);
    assert.match(e.message, /Nada foi alterado/);
    return true;
  });
  assert.equal(arquivos.get(`${RAIZ}/.htaccess`), fx("htaccess.txt"));
});

test("site quebra depois do .htaccess: restaura tudo sozinho e explica", async () => {
  quebrarComBloco = true;
  const original = fx("htaccess.txt");
  await assert.rejects(publicarArtigo({ cfg, token: "TOKEN", artigo, capa: Buffer.from([0xff, 0xd8]) }), (e: ErroPublicacao) => {
    assert.equal(e.restaurado, true);
    assert.match(e.message, /home respondeu 500/);
    assert.match(e.message, /restaurados/);
    const falhou = e.etapas.find((x) => x.ok === false)!;
    assert.equal(falhou.nome, "Atualizar as rotas (.htaccess)");
    assert.equal(e.etapas.at(-1)!.nome, "Restaurar o site como estava");
    return true;
  });
  assert.equal(arquivos.get(`${RAIZ}/.htaccess`), original);
  assert.ok(!arquivos.has(`${RAIZ}/lp/como-vender-mais-com-ia.html`), "página nova vai para a lixeira");
  assert.ok(lixeira.some((x) => x.endsWith("como-vender-mais-com-ia-capa.jpg")));
});

test("chave recusada pelo cPanel: mensagem clara", async () => {
  const f = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, i?: RequestInit) => (String(u).includes(":2083") ? new Response("", { status: 401 }) : f(u, i))) as typeof fetch;
  await assert.rejects(publicarArtigo({ cfg, token: "TOKEN", artigo, capa: null }), /recusou o usuário ou a chave/);
});

test("com retrato do site: Leia também vira páginas do mesmo assunto e o plano mostra conflitos e arquivos", async () => {
  const { analisarPagina, montarRetrato } = await import("../src/lib/retrato.js");
  const pag = (t: string, kw: string) => `<html><head><title>${t}</title><meta name="keywords" content="${kw}"><meta name="description" content="Sobre ${t}."><meta property="og:type" content="article"></head><body><article><h1>${t}</h1></article></body></html>`;
  const retrato = montarRetrato({ dominio: SITE, paginas: [
    analisarPagina(`${SITE}/vender-mais-com-ia`, pag("Como vender mais com IA no WhatsApp", "vender mais com ia")),
    analisarPagina(`${SITE}/crm-com-ia`, pag("CRM com IA para vender mais", "crm com ia")),
    analisarPagina(`${SITE}/marketing-juridico`, pag("Marketing jurídico", "marketing jurídico")),
  ] });
  const r = await publicarArtigo({ cfg, token: "TOKEN", artigo, capa: null, palavraChave: "vender mais com ia", retrato });
  const html = arquivos.get(`${RAIZ}/lp/como-vender-mais-com-ia.html`)!;
  const rel = html.slice(html.indexOf('<section class="related"'), html.indexOf("</section>", html.indexOf('<section class="related"')));
  assert.ok(rel.includes(`${SITE}/vender-mais-com-ia`) && rel.includes(`${SITE}/crm-com-ia`), rel);
  assert.ok(!rel.includes("marketing-juridico"));
  assert.equal(r.plano.conflitos?.[0]?.url, `${SITE}/vender-mais-com-ia`);
  assert.ok(r.plano.avisos.some((a) => a.includes("canibalização")));
  assert.ok(r.plano.arquivosAfetados?.some((a) => a.startsWith("lp/como-vender-mais-com-ia.html")));
});

test("sem retrato: avisa que o Leia também saiu igual ao do modelo", async () => {
  const r = await publicarArtigo({ cfg, token: "TOKEN", artigo, capa: null, simular: true });
  assert.ok(r.plano.avisos.some((a) => a.includes("Sem retrato do site")));
});
