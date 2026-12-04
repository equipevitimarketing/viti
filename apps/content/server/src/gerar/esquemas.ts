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
  texto: z.string().describe("Até 45 palavras; vazio se o layout não pedir"),
  itens: z.array(z.string()).describe("Para lista/comparacao; vazio nos outros"),
  numero: z.string().describe("Para layout numero (ex. 'R$ 79 bi'); vazio nos outros"),
  destaque: z.string().describe("Frase de impacto curta (até 14 palavras) mostrada em bloco com barra de cor; vazio se não houver"),
  foto: z.string().describe("Id de uma foto da lista de fotos disponíveis, ou 'nenhuma'"),
  alinhamento: z.enum(["topo", "centro", "base"]).describe("Onde o bloco de texto fica na altura do slide"),
  tamanhoTitulo: z.enum(["padrao", "grande"]),
  fundo: z.enum(["escuro", "vinho", "claro"]).describe("Cor de fundo do slide"),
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

// Guia aprendido dos materiais de marca do cliente.
export const GuiaMarca = z.object({
  resumo: z.string().describe("Quem é a marca e o que vende, em 2 a 3 frases"),
  tomDeVoz: z.string().describe("Como a marca fala: pessoa do verbo, formalidade, ritmo, humor"),
  publico: z.string(),
  estruturaDosTextos: z.string().describe("Como os textos da marca abrem, desenvolvem e fecham"),
  vocabularioUsar: z.array(z.string()).describe("Termos e expressões típicos da marca"),
  vocabularioEvitar: z.array(z.string()),
  frasesExemplo: z.array(z.string()).describe("3 a 6 frases tiradas do material que mostram a voz; só frases reais do material"),
  estiloVisual: z.string().describe("Composição, fotos, ícones, densidade de texto, clima visual"),
  cores: z.array(z.object({ nome: z.string(), hex: z.string().describe("#RRGGBB") })),
  corDestaque: z.string().describe("Cor principal de destaque em #RRGGBB; use a da marca se aparecer nos materiais"),
  fundoPreferido: z.enum(["escuro", "claro"]),
  tipografia: z.string().describe("Fontes ou estilo de letra percebidos"),
  regras: z.array(z.string()).describe("Faça e não faça, curtas e acionáveis"),
  lacunas: z.string().describe("O que faltou no material para conhecer melhor a marca; vazio se nada"),
});
export type GuiaMarca = z.infer<typeof GuiaMarca>;
