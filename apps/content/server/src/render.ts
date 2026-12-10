// Worker de montagem de vídeo (container content-render): print da fonte, voz e clone no HeyGen, render e salvamento.
// Um vídeo por vez (RENDER_CONCORRENCIA=1) para não disputar a CPU com o painel.
import "dotenv/config";
import { Worker } from "bullmq";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { coreDb } from "@viti/core";
import { db } from "./lib/db.js";
import { conexao, type TarefaVideo } from "./lib/fila.js";
import { IMAGENS, pastaMarca, pastaProducao } from "./lib/marca.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { Prisma } from "./generated/prisma/client.js";
import { Interrompida, condicaoTarefa, tarefaValida } from "./lib/interromper.js";
import type { RoteiroVideo } from "./gerar/esquemas.js";
import { printDaFonte } from "./video/fonte.js";
import { baixar, criarVideoClone, esperarVideo, gerarFala, palavrasDoSrt } from "./video/heygen.js";
import { credencialDaEmpresa } from "./video/credencial.js";
import { conferirRoteiro, gerarSrt, gerarTranscricao, usaApresentador } from "./video/transparencia.js";
import { duracaoDe, prepararPagina, renderizar, rodar, stills, PASTA_RENDER, type Clone, type Palavra, type Plano } from "./video/motor.js";
import { brollDoNarrado } from "./video/broll.js";

type Render = { status: string; etapa: string; progresso?: number; video?: string; capa?: string; duracao?: number; avisos?: string[]; erro?: string; heygenId?: string; montadoEm?: string };
type Conteudo = { modo: "clone" | "narrado"; roteiro: RoteiroVideo; render?: Render };

// Grava o andamento. Se a produção foi interrompida, para aqui (sem mexer na versão que voltou).
async function etapaDe(pecaId: string, tarefa: string | undefined, render: Render) {
  const p = await db.peca.findFirst({ where: condicaoTarefa(pecaId, tarefa) });
  if (!p) throw new Interrompida();
  const c = (p.conteudo as Conteudo | null) ?? null;
  if (!c) return;
  const r = await db.peca.updateMany({ where: condicaoTarefa(pecaId, tarefa), data: { conteudo: { ...c, render: { ...c.render, ...render } } } });
  if (!r.count) throw new Interrompida();
}

const carregar = (pecaId: string) => db.peca.findUniqueOrThrow({ where: { id: pecaId }, include: { producao: true } });

export const pastaVideo = (producaoId: string, pecaId: string, versao: number) => path.join(pastaProducao(producaoId), "video", `${pecaId}-v${versao}`);

