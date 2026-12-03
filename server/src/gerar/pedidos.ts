import type { Estrategia } from "./esquemas.js";

type Respostas = { tema: string; publico: string; cta: string; material: string };

export const pedidoEstrategia = (r: Respostas) => `Monte a estratégia de conteúdo desta produção.

1. Sobre o que vamos falar: ${r.tema}
2. Para quem: ${r.publico}
3. O que a pessoa deve fazer no fim: ${r.cta}
4. Prova e material disponível:
${r.material || "(nenhum material extra)"}`;

const base = (r: Respostas, e: Estrategia) => `Respostas do Gleisson:
- Tema: ${r.tema}
- Público: ${r.publico}
- CTA: ${r.cta}
- Material: ${r.material || "(nenhum)"}

Estratégia aprovada (siga à risca):
${JSON.stringify(e, null, 2)}

URL do artigo: https://www.vitimarketing.com.br/${e.slug}`;

const ajuste = (anterior: unknown, pedido?: string | null) =>
  pedido
    ? `\n\nVersão anterior:\n${JSON.stringify(anterior, null, 2)}\n\nO Gleisson pediu este ajuste. Refaça mantendo o que não foi criticado:\n${pedido}`
    : "";

export const pedidoPeca = (
  tipo: string,
  rede: string | null,
  r: Respostas,
  e: Estrategia,
  anterior?: unknown,
  pedidoAjuste?: string | null,
) => {
  const alvo =
    tipo === "artigo" ? "Escreva o ARTIGO do blog."
    : tipo === "carrossel" ? "Escreva o texto do CARROSSEL de 7 slides."
    : `Escreva a LEGENDA para ${rede?.toUpperCase()}.`;
  return `${base(r, e)}\n\n${alvo}${ajuste(anterior, pedidoAjuste)}`;
};
