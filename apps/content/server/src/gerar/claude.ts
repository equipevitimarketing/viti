import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { z } from "zod/v4";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const REGRAS = readFileSync(path.join(aqui, "../prompts/regras.md"), "utf8");
const REDES = readFileSync(path.join(aqui, "../prompts/redes.md"), "utf8");

export const MODELO = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
export const modoDemo = () => !process.env.ANTHROPIC_API_KEY;

let cliente: Anthropic | null = null;
const claude = () => (cliente ??= new Anthropic());

// Prompt de sistema fixo (regras gerais + regras por rede), igual para todo cliente, para aproveitar o cache.
// A voz de cada cliente entra no pedido.
const SISTEMA = [
  { type: "text" as const, text: `${REGRAS}\n\n${REDES}`, cache_control: { type: "ephemeral" as const } },
];

type Conteudo = string | Anthropic.Beta.BetaContentBlockParam[];

export async function gerarEstruturado<T extends z.ZodType>(esquema: T, pedido: Conteudo, modelo = MODELO): Promise<z.infer<T>> {
  const resposta = await claude().beta.messages.parse({
    model: modelo,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(esquema) },
    system: SISTEMA,
    messages: [{ role: "user", content: pedido }],
  });
  if (resposta.stop_reason === "refusal") {
    throw new Error(`O Claude recusou a geração: ${resposta.stop_details?.explanation ?? "sem detalhe"}`);
  }
  if (resposta.stop_reason === "max_tokens") throw new Error("A resposta passou do limite de tamanho; tente de novo.");
  if (!resposta.parsed_output) throw new Error("A resposta não veio no formato esperado.");
  return resposta.parsed_output as z.infer<T>;
}
