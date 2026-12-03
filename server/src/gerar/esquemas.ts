import { z } from "zod/v4";

export const Estrategia = z.object({
  titulo: z.string().describe("Título principal da produção, sem ponto final"),
  angulo: z.string().describe("O ângulo/tese em uma frase"),
  slug: z.string().describe("slug do artigo, minúsculas e hífens"),
  palavraChave: z.string(),
  mensagens: z.array(z.string()).describe("3 a 5 mensagens-chave que todas as peças repetem"),
  dados: z.array(z.object({ fato: z.string(), fonte: z.string() })).describe("Só dados presentes no material; vazio se não houver"),
  cta: z.string(),
});
export type Estrategia = z.infer<typeof Estrategia>;

export const Artigo = z.object({
  titulo: z.string(),
  metaDescricao: z.string().describe("até 155 caracteres"),
  slug: z.string(),
  resumo: z.string().describe("Resposta direta em 2 a 3 frases (AEO)"),
  html: z.string().describe("Corpo do artigo em HTML semântico: h2, h3, p, ul, ol, table, sem <html>/<body>"),
  faq: z.array(z.object({ pergunta: z.string(), resposta: z.string() })),
});
export type Artigo = z.infer<typeof Artigo>;

export const Slide = z.object({
  layout: z.enum(["capa", "afirmacao", "lista", "numero", "comparacao", "cta"]),
  eyebrow: z.string().describe("Rótulo curto acima do título, ex. '01 · O problema'"),
  titulo: z.string().describe("Até 9 palavras"),
  texto: z.string().describe("Até 30 palavras; vazio se o layout não pedir"),
  itens: z.array(z.string()).describe("Para lista/comparacao; vazio nos outros"),
  numero: z.string().describe("Para layout numero (ex. 'R$ 79 bi'); vazio nos outros"),
  foto: z.enum(["nenhuma", "equipe-completa", "img-0509", "marketing-para-advogados", "msh00367", "msh00379"]),
});
export const Carrossel = z.object({
  slides: z.array(Slide).describe("Exatamente 7 slides: capa, 5 de conteúdo, cta"),
});
export type Carrossel = z.infer<typeof Carrossel>;

export const Legenda = z.object({
  titulo: z.string().describe("Só para YouTube; vazio nas outras redes"),
  texto: z.string(),
  hashtags: z.array(z.string()).describe("sem o #"),
});
export type Legenda = z.infer<typeof Legenda>;
