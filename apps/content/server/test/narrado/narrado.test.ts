// Vídeo narrado v2: B-roll do banco (vídeo em quadros), página do motor sem erro e cenas novas montadas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { brollDoNarrado, tempoDoTrecho } from "../../src/video/broll.js";
import { prepararPagina, rodar, stills, type Palavra, type Plano } from "../../src/video/motor.js";
import { buscarVideoBanco } from "../../src/lib/bancoImagens.js";

const fala = "Sua empresa vende mais quando contrata mais? Essa conta mudou. Um agente conecta o WhatsApp, o estoque e o ERP. E o seu time fica com a decisão. Comenta AGENTE que eu te mando o artigo.";
const palavras: Palavra[] = [];
{ let t = 0.2; for (const w of fala.split(" ")) { const d = 0.15 + 0.045 * w.length; palavras.push({ w, s: +t.toFixed(3), e: +(t + d).toFixed(3) }); t += d + (/[.?]$/.test(w) ? 0.4 : 0.04); } }

const cena = (o: Record<string, unknown>) => ({ inicio: "", fim: "", linhas: [], itens: [], dados: [], barras: [], destaque: "", rotulo: "", numero: "", icone: "", tema: "escuro", imagem: -1, fonte: -1, busca: "", secao: { numero: "", titulo: "", subtitulo: "" }, ...o });
const cenas = [
  cena({ tipo: "capa", inicio: "Sua empresa vende", linhas: [{ texto: "Vende mais?", entra: "vende mais" }], destaque: "mais", itens: [{ texto: "", icone: "users", entra: "contrata" }] }),
  cena({ tipo: "fluxo", inicio: "Um agente conecta", rotulo: "Agente", icone: "bot", secao: { numero: "01", titulo: "O agente", subtitulo: "" },
    itens: [{ texto: "WhatsApp", icone: "message-circle", entra: "o WhatsApp" }, { texto: "Estoque", icone: "boxes", entra: "o estoque" }], dados: [{ rotulo: "Cotação", valor: "R$ 189", entra: "o ERP" }] }),
  cena({ tipo: "broll", inicio: "E o seu time", busca: "sales team", rotulo: "Seu time", linhas: [{ texto: "Decisão", entra: "a decisão" }] }),
  cena({ tipo: "cta", inicio: "Comenta AGENTE", destaque: "AGENTE", linhas: [{ texto: "Comenta", entra: "Comenta" }] }),
];

test("tempo do trecho acha a palavra na fala, sem acento e sem pontuação", () => {
  assert.ok(tempoDoTrecho(palavras, "E o seu time") > 0);
  assert.equal(tempoDoTrecho(palavras, "nao existe aqui"), -1);
});

test("busca de vídeo: Pixabay primeiro, arquivo até 1920 px e 3 s ou mais", async () => {
  const f = (async (url: string) => new Response(JSON.stringify(url.includes("pixabay") ? { hits: [
    { duration: 2, videos: { medium: { url: "https://x/curto.mp4", width: 1280, height: 720 } } },
    { duration: 12, user: "ana", pageURL: "https://pixabay.com/v/1", videos: { large: { url: "https://x/4k.mp4", width: 3840, height: 2160 }, medium: { url: "https://x/hd.mp4", width: 1920, height: 1080 } } },
  ] } : {}), { status: 200 })) as unknown as typeof fetch;
  const v = await buscarVideoBanco("sales team", 0, f, "chave", undefined);
  assert.equal(v?.url, "https://x/hd.mp4");
  assert.equal(v?.fonte, "pixabay");
  assert.equal(await buscarVideoBanco("x", 0, f, undefined, undefined), null);
});

test("narrado: baixa o B-roll, extrai os quadros e a página monta todas as cenas sem erro", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "narrado-"));
  try {
    const clipe = path.join(dir, "fonte.mp4");
    await rodar("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4", "-pix_fmt", "yuv420p", clipe]);
    const bytes = await readFile(clipe);
    const f = (async (url: string) => url.includes("pixabay.com/api")
      ? new Response(JSON.stringify({ hits: [{ duration: 4, user: "u", pageURL: "p", videos: { medium: { url: "https://cdn/clip.mp4", width: 640, height: 360 } } }] }), { status: 200 })
      : new Response(bytes, { status: 200 })) as unknown as typeof fetch;
    process.env.PIXABAY_API_KEY = "teste";
    const avisos: string[] = [];
    const broll = await brollDoNarrado(dir, cenas, palavras, avisos, f);
    delete process.env.PIXABAY_API_KEY;
    assert.deepEqual(avisos, []);
    assert.equal(broll["2"]?.tipo, "video");
    const qs = await readdir(path.join(dir, "broll2"));
    assert.ok(qs.length >= 60, `quadros: ${qs.length}`);
    const fimFala = palavras[palavras.length - 1].e;
    const plano: Plano = { modo: "narrado", titulo: "t", fimFala, duracao: fimFala + 2.4, kicker: "", palavrasChave: ["AGENTE"], fonte: null, print: null, imagens: [], provas: [], cenas, broll,
      marca: { nome: "Empresa", handle: "@empresa", logo: null, viti: false, fraseFinal: "Venda mais", destaqueFinal: "mais", cores: { destaque: "#1E66F5", escuro: null, claro: null } } };
    await prepararPagina(dir, plano, palavras);
    const tB = tempoDoTrecho(palavras, "E o seu time") + 0.8;
    const av = await stills(dir, [0.8, tempoDoTrecho(palavras, "o estoque") + 0.5, tB, fimFala + 1.5], path.join(dir, "qa.jpg"));
    assert.deepEqual(av, []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
