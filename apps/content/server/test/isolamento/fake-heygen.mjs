// Finge a API de vídeo: cada chave enxerga só os próprios clones/vozes. Registra a chave de cada chamada.
import { appendFileSync } from "node:fs";
const CONTAS = {
  "chave-servidor-viti-0001": { email: "viti@interno", av: ["av_viti"], vz: ["vz_viti"] },
  "chave-cliente-a-0000001": { email: "a@cliente-a", av: ["av_a"], vz: ["vz_a"] },
  "chave-cliente-b-0000001": { email: "b@cliente-b", av: ["av_b"], vz: ["vz_b"] },
};
import { mkdirSync } from "node:fs";
mkdirSync("./test/isolamento/.saida", { recursive: true });
const real = globalThis.fetch;
globalThis.fetch = async (url, op = {}) => {
  const u = new URL(String(url));
  if (u.hostname !== "api.heygen.com") return real(url, op);
  const k = op.headers?.["x-api-key"];
  appendFileSync("./test/isolamento/.saida/chamadas.log", `${k}\t${u.pathname}\n`);
  const c = CONTAS[k];
  const j = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });
  if (!c) return j({ error: { code: "unauthorized", message: "invalid key" } }, 401);
  if (u.pathname === "/v3/users/me") return j({ data: { email: c.email } });
  if (u.pathname === "/v3/avatars/looks") return j({ data: c.av.map((id) => ({ id, name: `Clone ${id}`, avatar_type: "digital_twin", preview_image_url: null, default_voice_id: null, status: "completed" })) });
  if (u.pathname === "/v3/models/audio/voices") return j({ data: c.vz.map((id) => ({ voice_id: id, name: `Voz ${id}`, language: "pt", status: "ACTIVE" })) });
  return j({ error: { message: "não simulado" } }, 404);
};
