// Publicação segura de vídeos com o apresentador digital: aviso, conferência do roteiro, SRT, descrição e rótulos.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AVISO_AVATAR, comAvisoAvatar, conferirRoteiro, descricaoDoVideo, fontesDoVideo, gerarSrt, gerarTranscricao, termosEleitorais, videoObject } from "../src/video/transparencia.js";
import { publicarReelInstagram } from "../src/lib/meta.js";
import type { RoteiroVideo } from "../src/gerar/esquemas.js";

const roteiro = (extra: Partial<RoteiroVideo> = {}): RoteiroVideo => ({
  titulo: "STJ e honorários", resumo: "O STJ fixou que honorários seguem a tabela. Isso muda a cobrança no contencioso.",
  fontes: [{ afirmacao: "o STJ decidiu em março", fonte: "STJ, REsp 1.234.567", url: "https://stj.jus.br/x", primaria: true, noMaterial: true }],
  temaPolitico: { restrito: false, motivo: "" },
  fala: "O STJ decidiu em março. Isso muda tudo! Veja por quê.", kicker: "STJ", palavrasChave: ["STJ"],
  cenas: [{ tipo: "destaque_fonte", inicio: "O STJ decidiu", fim: "em março", linhas: [], destaque: "", rotulo: "", numero: "", barras: [], tema: "escuro", imagem: -1, fonte: -1 }],
  fraseFinal: "Siga", destaqueFinal: "Siga", ...extra,
});

test("aviso do apresentador digital entra uma vez só, no fim", () => {
  const t = comAvisoAvatar("Texto do post");
  assert.equal(t, `Texto do post\n\n${AVISO_AVATAR}.`);
  assert.equal(comAvisoAvatar(t), t);
  assert.equal(comAvisoAvatar(""), `${AVISO_AVATAR}.`);
});

test("termos eleitorais: pega eleição e candidato a cargo, não pega voto do relator nem candidato a vaga", () => {
  assert.ok(termosEleitorais("Eleições 2026: o que muda").length > 0);
  assert.ok(termosEleitorais("o candidato a prefeito foi multado").length > 0);
  assert.ok(termosEleitorais("decisão do TSE sobre urnas").length > 0);
  assert.equal(termosEleitorais("O voto do relator no STJ foi seguido. Candidato aprovado no concurso.", "Senado aprova lei").length, 0);
});

test("conferência: roteiro limpo passa; sem respaldo, político e sem prova visual são apontados", () => {
  const ok = conferirRoteiro(roteiro(), { tema: "honorários", fonteUrl: "https://stj.jus.br/x" });
  assert.equal(ok.semRespaldo.length, 0);
  assert.equal(ok.politico, null);
  assert.equal(ok.semProvaVisual, false);

  const ruim = conferirRoteiro(roteiro({
    fontes: [{ afirmacao: "70% dos advogados", fonte: "", url: "", primaria: false, noMaterial: false }],
    cenas: [],
  }), { tema: "honorários", fonteUrl: "https://stj.jus.br/x" });
  assert.equal(ruim.semRespaldo.length, 1);
  assert.equal(ruim.semProvaVisual, true);

  assert.match(conferirRoteiro(roteiro({ temaPolitico: { restrito: true, motivo: "candidato em campanha" } }), {}).politico!, /candidato/);
  assert.match(conferirRoteiro(roteiro(), { tema: "segundo turno das eleições" }).politico!, /eleitora|turno|eleicoes/);
});

test("SRT a partir das palavras e transcrição por frase", () => {
  const p = "O STJ decidiu em março. Isso muda tudo!".split(" ").map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
  const srt = gerarSrt(p);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:02,400\nO STJ decidiu em março\.\n\n2\n00:00:02,500 --> 00:00:03,900\nIsso muda tudo!\n$/);
  assert.equal(gerarTranscricao("Uma frase.  Outra frase! E mais?"), "Uma frase.\nOutra frase!\nE mais?\n");
});

