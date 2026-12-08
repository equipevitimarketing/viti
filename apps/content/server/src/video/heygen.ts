// HeyGen (API v3): voz do clone com tempo por palavra, vídeo do avatar sincronizado com essa voz e listas de avatares/vozes.
// Cada cliente pode ter a própria chave (guardada cifrada em ConfigIA.heygenChave). Sem ela, vale a chave da Viti no .env (HEYGEN_API_KEY).
// Todas as funções recebem a chave já decifrada; null usa a do servidor.
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { decifrar } from "../lib/redes.js";

const BASE = "https://api.heygen.com";
export type Chave = string | null | undefined;
const chaveServidor = () => process.env.HEYGEN_API_KEY || null;
// Chave do cliente (decifrada) ou null para usar a do servidor.
export const chaveDoCliente = (cfg: { heygenChave?: string | null } | null | undefined): string | null => {
  if (!cfg?.heygenChave) return null;
  try { return decifrar(cfg.heygenChave); } catch { return null; }
};
export const heygenPronto = (chave?: Chave) => !!(chave || chaveServidor());

async function chamar<T = any>(caminho: string, opcoes: { metodo?: string; corpo?: unknown } = {}, chave?: Chave): Promise<T> {
  const k = chave || chaveServidor();
  if (!k) throw new Error("A chave do HeyGen ainda não foi conectada.");
  for (let tentativa = 0; ; tentativa++) {
    const r = await fetch(BASE + caminho, {
      method: opcoes.metodo ?? (opcoes.corpo ? "POST" : "GET"),
      headers: { "x-api-key": k, accept: "application/json", ...(opcoes.corpo ? { "content-type": "application/json" } : {}) },
      body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
    });
    if (r.status === 429 && tentativa < 4) { await pausa(Number(r.headers.get("retry-after") ?? 5) * 1000); continue; }
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || j.error) {
      const e = j.error ?? {};
      const msg = typeof e === "string" ? e : e.message ?? r.statusText;
      const erro = new Error(`HeyGen ${r.status}${e.code ? ` (${e.code})` : ""}: ${msg}`) as Error & { codigo?: string; status?: number };
      erro.codigo = e.code; erro.status = r.status;
      throw erro;
    }
    return j as T;
  }
}
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function baixar(url: string, destino: string) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`Download falhou (${r.status})`);
  await pipeline(Readable.fromWeb(r.body as any), createWriteStream(destino));
}

// --- Listas para a tela de configuração ---
export type Avatar = { id: string; nome: string; tipo: string; foto: string | null; vozPadrao: string | null; status: string | null };
export async function listarAvatares(chave?: Chave): Promise<Avatar[]> {
  const todos: Avatar[] = [];
  let token = "";
  for (let i = 0; i < 6; i++) {
    const j = await chamar(`/v3/avatars/looks?ownership=private&limit=50${token ? `&token=${encodeURIComponent(token)}` : ""}`, {}, chave);
    for (const a of j.data ?? []) todos.push({ id: a.id, nome: a.name, tipo: a.avatar_type, foto: a.preview_image_url ?? null, vozPadrao: a.default_voice_id ?? null, status: a.status ?? null });
    if (!j.has_more || !j.next_token) break;
    token = j.next_token;
  }
  return todos;
}

export type Voz = { id: string; nome: string; idioma: string | null; status: string | null };
export async function listarVozes(chave?: Chave): Promise<Voz[]> {
  const todos: Voz[] = [];
  let token = "";
  for (let i = 0; i < 5; i++) {
    const j = await chamar(`/v3/models/audio/voices?type=private&limit=100${token ? `&token=${encodeURIComponent(token)}` : ""}`, {}, chave);
    for (const v of j.data ?? []) todos.push({ id: v.voice_id, nome: v.name, idioma: v.language ?? null, status: v.status ?? null });
    if (!j.has_more || !j.next_token) break;
    token = j.next_token;
  }
  return todos;
}

export async function conta(chave?: Chave) {
  const j = await chamar("/v3/users/me", {}, chave);
  return j.data ?? j;
}

