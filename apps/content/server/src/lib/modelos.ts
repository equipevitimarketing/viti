import { db } from "./db.js";
import { MODELO } from "../gerar/claude.js";

// Modelos que o cliente pode escolher em Configurações. Preço por milhão de tokens (entrada/saída, US$).
export const MODELOS = [
  { id: "claude-opus-5-5", nome: "Claude Opus 5.5", nota: "Padrão. Ótima qualidade com custo menor.", preco: "US$ 4 / 20" },
  { id: "claude-fable-5-2", nome: "Claude Fable 5.2", nota: "O mais capaz. Mais lento e custa o dobro. Bom para vídeo e marca.", preco: "US$ 8 / 40" },
  { id: "claude-sonnet-5-5", nome: "Claude Sonnet 5.5", nota: "Mais rápido e econômico. Bom para legendas e volume.", preco: "US$ 2 / 10" },
] as const;
export const IDS_MODELOS = MODELOS.map((m) => m.id) as [string, ...string[]];

export type Etapa = "texto" | "marca" | "video";

export async function modeloPara(empresaId: string, etapa: Etapa) {
  const c = await db.configIA.findUnique({ where: { empresaId } });
  const escolhido = etapa === "texto" ? c?.modeloTexto : etapa === "marca" ? c?.modeloMarca : c?.modeloVideo;
  return escolhido && IDS_MODELOS.includes(escolhido) ? escolhido : MODELO;
}
