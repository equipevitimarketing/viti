// Finge a API de vídeo para os testes de interromper: voz pronta na hora e apresentador que nunca termina.
import { readFileSync } from "node:fs";
const real = globalThis.fetch;
const palavras = "o anúncio funciona para advocacia quando é tratado como projeto e medido até o contrato".split(" ");
globalThis.fetch = async (url, op = {}) => {
  const u = new URL(String(url));
  const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
  if (u.hostname === "fake.local") return new Response(readFileSync(process.env.VOZ_TESTE ?? "/tmp/t/voz.mp3"));
  if (u.hostname !== "api.heygen.com") return real(url, op);
  if (u.pathname === "/v3/models/audio/tts") return j({ data: { audio_url: "https://fake.local/voz.mp3", duration: 8, original_words: palavras.map((w, i) => ({ text: w, start_time: i * 0.45, end_time: i * 0.45 + 0.4 })) } });
  if (u.pathname === "/v3/videos" && op.method === "POST") return j({ data: { video_id: "vid1", output_format: "mp4" } });
  if (u.pathname.startsWith("/v3/videos/")) return j({ data: { status: "processing" } });
  return j({ error: { message: "não simulado" } }, 404);
};