// --- Voz: texto -> áudio com tempo de cada palavra ---
export type Fala = { audioUrl: string; duracao: number; palavras: { w: string; s: number; e: number }[] };
export async function gerarFala(texto: string, vozId: string, chave?: Chave): Promise<Fala> {
  const j = await chamar("/v3/models/audio/tts", { corpo: { voice_id: vozId, text: texto, language: "pt", with_timestamps: true, output_format: { encoding: "mp3" } } }, chave);
  const d = j.data ?? {};
  const palavras = (d.original_words ?? [])
    .map((x: any) => ({ w: String(x.text ?? "").trim(), s: +Number(x.start_time).toFixed(3), e: +Number(x.end_time).toFixed(3) }))
    .filter((x: any) => x.w && /[\p{L}\p{N}]/u.test(x.w));
  if (!d.audio_url) throw new Error("O HeyGen não devolveu o áudio da fala.");
  return { audioUrl: d.audio_url, duracao: Number(d.duration ?? 0), palavras };
}

// --- Clone: vídeo do avatar falando o áudio gerado (lábios sincronizados) ---
export type PedidoClone = { avatarId: string; audioUrl?: string; texto?: string; vozId?: string; titulo: string; transparente: boolean };
export async function criarVideoClone(p: PedidoClone, chave?: Chave) {
  const corpo: Record<string, unknown> = {
    type: "avatar", avatar_id: p.avatarId, title: p.titulo.slice(0, 120), resolution: "1080p", aspect_ratio: "9:16",
  };
  if (p.audioUrl) corpo.audio_url = p.audioUrl;
  else { corpo.script = p.texto; if (p.vozId) corpo.voice_id = p.vozId; corpo.caption = { file_format: "srt" }; }
  if (p.transparente) corpo.output_format = "webm";
  else corpo.background = { type: "color", value: "#00FF00" }; // tela verde, recortada no ffmpeg
  const j = await chamar("/v3/videos", { corpo }, chave);
  return { id: j.data.video_id as string, formato: (j.data.output_format ?? "mp4") as string };
}

export async function statusVideo(id: string, chave?: Chave) {
  const j = await chamar(`/v3/videos/${id}`, {}, chave);
  return j.data as { status: string; video_url: string | null; subtitle_url: string | null; duration: number | null; failure_message: string | null; failure_code: string | null };
}

// Espera o HeyGen terminar (até 40 min) avisando o andamento.
export async function esperarVideo(id: string, aoEsperar?: (min: number) => Promise<void> | void, chave?: Chave) {
  const t0 = Date.now();
  for (;;) {
    const s = await statusVideo(id, chave);
    if (s.status === "completed" && s.video_url) return s;
    if (s.status === "failed") throw new Error(`O HeyGen não conseguiu gerar o clone: ${s.failure_message ?? s.failure_code ?? "sem detalhe"}`);
    const min = (Date.now() - t0) / 60000;
    if (min > 40) throw new Error("O HeyGen passou de 40 minutos sem terminar o vídeo do clone.");
    await aoEsperar?.(min);
    await pausa(15000);
  }
}

// Legenda SRT -> palavras com tempo (quando a voz não deu tempo por palavra): divide cada bloco pelo tamanho das palavras.
export function palavrasDoSrt(srt: string) {
  const tempo = (x: string) => { const [h, m, s] = x.replace(",", ".").split(":"); return +h * 3600 + +m * 60 + parseFloat(s); };
  const out: { w: string; s: number; e: number }[] = [];
  for (const bloco of srt.replace(/\r/g, "").split(/\n\n+/)) {
    const l = bloco.split("\n");
    const i = l.findIndex((x) => x.includes("-->"));
    if (i < 0) continue;
    const [a, b] = l[i].split("-->").map((x) => tempo(x.trim()));
    const ws = l.slice(i + 1).join(" ").split(/\s+/).filter(Boolean);
    const total = ws.reduce((n, w) => n + w.length + 1, 0);
    let t = a;
    for (const w of ws) { const d = ((b - a) * (w.length + 1)) / total; out.push({ w, s: +t.toFixed(3), e: +(t + d * 0.92).toFixed(3) }); t += d; }
  }
  return out;
}
