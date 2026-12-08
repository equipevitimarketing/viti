// Worker de montagem de vídeo (container content-render): print da fonte, voz e clone no HeyGen, render e salvamento.
// Um vídeo por vez (RENDER_CONCORRENCIA=1) para não disputar a CPU com o painel.
import "dotenv/config";
import { Worker } from "bullmq";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { coreDb } from "@viti/core";
import { db } from "./lib/db.js";
import { conexao, type TarefaVideo } from "./lib/fila.js";
import { IMAGENS, pastaMarca, pastaProducao } from "./lib/marca.js";
import { atualizarStatusProducao } from "./lib/status.js";
import type { RoteiroVideo } from "./gerar/esquemas.js";
import { printDaFonte } from "./video/fonte.js";
import { baixar, comChaveHeygen, criarVideoClone, esperarVideo, gerarFala, heygenPronto, palavrasDoSrt } from "./video/heygen.js";
import { chaveHeygenDe } from "./lib/heygen-chave.js";
import { duracaoDe, prepararPagina, renderizar, rodar, stills, type Clone, type Palavra, type Plano } from "./video/motor.js";

type Render = { status: string; etapa: string; progresso?: number; video?: string; capa?: string; duracao?: number; avisos?: string[]; erro?: string; heygenId?: string; montadoEm?: string };
type Conteudo = { modo: "clone" | "narrado"; roteiro: RoteiroVideo; render?: Render };

async function etapa(pecaId: string, render: Render) {
  const p = await db.peca.findUnique({ where: { id: pecaId } });
  const c = (p?.conteudo as Conteudo | null) ?? null;
  if (!c) return;
  await db.peca.update({ where: { id: pecaId }, data: { conteudo: { ...c, render: { ...c.render, ...render } } } });
}

export const pastaVideo = (producaoId: string, pecaId: string, versao: number) => path.join(pastaProducao(producaoId), "video", `${pecaId}-v${versao}`);