test("descrição: resumo no YouTube/TikTok, fontes com link só onde é clicável, aviso e hashtags no fim", () => {
  const fontes = fontesDoVideo(roteiro(), { url: "https://stj.jus.br/x", veiculo: "STJ", titulo: "Tese fixada" });
  assert.equal(fontes.length, 1, "a mesma URL não repete");
  const yt = descricaoDoVideo({ rede: "youtube", texto: "Entenda a tese.", hashtags: ["direito"], resumo: "Resumo em duas linhas.", fontes, apresentador: true });
  assert.equal(yt, `Resumo em duas linhas.\n\nEntenda a tese.\n\nFontes:\n- STJ: Tese fixada https://stj.jus.br/x\n\n${AVISO_AVATAR}.\n\n#direito`);
  const ig = descricaoDoVideo({ rede: "instagram", texto: "Legenda aprovada", hashtags: [], resumo: "Resumo", fontes, apresentador: true });
  assert.equal(ig, `Legenda aprovada\n\nFontes:\n- STJ: Tese fixada\n\n${AVISO_AVATAR}.`);
  const narrado = descricaoDoVideo({ rede: "instagram", texto: "Legenda", fontes: [], apresentador: false });
  assert.equal(narrado, "Legenda");
});

test("VideoObject leva o autor real como criador", () => {
  const v = videoObject({ nome: "Vídeo", descricao: "d", capaUrl: "https://x/capa.jpg", videoUrl: "https://x/video.mp4", duracao: 75, publicadoEm: new Date("2026-12-10T00:00:00Z"),
    autor: { nome: "Gleisson Nascimento", cargo: "CEO" }, empresa: { nome: "Vitimarketing", site: "https://www.vitimarketing.com.br" }, transcricao: "Fala." });
  assert.equal(v["@type"], "VideoObject");
  assert.equal(v.duration, "PT1M15S");
  assert.deepEqual(v.creator, { "@type": "Person", name: "Gleisson Nascimento", jobTitle: "CEO", worksFor: { "@type": "Organization", name: "Vitimarketing" } });
});

// --- Rótulo de IA no Reels ---
const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
function metaFalsa(aceitaRotulo: boolean) {
  const contêineres: URLSearchParams[] = [];
  globalThis.fetch = (async (entrada: string | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const corpo = init?.body ? new URLSearchParams(String(init.body)) : null;
    const p = url.pathname.replace(/^\/v[\d.]+\//, "");
    if (p === "1784/media") {
      contêineres.push(corpo!);
      if (corpo!.get("is_ai_generated") && !aceitaRotulo) return json({ error: { message: "(#100) Invalid parameter", code: 100 } }, 400);
      return json({ id: "reel" });
    }
    if (p === "reel") return json({ status_code: "FINISHED" });
    if (p === "1784/media_publish") return json({ id: "post1" });
    if (p === "post1") return json({ permalink: "https://www.instagram.com/reel/abc/" });
    return json({ error: { message: `caminho inesperado ${p}` } }, 404);
  }) as typeof fetch;
  return contêineres;
}

test("Reels com apresentador: pede o rótulo de IA pela API", async () => {
  const c = metaFalsa(true);
  const r = await publicarReelInstagram("1784", "TK", "https://x/video.mp4", "legenda", undefined, "facebook", true);
  assert.equal(r.rotulo, "aplicado");
  assert.equal(c[0].get("is_ai_generated"), "true");
});

test("Reels: se a Meta recusar o parâmetro, publica sem ele e avisa para marcar no app", async () => {
  const c = metaFalsa(false);
  const r = await publicarReelInstagram("1784", "TK", "https://x/video.mp4", "legenda", undefined, "facebook", true);
  assert.equal(r.rotulo, "manual");
  assert.equal(c.length, 2);
  assert.equal(c[1].get("is_ai_generated"), null);
  assert.equal(r.link, "https://www.instagram.com/reel/abc/");
});

test("Reels sem apresentador: não manda o rótulo", async () => {
  const c = metaFalsa(true);
  const r = await publicarReelInstagram("1784", "TK", "https://x/video.mp4", "legenda");
  assert.equal(r.rotulo, null);
  assert.equal(c[0].get("is_ai_generated"), null);
});