async function montar({ pecaId, versao, tarefa }: TarefaVideo) {
  const peca = await db.peca.findUniqueOrThrow({ where: { id: pecaId }, include: { producao: true } });
  if (peca.versao !== versao) return; // já pediram outra versão
  if (!(await tarefaValida(pecaId, tarefa))) return; // interrompida antes de começar
  // Monta numa pasta à parte: o vídeo que já existia só é trocado no fim, então interromper não perde nada.
  const pronta = pastaVideo(peca.producaoId, peca.id, versao);
  const dir = `${pronta}.montando-${tarefa ?? Date.now()}`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  try {
    await montarEm(dir, pronta, peca, versao, tarefa);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function montarEm(dir: string, pronta: string, peca: Awaited<ReturnType<typeof carregar>>, versao: number, tarefa?: string) {
  const etapa = (pecaId: string, render: Render) => etapaDe(pecaId, tarefa, render);
  const c = peca.conteudo as Conteudo;
  const p = peca.producao;
  const r = c.roteiro;
  const modo = c.modo;
  const avisos: string[] = [];

  const cfg = await db.configIA.findUnique({ where: { empresaId: p.empresaId } });
  // Só a conexão desta empresa (nunca a de outra empresa nem a da Viti).
  const { chave } = await credencialDaEmpresa(p.empresaId, cfg);
  if (!chave) throw new Error("Esta conta ainda não tem a conexão de vídeo própria. Configure em Configurações, passo 2 (Clone e voz).");
  if (modo === "clone" && !cfg?.heygenAvatarId) throw new Error("Escolha o clone em Configurações, passo 2 (Redes).");
  if (!cfg?.heygenVozId) throw new Error("Escolha a voz do clone em Configurações, passo 2 (Redes).");

  // 1. O fato: print da fonte original e imagens enviadas
  await etapa(peca.id, { status: "montando", etapa: "Fazendo o print da fonte", progresso: 0 });
  const fonte = (p.fonte as { url?: string; veiculo?: string; titulo?: string; data?: string } | null) ?? null;
  let print: Plano["print"] = null;
  if (fonte?.url) {
    const pr = await printDaFonte(fonte.url, path.join(dir, "print.jpg")).catch((e) => { avisos.push(`print da fonte falhou: ${(e as Error).message}`); return null; });
    if (pr) print = { src: "print.jpg", w: pr.w, h: pr.h, foco: pr.foco };
    else avisos.push("A página da fonte não abriu (bloqueio ou paywall): o vídeo usa o cartão com a manchete.");
  }
  // Prova visual: print das outras fontes que o roteiro cita com link (até 3), para a cena prova_fonte.
  const provas: NonNullable<Plano["provas"]> = [];
  const principal = (fonte?.url ?? "").replace(/\/$/, "");
  for (const [i, f] of (r.fontes ?? []).entries()) {
    if (provas.length >= 3) break;
    const url = (f.url ?? "").trim();
    if (!f.noMaterial || !/^https?:\/\//i.test(url) || url.replace(/\/$/, "") === principal) continue;
    if (!(r.cenas ?? []).some((c) => c.tipo === "prova_fonte" && c.fonte === i)) continue;
    const arq = `prova${i}.jpg`;
    const pr = await printDaFonte(url, path.join(dir, arq)).catch(() => null);
    if (pr) provas.push({ fonte: i, src: arq, w: pr.w, h: pr.h, foco: pr.foco, credito: f.fonte });
    else avisos.push(`print da fonte "${f.fonte}" não abriu: a cena dela fica sem a prova visual`);
  }
  const anexos = (await db.anexoProducao.findMany({ where: { producaoId: p.id, pecaId: null, papel: "midia" }, orderBy: { criadoEm: "asc" } })).filter((a) => IMAGENS.includes(a.mime) && a.caminho);
  const imagens: Plano["imagens"] = [];
  for (const [i, a] of anexos.entries()) {
    const nome = `img${i}${path.extname(a.caminho!) || ".jpg"}`;
    await copyFile(path.join(pastaProducao(p.id), a.caminho!), path.join(dir, nome));
    imagens.push({ src: nome });
  }

  // 2. Voz com tempo por palavra (e o clone falando exatamente esse áudio)
  await etapa(peca.id, { status: "montando", etapa: "Preparando a narração" });
  let palavras: Palavra[] = [];
  let voz = path.join(dir, "voz.mp3");
  let clone: Clone | null = null;
  let audioUrl: string | null = null;
  try {
    const fala = await gerarFala(r.fala, cfg.heygenVozId, chave);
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
    await etapa(peca.id, { status: "montando", etapa: "Preparando o apresentador" });
    const pedido = { avatarId: cfg.heygenAvatarId!, titulo: `VitiCONTENT · ${p.titulo || p.tema}`, ...(audioUrl ? { audioUrl } : { texto: r.fala, vozId: cfg.heygenVozId }) };
    let criado: { id: string; formato: string };
    try { criado = await criarVideoClone({ ...pedido, transparente: true }, chave); }
    catch (e) {
      // avatar sem recorte (matting): pede com fundo verde e recorta aqui
      if (!/matting|webm|output_format|transparent|background/i.test((e as Error).message)) throw e;
      criado = await criarVideoClone({ ...pedido, transparente: false }, chave);
    }
    await etapa(peca.id, { status: "montando", etapa: "Gravando o apresentador", heygenId: criado.id });
    const pronto = await esperarVideo(criado.id, (min) => etapa(peca.id, { status: "montando", etapa: `Gravando o apresentador (${Math.round(min)} min)` }), chave);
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
    print, imagens, provas, cenas: r.cenas,
    marca: { nome: empresa?.nome ?? "", handle, logo, viti, fraseFinal: r.fraseFinal, destaqueFinal: r.destaqueFinal, cores },
  };
  // Narrado: B-roll real (vídeo ou foto do banco de imagens pela busca de cada cena), baixado para a pasta do vídeo.
  if (modo === "narrado") {
    await etapa(peca.id, { status: "montando", etapa: "Buscando imagens de apoio" });
    plano.broll = await brollDoNarrado(dir, r.cenas ?? [], palavras, avisos);
  }
  await prepararPagina(dir, plano, palavras);
  // Legenda revisada (SRT, do texto exato do roteiro) e transcrição, para as redes e para o site.
  await writeFile(path.join(dir, "legenda.srt"), gerarSrt(palavras));
  await writeFile(path.join(dir, "transcricao.txt"), gerarTranscricao(r.fala));
  if (usaApresentador(modo)) {
    const conf = conferirRoteiro(r, { tema: p.tema, fonteUrl: fonte?.url ?? null, fonteTitulo: fonte?.titulo ?? null });
    if (conf.semProvaVisual) avisos.push("O vídeo cita fonte, mas nenhuma cena mostra o print dela (destaque da fonte ou prova da fonte).");
    if (conf.secundarias.length) avisos.push(`Fonte não primária: ${conf.secundarias.map((f) => f.fonte).join("; ")}. Prefira a origem do dado.`);
  }

  // 4. Conferência e render
  await etapa(peca.id, { status: "montando", etapa: "Conferindo as cenas" });
  const tempos = Array.from({ length: Math.ceil(plano.duracao / 4) }, (_, i) => +(i * 4 + 1).toFixed(2)).filter((t) => t < plano.duracao);
  avisos.push(...(await stills(dir, tempos, path.join(dir, "qa.jpg"))));
  await etapa(peca.id, { status: "montando", etapa: "Montando o vídeo", progresso: 0 });
  let ultimo = 0;
  let parar = false;
  await renderizar({
    dir, plano, voz, clone, saida: path.join(dir, "final.mp4"), capa: path.join(dir, "capa.jpg"),
    // trilha própria da Viti (sintetizada, sem licença de terceiros), baixa e com ducking sob a voz
    trilha: modo === "narrado" ? path.join(PASTA_RENDER, "engine", "trilha", "viti-1.m4a") : null,
    aoProgresso: (x) => { if (x - ultimo >= 0.1) { ultimo = x; etapa(peca.id, { status: "montando", etapa: `Montando o vídeo (${Math.round(x * 100)}%)`, progresso: x }).catch((e) => { if (e instanceof Interrompida) parar = true; }); } },
    parar: () => parar,
  });

  // 5. Pronto para revisar (ou já aprovado, se o cliente publica direto)
  const atual = await db.peca.findFirst({ where: condicaoTarefa(peca.id, tarefa) });
  if (!atual || atual.versao !== versao) throw new Interrompida();
  // troca o vídeo desta versão pelo novo só agora
  await rm(pronta, { recursive: true, force: true });
  await rename(dir, pronta);
  const status = empresa?.aprovacao === "direto" ? "aprovada" : "pronta";
  const base = `/api/pecas/${peca.id}/video`;
  await db.peca.updateMany({
    where: condicaoTarefa(peca.id, tarefa),
    data: {
      status, tarefa: null, anterior: Prisma.DbNull,
      conteudo: { ...(atual.conteudo as Conteudo), render: { status: "pronto", etapa: "Pronto", progresso: 1, video: `${base}?v=${versao}&t=${Date.now()}`, capa: `${base}/capa?v=${versao}&t=${Date.now()}`, duracao: +plano.duracao.toFixed(1), avisos, montadoEm: new Date().toISOString() } },
    },
  });
  await atualizarStatusProducao(p.id);
  console.log(`vídeo ${peca.id} v${versao} (${modo}) pronto: ${plano.duracao.toFixed(1)} s`);
}

const worker = new Worker<TarefaVideo>("video", async (job) => montar(job.data), {
  connection: conexao, concurrency: Number(process.env.RENDER_CONCORRENCIA ?? 1), lockDuration: 120_000,
});
worker.on("failed", async (job, err) => {
  if (err instanceof Interrompida || err.name === "Interrompida") { console.log("vídeo interrompido", job?.data); return; }
  console.error("vídeo falhou", job?.data, err.message);
  if (!job) return;
  const peca = await db.peca.findFirst({ where: condicaoTarefa(job.data.pecaId, job.data.tarefa) });
  if (!peca || peca.versao !== job.data.versao) return;
  const c = peca.conteudo as Conteudo | null;
  await db.peca.updateMany({ where: condicaoTarefa(peca.id, job.data.tarefa), data: { status: "erro", erro: err.message, tarefa: null, conteudo: c ? { ...c, render: { ...c.render, status: "erro", etapa: "Erro", erro: err.message } } : undefined } });
  await atualizarStatusProducao(peca.producaoId);
});
console.log("Worker de vídeo no ar");
