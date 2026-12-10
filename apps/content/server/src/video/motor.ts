// Motor de montagem do vídeo (HTML/GSAP da Viti capturado quadro a quadro + ffmpeg).
// Página: render/pagina.html + render/engine (viti.js, viti.css, opiniao.js). Cada vídeo tem uma pasta de trabalho.
import { spawn } from "node:child_process";
import { copyFile, mkdir, symlink, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { gravarSfx } from "./sfx.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
export const PASTA_RENDER = path.resolve(aqui, "../../render");
export const FPS = 30;
export const W = 1080, H = 1920;

export type Palavra = { w: string; s: number; e: number };
export type Plano = {
  modo: "clone" | "narrado";
  titulo: string;
  duracao: number; // total, com a tela final
  fimFala: number;
  kicker: string;
  palavrasChave: string[];
  fonte: { veiculo: string; titulo: string; data: string } | null;
  print: { src: string; w: number; h: number; foco: [number, number, number, number] | null } | null;
  imagens: { src: string }[];
  // Prints de outras fontes citadas (cena prova_fonte, pelo índice da fonte no roteiro).
  provas?: { fonte: number; src: string; w: number; h: number; foco: [number, number, number, number] | null; credito: string }[];
  cenas: unknown[];
  // Narrado: mídia do B-roll por índice da cena (foto do banco, foto enviada ou vídeo extraído em quadros JPG).
  broll?: Record<string, { tipo: "foto" | "video"; src?: string; base?: string; n?: number; fps?: number; credito?: string }>;
  marca: { nome: string; handle: string; logo: string | null; viti: boolean; fraseFinal: string; destaqueFinal: string; cores?: { destaque: string | null; escuro: string | null; claro: string | null } };
};

export function rodar(cmd: string, args: string[], entrada?: NodeJS.ReadableStream | null) {
  return new Promise<string>((ok, falha) => {
    const p = spawn(cmd, args, { stdio: [entrada ? "pipe" : "ignore", "pipe", "pipe"] });
    let saida = "", erro = "";
    p.stdout!.on("data", (d) => (saida += d));
    p.stderr!.on("data", (d) => (erro = (erro + d).slice(-4000)));
    p.on("error", falha);
    p.on("close", (c) => (c === 0 ? ok(saida) : falha(new Error(`${cmd} saiu com ${c}: ${erro.slice(-1200)}`))));
  });
}

export async function duracaoDe(arquivo: string) {
  const s = await rodar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arquivo]);
  return parseFloat(s.trim());
}

// Monta a pasta de trabalho: página, plano e link para o motor.
export async function prepararPagina(dir: string, plano: Plano, palavras: Palavra[]) {
  await mkdir(dir, { recursive: true });
  // O narrado tem motor próprio (explicação animada); o clone segue com a página de opinião.
  await copyFile(path.join(PASTA_RENDER, plano.modo === "narrado" ? "pagina-narrado.html" : "pagina.html"), path.join(dir, "index.html"));
  const eng = path.join(dir, "engine");
  if (!existsSync(eng)) await symlink(path.join(PASTA_RENDER, "engine"), eng, "dir");
  await writeFile(path.join(dir, "plano.js"), `window.PLANO=${JSON.stringify(plano)};\nwindow.WORDS=${JSON.stringify(palavras)};\n`);
}

async function abrir(browser: Browser, dir: string) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
  await page.goto("file://" + path.join(dir, "index.html"));
  await page.waitForFunction(() => (window as any).READY === true || (window as any).FAIL, null, { timeout: 30000 });
  const falha = await page.evaluate(() => (window as any).FAIL || null);
  if (falha || erros.length) throw new Error("Página do vídeo com erro: " + [falha, ...erros].filter(Boolean).join(" | ").slice(0, 1500));
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))));
  return page;
}

// V.antes(t) (narrado) troca o quadro dos vídeos de B-roll e espera a imagem decodificar antes da captura.
const seek = (page: Page, t: number) => page.evaluate(async (t) => { const V = (window as any).V; if (V.antes) await V.antes(t); V.seek(t); }, t);

// Folha de quadros para conferência (qa.jpg) e a capa (capa.jpg).
export async function stills(dir: string, tempos: number[], saida: string) {
  const browser = await chromium.launch();
  try {
    const page = await abrir(browser, dir);
    const pasta = path.join(dir, "qa"); await rm(pasta, { recursive: true, force: true }); await mkdir(pasta, { recursive: true });
    for (const [k, t] of tempos.entries()) { await seek(page, t); await page.screenshot({ path: path.join(pasta, `s${String(k).padStart(3, "0")}.jpg`), type: "jpeg", quality: 80 }); }
    const cols = Math.min(6, tempos.length);
    await rodar("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", path.join(pasta, "s%03d.jpg"), "-vf", `scale=360:-2,tile=${cols}x${Math.ceil(tempos.length / cols)}:padding=4`, "-frames:v", "1", saida]);
    return await page.evaluate(() => (window as any).AVISOS as string[]);
  } finally { await browser.close(); }
}

