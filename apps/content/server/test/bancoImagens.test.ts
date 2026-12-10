// Capa automática: licenças aceitas, pessoa pública via Wikidata/Commons, banco de imagens e o plano depois da geração.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarBanco, buscarPessoaPublica, chaveCapa, encontrarFotoCapa, licencaLivre, planoCapa } from "../src/lib/bancoImagens.js";

const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

// Fetch falso: responde pela parte da URL.
function falso(rotas: Record<string, unknown>) {
  const chamadas: { url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    chamadas.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const k = Object.keys(rotas).find((x) => url.includes(x));
    return k ? resp(rotas[k]) : resp({}, 404);
  }) as unknown as typeof fetch;
  return { f, chamadas };
}

test("licença: aceita CC BY, CC BY-SA, CC0 e domínio público; recusa NC, ND e uso justo", () => {
  for (const l of ["CC BY 2.0", "CC BY-SA 4.0", "CC BY-SA 3.0 de", "CC0", "Public domain", "PD-self"]) assert.ok(licencaLivre(l), l);
  for (const l of ["CC BY-NC 2.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0", "Fair use", "", "Copyrighted"]) assert.ok(!licencaLivre(l), l);
});

const wikidata = (claims: object) => ({
  "wbsearchentities": { search: [{ id: "Q1" }] },
  "wbgetentities": { entities: { Q1: { claims } } },
});
const humanoComFoto = { P31: [{ mainsnak: { datavalue: { value: { id: "Q5" } } } }], P18: [{ mainsnak: { datavalue: { value: "Pessoa X.jpg" } } }] };
const commons = (licenca: string) => ({
  "commons.wikimedia.org": { query: { pages: { "1": { imageinfo: [{ mime: "image/jpeg", url: "https://upload/x.jpg", thumburl: "https://upload/x-1400.jpg", descriptionurl: "https://commons/File:X", extmetadata: { LicenseShortName: { value: licenca }, Artist: { value: '<a href="u">Fulano de Tal</a>' } } }] } } } },
});

test("pessoa pública: usa a foto do Wikidata com licença livre e monta o crédito", async () => {
  const { f, chamadas } = falso({ ...wikidata(humanoComFoto), ...commons("CC BY-SA 4.0") });
  const foto = await buscarPessoaPublica("Pessoa X", f);
  assert.ok(foto);
  assert.equal(foto.url, "https://upload/x-1400.jpg");
  assert.equal(foto.fonte, "wikimedia");
  assert.equal(foto.credito, "Foto: Fulano de Tal · CC BY-SA 4.0 · Wikimedia Commons");
  assert.ok(chamadas.every((c) => c.headers["User-Agent"]?.startsWith("VitiCONTENT")));
});

test("pessoa pública: recusa foto não comercial e quem não é pessoa", async () => {
  assert.equal(await buscarPessoaPublica("Pessoa X", falso({ ...wikidata(humanoComFoto), ...commons("CC BY-NC 2.0") }).f), null);
  const empresa = { P31: [{ mainsnak: { datavalue: { value: { id: "Q4830453" } } } }], P18: humanoComFoto.P18 };
  assert.equal(await buscarPessoaPublica("Empresa Y", falso({ ...wikidata(empresa), ...commons("CC BY 2.0") }).f), null);
});

const pexels = { "api.pexels.com": { photos: [1, 2, 3].map((i) => ({ url: `https://pexels/${i}`, photographer: `Fotógrafo ${i}`, src: { original: `https://img/${i}.jpeg` } })) } };

test("banco: sem chave não busca; com chave pega retrato e o Refazer traz a próxima", async () => {
  const { f, chamadas } = falso(pexels);
  assert.equal(await buscarBanco("lawyer portrait", 0, f, ""), null);
  assert.equal(chamadas.length, 0);
  const a = await buscarBanco("lawyer portrait", 0, f, "chave");
  assert.equal(a?.url, "https://img/1.jpeg?auto=compress&cs=tinysrgb&w=1400");
  assert.equal(a?.credito, "");
  assert.match(chamadas[0].url, /orientation=portrait/);
  assert.equal(chamadas[0].headers.Authorization, "chave");
  assert.equal((await buscarBanco("lawyer portrait", 1, f, "chave"))?.autor, "Fotógrafo 2");
});

test("banco: sem Pexels usa o Pixabay (retrato vertical, foto grande)", async () => {
  const { f, chamadas } = falso({ "pixabay.com/api": { hits: [{ largeImageURL: "https://pixabay/1.jpg", user: "Autora", pageURL: "https://pixabay.com/p/1" }] } });
  const a = await buscarBanco("female lawyer office", 0, f, "", "chave-pixabay");
  assert.equal(a?.fonte, "pixabay");
  assert.equal(a?.url, "https://pixabay/1.jpg");
  assert.equal(a?.credito, "");
  assert.match(chamadas[0].url, /orientation=vertical/);
  assert.match(chamadas[0].url, /key=chave-pixabay/);
  assert.equal(await buscarBanco("x", 0, f, "", ""), null);
});

test("pessoa pública desligada ou sem foto livre cai no banco de imagens", async () => {
  process.env.PEXELS_API_KEY = "chave";
  try {
    const pedido = { origem: "pessoa_publica" as const, pessoaPublica: "Pessoa X", busca: "ceo speaking stage" };
    const { f, chamadas } = falso({ ...wikidata(humanoComFoto), ...commons("CC BY-SA 4.0"), ...pexels });
    assert.equal((await encontrarFotoCapa(pedido, { pessoasPublicas: false, f }))?.fonte, "pexels");
    assert.ok(!chamadas.some((c) => c.url.includes("wikidata")));
    const semLivre = falso({ ...wikidata(humanoComFoto), ...commons("CC BY-NC 2.0"), ...pexels });
    assert.equal((await encontrarFotoCapa(pedido, { pessoasPublicas: true, f: semLivre.f }))?.fonte, "pexels");
    assert.equal((await encontrarFotoCapa(pedido, { pessoasPublicas: true, f: falso({ ...wikidata(humanoComFoto), ...commons("CC BY 2.0") }).f }))?.fonte, "wikimedia");
  } finally { delete process.env.PEXELS_API_KEY; }
});

test("plano da capa depois da geração", () => {
  const validas = ["m-1", "equipe-completa"];
  const capa = (origem: "foto_do_cliente" | "pessoa_publica" | "banco_de_imagens" | "sem_pessoa", busca = "") => ({ origem, pessoaPublica: "", busca });
  assert.equal(planoCapa(capa("foto_do_cliente"), "m-1", validas), "manter");
  assert.equal(planoCapa(capa("foto_do_cliente", "owner portrait"), "m-999", validas), "buscar");
  assert.equal(planoCapa(capa("foto_do_cliente"), "nenhuma", validas), "reserva");
  assert.equal(planoCapa(capa("banco_de_imagens", "x"), "m-1", validas), "buscar");
  assert.equal(planoCapa(capa("pessoa_publica"), "nenhuma", []), "buscar");
  assert.equal(planoCapa(capa("sem_pessoa"), "nenhuma", validas), "nada");
  assert.equal(planoCapa(undefined, "nenhuma", validas), "reserva");
  assert.equal(chaveCapa({ origem: "banco_de_imagens", pessoaPublica: "", busca: " Lawyer Portrait " }), "banco_de_imagens:lawyer portrait");
});
