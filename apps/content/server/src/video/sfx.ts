// Efeitos sonoros sintetizados (pop, tick, swish, whoosh, rise), porte do sfx.py do motor da Viti.
// Gera um WAV estéreo 48 kHz com os efeitos nos instantes do relatório do motor.
import { writeFile } from "node:fs/promises";

const SR = 48000;
let semente = 7;
const aleatorio = () => { // gaussiano reprodutível (Box-Muller sobre LCG)
  const u = () => { semente = (semente * 1664525 + 1013904223) % 4294967296; return (semente + 1) / 4294967297; };
  return Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
};
const env = (n: number, a: number, r?: number) => Float64Array.from({ length: n }, (_, i) => {
  const t = i / SR; return Math.min(1, t / a) * (r ? Math.exp(-t / r) : 1);
});
const lp = (x: Float64Array, corte: (i: number) => number) => {
  const y = new Float64Array(x.length); let ant = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.exp((-2 * Math.PI * corte(i)) / SR); ant = (1 - a) * x[i] + a * ant; y[i] = ant; }
  return y;
};
const ruido = (n: number) => Float64Array.from({ length: n }, aleatorio);

function pop() {
  const n = Math.round(0.09 * SR), e = env(n, 0.002, 0.025), s = new Float64Array(n); let fase = 0;
  for (let i = 0; i < n; i++) { fase += (2 * Math.PI * (520 + 520 * (i / (n - 1)))) / SR; s[i] = Math.sin(fase) * e[i] * 0.55; }
  return s;
}
function tick() {
  const n = Math.round(0.03 * SR), e = env(n, 0.0005, 0.004), r = ruido(n).map((v, i) => v * e[i]);
  const b = lp(r, () => 2500);
  return r.map((v, i) => (v - b[i]) * 0.5);
}
function swish() {
  const n = Math.round(0.24 * SR), r = ruido(n), corte = (i: number) => 800 + 6000 * (i / (n - 1)) ** 1.5;
  const a = lp(r, corte), b = lp(r, (i) => corte(i) * 0.35);
  return a.map((v, i) => (v - b[i]) * Math.sin((Math.PI * i) / (n - 1)) ** 2 * 0.9);
}
function whoosh() {
  const n = Math.round(0.5 * SR), r = ruido(n), corte = (i: number) => 300 + 3200 * Math.sin((Math.PI * i) / (n - 1)) ** 2;
  return lp(lp(r, corte), corte).map((v, i) => v * Math.sin((Math.PI * i) / (n - 1)) ** 1.5 * 2.2);
}
function rise() {
  const n = Math.round(0.38 * SR), s = new Float64Array(n); let fase = 0;
  for (let i = 0; i < n; i++) { const p = i / (n - 1); fase += (2 * Math.PI * (280 + 700 * p * p)) / SR; s[i] = Math.sin(fase) * Math.sin(Math.PI * p) ** 2 * 0.28; }
  return s;
}

const LIB: Record<string, () => Float64Array> = { pop, tick, swish, whoosh, rise };
const ANTES: Record<string, number> = { whoosh: 0.18, swish: 0.08 }; // o pico cai na palavra

export async function gravarSfx(caminho: string, efeitos: { t: number; type: string; gain?: number }[], duracao: number, db = -20) {
  semente = 7;
  const sons = Object.fromEntries(Object.entries(LIB).map(([k, f]) => [k, f()]));
  const pista = new Float64Array(Math.ceil(duracao * SR));
  let ultimo = -1;
  for (const c of [...efeitos].sort((a, b) => a.t - b.t)) {
    const s = sons[c.type];
    if (!s || c.t - ultimo < 0.07) continue;
    ultimo = c.t;
    const ganho = 10 ** (((c.gain ?? 0) + db) / 20);
    const i0 = Math.max(0, Math.round((c.t - (ANTES[c.type] ?? 0)) * SR));
    for (let k = 0; k < s.length && i0 + k < pista.length; k++) pista[i0 + k] += s[k] * ganho;
  }
  // WAV PCM 16 bits estéreo
  const n = pista.length, buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, pista[i])) * 32767);
    buf.writeInt16LE(v, 44 + i * 4); buf.writeInt16LE(v, 46 + i * 4);
  }
  await writeFile(caminho, buf);
}
