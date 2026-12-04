import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Estrategia } from "./esquemas.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const VOZ_VITI = readFileSync(path.join(aqui, "../prompts/voz-vitimarketing.md"), "utf8");

type Respostas = { tema: string; publico: string; cta: string; material: string };
export type Cliente = {
  nome: string; slug: string; site: string | null;
  linhaEditorial: { tom?: string; publico?: string; pilares?: string[]; ctaPadrao?: string; evitar?: string; hashtags?: string[] } | null;
};

// Bloco do cliente: quem é, como fala e o que evitar.
function blocoCliente(c: Cliente) {
  const l = c.linhaEditorial ?? {};
  const linhas = [
    `Cliente: ${c.nome}${c.site ? ` (${c.site})` : ""}`,
    l.tom && `Tom de voz: ${l.tom}`,
    l.publico && `Público de sempre: ${l.publico}`,
    l.pilares?.length && `Pilares editoriais: ${l.pilares.join("; ")}`,
    l.ctaPadrao && `CTA padrão: ${l.ctaPadrao}`,
    l.evitar && `Evitar: ${l.evitar}`,
    l.hashtags?.length && `Hashtags da marca: ${l.hashtags.map((h) => `#${h}`).join(" ")}`,
  ].filter(Boolean);
  const voz = c.slug === "vitimarketing"
    ? `\n\nVoz da Vitimarketing:\n${VOZ_VITI}`
    : "\n\nEste cliente ainda não tem banco de fotos: nos slides, use sempre foto \"nenhuma\".";
  return linhas.join("\n") + voz;
}

const urlArtigo = (c: Cliente, slug: string) => `${(c.site ?? "https://exemplo.com.br").replace(/\/$/, "")}/${slug}`;

export const pedidoEstrategia = (c: Cliente, r: Respostas) => `${blocoCliente(c)}

Monte a estratégia de conteúdo desta produção.

1. Sobre o que vamos falar: ${r.tema}
2. Para quem: ${r.publico}
3. O que a pessoa deve fazer no fim: ${r.cta}
4. Prova e material disponível:
${r.material || "(nenhum material extra)"}`;

const ajuste = (anterior: unknown, pedido?: string | null) =>
  pedido
    ? `\n\nVersão anterior:\n${JSON.stringify(anterior, null, 2)}\n\nPedido de ajuste. Refaça mantendo o que não foi criticado:\n${pedido}`
    : "";

export const pedidoPeca = (tipo: string, rede: string | null, c: Cliente, r: Respostas, e: Estrategia, anterior?: unknown, pedidoAjuste?: string | null) => {
  const alvo =
    tipo === "artigo" ? "Escreva o ARTIGO do blog do cliente."
    : tipo === "carrossel" ? "Escreva o texto do CARROSSEL de 7 slides."
    : `Escreva a LEGENDA para ${rede?.toUpperCase()}.`;
  return `${blocoCliente(c)}

Respostas do cliente:
- Tema: ${r.tema}
- Público: ${r.publico}
- CTA: ${r.cta}
- Material: ${r.material || "(nenhum)"}

Estratégia aprovada (siga à risca):
${JSON.stringify(e, null, 2)}

URL do artigo: ${urlArtigo(c, e.slug)}

${alvo}${ajuste(anterior, pedidoAjuste)}`;
};