async function montar({ pecaId, versao }: TarefaVideo) {
  const peca = await db.peca.findUniqueOrThrow({ where: { id: pecaId }, include: { producao: true } });
  if (peca.versao !== versao) return; // já pediram outra versão
  const c = peca.conteudo as Conteudo;
  const p = peca.producao;
  const r = c.roteiro;
  const modo = c.modo;
  const dir = pastaVideo(p.id, peca.id, versao);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const avisos: string[] = [];

  const cfg = await db.configIA.findUnique({ where: { empresaId: p.empresaId } });
  if (!heygenPronto()) throw new Error("Conecte a API do HeyGen em Configurações, passo 2 (Redes).");
  if (modo === "clone" && !cfg?.heygenAvatarId) throw new Error("Escolha o clone do HeyGen em Configurações, passo 2 (Redes).");
  if (!cfg?.heygenVozId) throw new Error("Escolha a voz do HeyGen em Configurações, passo 2 (Redes).");

  // 1. O fato: print da fonte original e imagens enviadas
  await etapa(peca.id, { status: "montando", etapa: "Fazendo o print da fonte", progresso: 0 });
  const fonte = (p.fonte as { url?: string; veiculo?: string; titulo?: string; data?: string } | null) ?? null;
  let print: Plano["print"] = null;
  if (fonte?.url) {
    const pr = await printDaFonte(fonte.url, path.join(dir, "print.jpg")).catch((e) => { avisos.push(`print da fonte falhou: ${(e as Error).message}`); return null; });
    if (pr) print = { src: "print.jpg", w: pr.w, h: pr.h, foco: pr.foco };
    else avisos.push("A página da fonte não abriu (bloqueio ou paywall): o vídeo usa o cartão com a manchete.");
  }
  const anexos = (await db.anexoProducao.findMany({ where: { producaoId: p.id, pecaId: null, papel: "midia" }, orderBy: { criadoEm: "asc" } })).filter((a) => IMAGENS.includes(a.mime) && a.caminho);
  const imagens: Plano["imagens"] = [];
  for (const [i, a] of anexos.entries()) {
    const nome = `img${i}${path.extname(a.caminho!) || ".jpg"}`;
    await copyFile(path.join(pastaProducao(p.id), a.caminho!), path.join(dir, nome));
    imagens.push({ src: nome });
  }

  // 2. Voz com tempo por palavra (e o clone falando exatamente esse áudio)
  await etapa(peca.id, { status: "montando", etapa: "Gerando a voz no HeyGen" });
  let palavras: Palavra[] = [];
  let voz = path.join(dir, "voz.mp3");
  let clone: Clone | null = null;
  let audioUrl: string | null = null;
  try {
    const fala = await gerarFala(r.fala, cfg.heygenVozId);
    await baixar(fala.audioUrl, voz);
    palavras = fala.palavras;
    audioUrl = fala.audioUrl;
    if (!palavras.length) throw new Error("a voz veio sem o tempo das palavras");
  } catch (e) {
    if (modo !== "clone") throw new Error(`A voz escolhida não gerou áudio com tempo por palavra (${(e as Error).message}). Escolha outra voz em Configurações.`);
    avisos.push(`Voz separada indisponível (${(e as Error).message}); o clone fala o roteiro direto e a legenda vem do SRT do HeyGen.`);
    audioUrl = null;
  }

  if (modo === "clone") {
    await etapa(peca.id, { status: "montando", etapa: "Pedindo o clone ao HeyGen" });
    const pedido = { avatarId: cfg.heygenAvatarId!, titulo: `VitiCONTENT · ${p.titulo || p.tema}`, ...(audioUrl ? { audioUrl } : { texto: r.fala, vozId: cfg.heygenVozId }) };
    let criado: { id: string; formato: string };
    try { criado = await criarVideoClone({ ...pedido, transparente: true }); }
    catch (e) {
      // avatar sem recorte (matting): pede com fundo verde e recorta aqui
      if (!/matting|webm|output_format|transparent|background/i.test((e as Error).message)) throw e;
      criado = await criarVideoClone({ ...pedido, transparente: false });
    }
    await etapa(peca.id, { status: "montando", etapa: "O HeyGen está gerando o clone", heygenId: criado.id });
    const pronto = await esperarVideo(criado.id, (min) => etapa(peca.id, { status: "montando", etapa: `O HeyGen está gerando o clone (${Math.round(min)} min)` }));
    const alpha = criado.formato === "webm";
    const arq = path.join(dir, alpha ? "clone.webm" : "clone.mp4");
    await baixar(pronto.video_url!, arq);
    clone = { arquivo: arq, alpha };
    if (!audioUrl) {
      // sem voz separada: áudio e legenda saem do próprio vídeo do clone
      voz = path.join(dir, "voz.m4a");
      await rodar("ffmpeg", ["-v", "error", "-y", "-i", arq, "-vn", "-c:a", "aac", "-b:a", "192k", voz]);
      if (!pronto.subtitle_url) throw new Error("O HeyGen não devolveu a legenda do clone.");
      const srt = path.join(dir, "clone.srt");
      await baixar(pronto.subtitle_url, srt);
      palavras = palavrasDoSrt(await readFile(srt, "utf8"));
    }
  }

  // 3. Plano para o motor
  const durVoz = await duracaoDe(voz).catch(() => 0);
  const fimFala = Math.max(palavras[palavras.length - 1]?.e ?? 0, Math.min(durVoz, (palavras[palavras.length - 1]?.e ?? 0) + 0.6));
  const empresa = await coreDb.empresa.findUnique({ where: { id: p.empresaId } });
  const viti = empresa?.slug === "vitimarketing";
  const logoMat = viti ? null : await db.materialMarca.findFirst({ where: { empresaId: p.empresaId, papel: "logo" }, orderBy: { criadoEm: "desc" } });
  let logo: string | null = null;
  if (logoMat?.caminho && existsSync(path.join(pastaMarca(p.empresaId), logoMat.caminho))) {
    logo = `logo${path.extname(logoMat.caminho)}`;
    await copyFile(path.join(pastaMarca(p.empresaId), logoMat.caminho), path.join(dir, logo));
  }
  const ig = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId: p.empresaId, rede: "instagram" } } });
  const handle = ig?.perfil ? (ig.perfil.startsWith("@") ? ig.perfil : `@${ig.perfil.replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "")}`) : viti ? "@vitimarketing" : "";
  // Cores da identidade do cliente (guia aprendido): destaque e os fundos claro/escuro da paleta. A Viti usa as do motor.
  const guia = viti ? null : await db.guiaMarca.findUnique({ where: { empresaId: p.empresaId } });
  const g = guia?.status === "pronto" ? (guia.guia as { corDestaque?: string; cores?: { hex: string }[] }) : null;
  const hex = (h?: string) => (h && /^#[0-9a-f]{6}$/i.test(h) ? h : null);
  const luz = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
  const paleta = (g?.cores ?? []).map((x) => hex(x.hex)).filter((x): x is string => !!x).sort((a, b) => luz(a) - luz(b));
  const cores = {
    destaque: hex(g?.corDestaque),
    escuro: paleta[0] && luz(paleta[0]) < 60 ? paleta[0] : null,
    claro: paleta.length && luz(paleta[paleta.length - 1]) > 215 ? paleta[paleta.length - 1] : null,
  };
  const plano: Plano = {
    modo, titulo: r.titulo, fimFala: +fimFala.toFixed(3), duracao: +(fimFala + 2.4).toFixed(3),
    kicker: r.kicker, palavrasChave: r.palavrasChave,
    fonte: fonte?.veiculo || fonte?.titulo ? { veiculo: fonte.veiculo ?? "", titulo: fonte.titulo ?? "", data: fonte.data ?? "" } : null,
    print, imagens, cenas: r.cenas,
    marca: { nome: empresa?.nome ?? "", handle, logo, viti, fraseFinal: r.fraseFinal, destaqueFinal: r.destaqueFinal, cores },
  };
  await prepararPagina(dir, plano, palavras);

  // 4. Conferência e render
  await etapa(peca.id, { status: "montando", etapa: "Conferindo as cenas" });
  const tempos = Array.from({ length: Math.ceil(plano.duracao / 4) }, (_, i) => +(i * 4 + 1).toFixed(2)).filter((t) => t < plano.duracao);
  avisos.push(...(await stills(dir, tempos, path.join(dir, "qa.jpg"))));
  await etapa(peca.id, { status: "montando", etapa: "Montando o vídeo", progresso: 0 });
  let ultimo = 0;
  await renderizar({
    dir, plano, voz, clone, saida: path.join(dir, "final.mp4"), capa: path.join(dir, "capa.jpg"),
    aoProgresso: (x) => { if (x - ultimo >= 0.1) { ultimo = x; void etapa(peca.id, { status: "montando", etapa: `Montando o vídeo (${Math.round(x * 100)}%)`, progresso: x }); } },
  });

  // 5. Pronto para revisar (ou já aprovado, se o cliente publica direto)
  const atual = await db.peca.findUniqueOrThrow({ where: { id: peca.id } });
  if (atual.versao !== versao) return;
  const status = empresa?.aprovacao === "direto" ? "aprovada" : "pronta";
  const base = `/api/pecas/${peca.id}/video`;
  await db.peca.update({
    where: { id: peca.id },
    data: {
      status,
      conteudo: { ...(atual.conteudo as Conteudo), render: { status: "pronto", etapa: "Pronto", progresso: 1, video: `${base}?v=${versao}`, capa: `${base}/capa?v=${versao}`, duracao: +plano.duracao.toFixed(1), avisos, montadoEm: new Date().toISOString() } },
    },
  });
  await atualizarStatusProducao(p.id);
  console.log(`vídeo ${peca.id} v${versao} (${modo}) pronto: ${plano.duracao.toFixed(1)} s`);
}

const worker = new Worker<TarefaVideo>("video", async (job) => {
  const peca = await db.peca.findUnique({ where: { id: job.data.pecaId }, select: { producao: { select: { empresaId: true } } } });
  return comChaveHeygen(peca ? await chaveHeygenDe(peca.producao.empresaId) : null, () => montar(job.data));
}, {
  connection: conexao, concurrency: Number(process.env.RENDER_CONCORRENCIA ?? 1), lockDuration: 120_000,
});
worker.on("failed", async (job, err) => {
  console.error("vídeo falhou", job?.data, err.message);
  if (!job) return;
  const peca = await db.peca.findUnique({ where: { id: job.data.pecaId } });
  if (!peca || peca.versao !== job.data.versao) return;
  const c = peca.conteudo as Conteudo | null;
  await db.peca.update({ where: { id: peca.id }, data: { status: "erro", erro: err.message, conteudo: c ? { ...c, render: { ...c.render, status: "erro", etapa: "Erro", erro: err.message } } : undefined } });
  await atualizarStatusProducao(peca.producaoId);
});
console.log("Worker de vídeo no ar");
