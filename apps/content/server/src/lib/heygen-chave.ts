// Chave da API do HeyGen de cada cliente, cifrada no banco (nunca volta para o navegador).
import { db } from "./db.js";
import { decifrar } from "./redes.js";

export async function chaveHeygenDe(empresaId: string) {
  const c = await db.configIA.findUnique({ where: { empresaId }, select: { heygenChave: true } });
  if (!c?.heygenChave) return null;
  try { return decifrar(c.heygenChave); } catch { return null; }
}
