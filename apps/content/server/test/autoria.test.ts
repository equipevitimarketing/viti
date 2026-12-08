// Autor e chamada para ação: importar do site, trocar os blocos do modelo e schema.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extrairAutoria, aplicarAutoria, autorEscolhido, chamadaEscolhida, validarAutoria, type Autor, type Chamada } from "../src/lib/autoria.js";
import { montarPagina } from "../src/lib/site.js";

const ler = (n: string) => readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", n), "utf8");

test("importa o autor e a chamada de um artigo publicado da Viti", () => {
  const { autor, chamada } = extrairAutoria(ler("artigo-recente.html"));
  assert.equal(autor?.nome, "Gleisson Nascimento");
  assert.equal(autor?.rotulo, "Autor");
  assert.equal(autor?.cargo, "CEO e fundador da Vitimarketing");
  assert.match(autor!.foto!, /gleisson-nascimento-avatar\.webp$/);
  assert.match(autor!.bio, /^Gleisson Nascimento é fundador/);
  assert.doesNotMatch(autor!.bio, /Ver perfil completo/);
  assert.equal(autor?.perfilUrl, "https://www.vitimarketing.com.br/gleisson-nascimento");
  assert.equal(autor?.redes.instagram, "https://www.instagram.com/vitimarketing");
  assert.equal(autor?.redes.whatsapp, "https://wa.me/5562992536387");
  assert.equal(autor?.redes.site, "https://www.vitimarketing.com.br/");
  assert.equal(chamada?.botao, "Falar com a Vitimarketing");
  assert.equal(chamada?.acao, "formulario");
});

const autor: Autor = { id: "a1", nome: "Maria Souza", rotulo: "Autora", cargo: "Sócia", foto: "https://x.test/maria.jpg", bio: "Advogada há 12 anos.", perfilUrl: "https://x.test/maria", redes: { instagram: "https://instagram.com/maria", linkedin: "https://linkedin.com/in/maria" }, padrao: true };
const chamada: Chamada = { id: "c1", nome: "Padrão", titulo: "Quer conversar?", texto: "Fale com a equipe.", botao: "Falar agora", acao: "formulario", link: null, padrao: true };
const meta = { url: "https://x.test/s", dominio: "https://x.test", urlBlog: null, imagem: null, dataIso: "2026-12-08", dataTexto: "8 de dezembro de 2026", autor: null, nomeSite: "X" };
const art = { titulo: "Título", metaDescricao: "d", slug: "s", resumo: "r", html: "<h2>A</h2><p>b</p>", faq: [] };

test("página: troca o bloco do autor e a chamada do modelo, mantendo a estrutura e o botão do formulário", () => {
  const avisos: string[] = [];
  const p = montarPagina(ler("artigo-recente.html"), art, { ...meta, avisos, autoria: { autor, chamada } });
  const sa = p.slice(p.indexOf('<section class="author"'), p.indexOf("</section>", p.indexOf('<section class="author"')));
  assert.ok(sa.includes('<div class="author-head">'));
  assert.ok(sa.includes("Maria Souza") && sa.includes("Autora") && sa.includes("Advogada há 12 anos.") && sa.includes("Ver perfil completo"));
  assert.ok(!sa.includes("Gleisson"), "não sobra o autor do modelo");
  assert.ok(sa.includes('class="icons"') && sa.includes("linkedin.com/in/maria"));
  const sc = p.slice(p.indexOf('<section class="final-cta"'), p.indexOf("</section>", p.indexOf('<section class="final-cta"')));
  assert.ok(sc.includes("<h2>Quer conversar?</h2>") && sc.includes("data-vm-open") && sc.includes(">Falar agora</button>"));
  assert.ok(p.includes('<strong>Por <a href="https://x.test/maria" rel="author">Maria Souza</a></strong>'));
  assert.equal(p.split('<section class="author"').length, 2);
  assert.equal(p.split('<section class="final-cta"').length, 2);
  const ld = [...p.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((d) => d["@type"] === "Article");
  assert.deepEqual(ld.author, { "@type": "Person", name: "Maria Souza", jobTitle: "Sócia", url: "https://x.test/maria", image: "https://x.test/maria.jpg", sameAs: ["https://instagram.com/maria", "https://linkedin.com/in/maria"] });
  assert.ok(p.includes('<meta property="article:author" content="https://x.test/maria">'));
  assert.deepEqual(avisos, []);
});

test("modelo sem blocos: entram autor e chamada próprios depois do texto; formulário sem botão vira link ou some com aviso", () => {
  const modelo = "<!DOCTYPE html><html><head><title>x</title></head><body><main><article><h1>Velho</h1><p>texto</p></article></main></body></html>";
  const avisos: string[] = [];
  const p = montarPagina(modelo, art, { ...meta, avisos, autoria: { autor, chamada: { ...chamada, link: "https://wa.me/55" } } });
  assert.ok(p.indexOf('<section class="author"') > p.indexOf("<p>b</p>"));
  assert.ok(p.indexOf('<section class="final-cta"') < p.indexOf("</article>"));
  assert.ok(p.includes('href="https://wa.me/55"'));
  assert.equal(avisos.length, 1);
  const avisos2: string[] = [];
  const p2 = montarPagina(modelo, art, { ...meta, avisos: avisos2, autoria: { autor: null, chamada } });
  assert.ok(!p2.includes("final-cta") && !p2.includes('class="author"'));
  assert.match(avisos2[0], /saiu sem a chamada/);
});

test("escolha na produção e validação", () => {
  const a = { autores: [{ ...autor, padrao: false }, { ...autor, id: "a2", nome: "Padrão", padrao: true }], chamadas: [chamada, { ...chamada, id: "c2", padrao: false, titulo: "Outra" }] };
  assert.equal(autorEscolhido(a)?.id, "a2");
  assert.equal(autorEscolhido(a, "a1")?.id, "a1");
  assert.equal(chamadaEscolhida(a, { chamadaId: "c2", tituloChamada: "Título da produção" })?.titulo, "Título da produção");
  assert.equal(chamadaEscolhida(a, { semChamada: true }), null);
  assert.throws(() => validarAutoria({ autores: [{ ...autor, foto: "javascript:alert(1)" }], chamadas: [] }));
  assert.throws(() => validarAutoria({ autores: [], chamadas: [{ ...chamada, acao: "link", link: null }] }));
  // texto com HTML é escapado
  const r = aplicarAutoria("<article></article>", 9, { ...autor, nome: "<b>x</b>" }, null);
  assert.ok(r.pagina.includes("&lt;b&gt;x&lt;/b&gt;"));
});