export type Clone = { arquivo: string; alpha: boolean };

// Render completo: quadros da página (fundo + motion + legenda) -> ffmpeg com o clone por cima, voz e efeitos.
export async function renderizar(o: { dir: string; plano: Plano; voz: string; clone?: Clone | null; trilha?: string | null; saida: string; capa: string; aoProgresso?: (p: number) => void; parar?: () => boolean }) {
  const { dir, plano } = o;
  const browser = await chromium.launch();
  try {
    const page = await abrir(browser, dir);
    const rel = await page.evaluate(() => (window as any).V.report());
    const sfx = path.join(dir, "sfx.wav");
    await gravarSfx(sfx, rel.sfx, plano.duracao);

    const nf = Math.round(plano.duracao * FPS);
    const args = ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-"];
    let filtro: string;
    if (o.clone) {
      // clone com transparência (WebM VP9 com alfa) ou fundo verde (chroma key)
      if (o.clone.alpha) args.push("-c:v", "libvpx-vp9");
      args.push("-i", o.clone.arquivo);
      const recorte = o.clone.alpha ? "format=yuva420p" : "chromakey=0x00FF00:0.18:0.08,despill=type=green,format=yuva420p";
      // a pessoa ocupa o canto inferior direito (600 px de largura), como nos vídeos de comentário
      filtro = `[1:v]${recorte},scale=600:-2[c];[0:v][c]overlay=x=W-w:y=H-h:eof_action=pass:format=auto,format=yuv420p[v]`;
    } else filtro = "[0:v]format=yuv420p[v]";
    const ia = o.clone ? 2 : 1;
    args.push("-i", o.voz, "-i", sfx);
    if (o.trilha) {
      // trilha baixa em loop, abaixa sozinha quando a voz entra (sidechain) e some no fim
      args.push("-stream_loop", "-1", "-i", o.trilha);
      const fim = Math.max(0, plano.duracao - 1.6).toFixed(2);
      filtro += `;[${ia}:a]aresample=48000,aformat=channel_layouts=stereo,apad,asplit=2[voz][chave]` +
        `;[${ia + 2}:a]aresample=48000,aformat=channel_layouts=stereo,volume=-17dB,afade=t=in:d=0.6,afade=t=out:st=${fim}:d=1.6[tr0]` +
        `;[tr0][chave]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350[tr]` +
        `;[voz][${ia + 1}:a][tr]amix=inputs=3:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`;
    } else filtro += `;[${ia}:a]aresample=48000,aformat=channel_layouts=stereo,apad[voz];[voz][${ia + 1}:a]amix=inputs=2:normalize=0:duration=longest,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`;
    args.push("-filter_complex", filtro, "-map", "[v]", "-map", "[a]", "-t", plano.duracao.toFixed(3),
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS),
      "-c:a", "aac", "-b:a", "192k",
      // Sigilo: o arquivo entregue não leva metadados das fontes nem a marca do codificador.
      "-map_metadata", "-1", "-map_chapters", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-flags:a", "+bitexact",
      "-movflags", "+faststart", o.saida);

    const ff = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
    let erroFf = "";
    ff.stderr.on("data", (d) => (erroFf = (erroFf + d).slice(-3000)));
    const fim = new Promise<void>((ok, falha) => ff.on("close", (c) => (c === 0 ? ok() : falha(new Error("ffmpeg: " + erroFf.slice(-1200))))));
    const escrever = (b: Buffer) => new Promise<void>((ok, falha) => { if (ff.stdin.write(b)) ok(); else ff.stdin.once("drain", ok); ff.stdin.once("error", falha); });
    for (let f = 0; f < nf; f++) {
      await seek(page, f / FPS);
      await escrever(await page.screenshot({ type: "jpeg", quality: 90 }));
      if (f % 30 === 0) {
        o.aoProgresso?.(f / nf);
        // produção interrompida: encerra o ffmpeg e para de gerar quadros
        if (o.parar?.()) { ff.kill("SIGKILL"); fim.catch(() => {}); const e = new Error("Produção interrompida"); e.name = "Interrompida"; throw e; }
      }
    }
    ff.stdin.end();
    await fim;
    // capa: quadro do vídeo final (com o clone) logo depois do gancho entrar
    await rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(plano.fimFala, 1.5)), "-i", o.saida, "-frames:v", "1", "-q:v", "3", "-map_metadata", "-1", "-fflags", "+bitexact", o.capa]);
  } finally { await browser.close(); }
}
