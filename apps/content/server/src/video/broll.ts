// B-roll do vídeo narrado: para cada cena "broll" com busca, baixa um vídeo curto do banco (Pixabay/Pexels)
// e extrai os quadros em JPG (a página troca o quadro antes de cada captura). Sem vídeo, usa uma foto do banco.
// Cenas com imagem enviada pelo cliente (imagem >= 0) não buscam nada.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buscarBanco, buscarVideoBanco } from "../lib/bancoImagens.js";
import { rodar, type Palavra, type Plano } from "./motor.js";

type Cena = { tipo: string; inicio?: string; busca?: string; imagem?: number };
const FPS = 30;
const LIMITE = 60 * 1024 * 1024;
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%]/g, "");

// Tempo (s) em que o trecho começa na fala; -1 se não achar.
export function tempoDoTrecho(palavras: Palavra[], trecho = "", de = 0): number {
  const p = trecho.split(/\s+/).map(norm).filter(Boolean);
  if (!p.length) return -1;
  for (let i = 0; i + p.length <= palavras.length; i++) {
    if (palavras[i].s < de - 0.01) continue;
    if (p.every((x, k) => norm(palavras[i + k].w) === x)) return palavras[i].s;
  }
  return -1;
}

async function baixarArquivo(url: string, destino: string, f: typeof fetch = fetch) {
  const r = await f(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`download respondeu ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > LIMITE) throw new Error("arquivo grande demais");
  await writeFile(destino, b);
}

export async function brollDoNarrado(dir: string, cenas: Cena[], palavras: Palavra[], avisos: string[], f: typeof fetch = fetch): Promise<NonNullable<Plano["broll"]>> {
  const saida: NonNullable<Plano["broll"]> = {};
  const fimFala = palavras[palavras.length - 1]?.e ?? 0;
  // duração de cada cena: do início dela ao início da próxima
  const inicios = cenas.map((c) => tempoDoTrecho(palavras, c.inicio ?? ""));
  const usadas = new Map<string, number>();
  for (const [i, c] of cenas.entries()) {
    if (c.tipo !== "broll" || (c.imagem ?? -1) >= 0) continue;
    const busca = (c.busca ?? "").trim();
    if (!busca) { avisos.push("cena de imagem de apoio sem busca: virou texto"); continue; }
    const pular = usadas.get(busca) ?? 0;
    usadas.set(busca, pular + 1);
    const prox = inicios.slice(i + 1).find((t) => t > inicios[i]) ?? fimFala;
    const dur = Math.min(8, Math.max(2.5, prox - Math.max(0, inicios[i]) + 0.6));
    try {
      const v = await buscarVideoBanco(busca, pular, f);
      if (v) {
        const bruto = path.join(dir, `broll${i}.mp4`);
        await baixarArquivo(v.url, bruto, f);
        const pasta = path.join(dir, `broll${i}`);
        await mkdir(pasta, { recursive: true });
        // vertical 1080x1920 cobrindo a tela, 30 quadros por segundo, só o trecho que a cena usa
        await rodar("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(1, Math.max(0, v.duracao - dur - 0.2))), "-t", dur.toFixed(2), "-i", bruto,
          "-vf", `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=${FPS},eq=saturation=0.9:contrast=1.04`, "-q:v", "4", path.join(pasta, "q%04d.jpg")]);
        const n = Math.round(dur * FPS);
        saida[String(i)] = { tipo: "video", base: `broll${i}/q`, n, fps: FPS, credito: "" };
        continue;
      }
      const foto = await buscarBanco(busca, pular, f);
      if (foto) {
        const arq = `broll${i}.jpg`;
        await baixarArquivo(foto.url, path.join(dir, arq), f);
        saida[String(i)] = { tipo: "foto", src: arq, credito: foto.credito };
        continue;
      }
      avisos.push(`sem imagem de apoio para "${busca}" (banco de imagens sem chave ou sem resultado): a cena virou texto`);
    } catch (e) {
      avisos.push(`imagem de apoio "${busca}" falhou (${(e as Error).message}): a cena virou texto`);
    }
  }
  return saida;
}
