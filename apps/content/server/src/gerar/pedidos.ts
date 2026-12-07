import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Estrategia, GuiaMarca } from "./esquemas.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const VOZ_VITI = readFileSync(path.join(aqui, "../prompts/voz-vitimarketing.md"), "utf8");

type Respostas = { tema: string; publico: string; cta: string; material: string };
export type FotoMarca = { id: string; nome: string };
export type Ajuste = { versao: number; pedido: string; modo: "ajuste" | "refazer"; em: string };
export type Cliente = {
  nome: string; slug: string; site: string | null;
  guia?: GuiaMarca | null; fotos?: FotoMarca[];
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
  const partes = [linhas.join("\n")];
  if (c.slug === "vitimarketing") partes.push(`Voz da Vitimarketing:\n${VOZ_VITI}`);
  if (c.guia) partes.push(blocoGuia(c.guia));
  partes.push(blocoFotos(c));
  return partes.join("\n\n");
}

// Guia aprendido dos materiais do cliente (documentos, imagens, textos). Manda mais que o padrão da agência.
function blocoGuia(g: GuiaMarca) {
  return [
    "Guia de marca do cliente (aprendido dos materiais dele; siga com prioridade):",
    `- Quem é: ${g.resumo}`,
    `- Tom de voz: ${g.tomDeVoz}`,
    `- Público: ${g.publico}`,
    `- Estrutura dos textos: ${g.estruturaDosTextos}`,
    g.vocabularioUsar.length && `- Usar: ${g.vocabularioUsar.join("; ")}`,
    g.vocabularioEvitar.length && `- Evitar: ${g.vocabularioEvitar.join("; ")}`,
    g.frasesExemplo.length && `- Frases reais da marca (imite o jeito, não copie):\n${g.frasesExemplo.map((f) => `  "${f}"`).join("\n")}`,
    `- Estilo visual: ${g.estiloVisual}`,
    `- Fundo preferido nos slides: ${g.fundoPreferido}`,
    g.regras.length && `- Regras:\n${g.regras.map((r) => `  ${r}`).join("\n")}`,
  ].filter(Boolean).join("\n");
}

const FOTOS_VITI: FotoMarca[] = [
  { id: "equipe-completa", nome: "equipe completa" },
  { id: "img-0509", nome: "equipe em reunião" },
  { id: "marketing-para-advogados", nome: "equipe em pé, reunião de estratégia" },
  { id: "msh00367", nome: "retrato de integrante da equipe" },
  { id: "msh00379", nome: "retrato de integrante da equipe" },
];

export const fotosDoCliente = (c: Cliente) => [...(c.slug === "vitimarketing" ? FOTOS_VITI : []), ...(c.fotos ?? [])];

function blocoFotos(c: Cliente) {
  const fotos = fotosDoCliente(c);
  if (!fotos.length) return "Este cliente ainda não tem banco de fotos: nos slides, use sempre foto \"nenhuma\".";
  return `Fotos disponíveis para os slides (use o id exato no campo foto):\n${fotos.map((f) => `- ${f.id}: ${f.nome}`).join("\n")}`;
}

const urlArtigo = (c: Cliente, slug: string) => `${(c.site ?? "https://exemplo.com.br").replace(/\/$/, "")}/${slug}`;

export const pedidoEstrategia = (c: Cliente, r: Respostas) => `${blocoCliente(c)}

Monte a estratégia de conteúdo desta produção.

1. Sobre o que vamos falar: ${r.tema}
2. Para quem: ${r.publico}
3. O que a pessoa deve fazer no fim: ${r.cta}
4. Prova e material disponível:
${r.material || "(nenhum material extra)"}`;

// Como o slide é desenhado: o que o Claude controla em cada slide, além do texto.
const VISUAL_CARROSSEL = `Controles visuais de cada slide (o painel desenha o slide a partir deles, então mudanças de visual pedidas pelo cliente PRECISAM aparecer aqui):
- layout: capa | afirmacao | lista | numero | comparacao | cta.
- alinhamento: topo | centro | base. Onde o bloco de texto fica na altura do slide. Slide com pouco texto fica vazio no topo; prefira centro ou base e preencha com texto e destaque.
- tamanhoTitulo: padrao | grande.
- fundo: escuro | vinho | claro.
- destaque: frase de impacto em bloco com barra de cor. Use para dar corpo a slides de afirmação.
- foto: id da lista de fotos, ou "nenhuma". A foto ocupa o fundo do slide.
- texto: até 45 palavras. Slide de conteúdo não deve ficar com metade da altura vazia: equilibre título, texto, destaque ou itens.`;

function blocoAjustes(anterior: unknown, ajustes: Ajuste[], refazer: boolean) {
  if (!ajustes.length) return "";
  const ultimo = ajustes[ajustes.length - 1];
  const historico = ajustes.slice(0, -1).map((a) => `- v${a.versao} (${a.modo}): ${a.pedido}`).join("\n");
  if (refazer) {
    return `

REFAZER DO ZERO. Ignore as versões anteriores e crie uma peça nova, com outro ângulo de abertura e outra estrutura.${ultimo.pedido ? `
Comandos do cliente para esta nova versão (obrigatórios, cumpra cada um):
${ultimo.pedido}` : ""}${historico ? `

Pedidos que o cliente já fez antes (continuam valendo se não forem contrariados pelos comandos acima):
${historico}` : ""}`;
  }
  return `

Versão atual (a que o cliente está criticando):
${JSON.stringify(anterior, null, 2)}
${historico ? `
Pedidos anteriores do cliente (continuam valendo):
${historico}
` : ""}
NOVO PEDIDO DE AJUSTE DO CLIENTE (obrigatório):
${ultimo.pedido}

Como aplicar:
- Cada ponto do pedido tem que aparecer na nova versão de forma visível. Se o cliente diz que nada mudou, as mudanças anteriores foram pequenas demais: mude bem mais.
- Pedido sobre aparência (espaço vazio, tamanho, cor, foto, posição, densidade) se resolve nos controles visuais, não só no texto.
- Mantenha o que não foi criticado.`;
}

export const pedidoPeca = (
  tipo: string, rede: string | null, c: Cliente, r: Respostas, e: Estrategia,
  anterior?: unknown, ajustes: Ajuste[] = [], refazer = false,
) => {
  const alvo =
    tipo === "artigo" ? "Escreva o ARTIGO do blog do cliente."
    : tipo === "carrossel" ? `Escreva o CARROSSEL de 7 slides, com texto e visual de cada slide.\n\n${VISUAL_CARROSSEL}`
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

${alvo}${blocoAjustes(anterior, ajustes, refazer)}`;
};

export const PEDIDO_GUIA = `Estes são os materiais de marca de um cliente da agência: documentos, imagens (logo, fotos, posts de referência) e textos que ele escreveu.
Estude tudo e monte o guia de marca dele: como fala, como estrutura os textos, que palavras usa e evita, como são as peças visuais e quais são as cores.
Baseie cada item só no que está nos materiais. Quando algo não aparecer, diga isso em "lacunas" em vez de inventar.`;

export type FonteOpiniao = { url?: string; veiculo?: string; titulo?: string; data?: string; resumo?: string };

const REGRAS_VIDEO = (modo: "clone" | "narrado") => `Regras do vídeo ${modo === "clone" ? "de OPINIÃO com o CLONE do dono do perfil (ele aparece recortado no canto inferior direito, o fato comentado ocupa o fundo)" : "NARRADO (voz do dono, sem rosto; o print da notícia fica fixado no topo e as peças de motion ilustram a fala embaixo)"}:
- Formato Reels 9:16, 45 a 60 segundos. Fala em primeira pessoa, como o dono do perfil comentando o fato: gancho forte na primeira frase (até 12 palavras), o fato em uma ou duas frases, a opinião com argumento, o que isso muda para o público, e a chamada no fim.
- Seja fiel à fonte: não invente número, data, nome de tribunal, número de processo ou detalhe que não esteja no material. Opinião é opinião: deixe claro o que é fato e o que é a sua leitura.
- Comente decisões e matérias com responsabilidade (para advogados, siga o Provimento 205/2021 da OAB: informativo, sem promessa de resultado, sem captação).
- Cenas: cada peça entra na palavra falada que ela ilustra. "inicio", "fim" e "entra" precisam ser trechos copiados EXATAMENTE da fala, na ordem em que aparecem.
- Tipos de cena:
  manchete (1 a 3 linhas grandes; a 1ª linha até 14 caracteres) | lista (enumeração falada) | numero (só número que a fala diz) | comparacao (barras) | tela_cheia (virada de ideia; no máximo 2 por vídeo) | destaque_fonte (aproxima e marca a manchete no print da fonte; use 1 vez, quando a fala cita a notícia ou a decisão) | mostrar_imagem (troca a imagem do fato pela imagem enviada de índice N; -1 volta ao print) | cta (chamada final).
- Uma peça a cada 4 a 7 segundos; nunca duas peças de texto ao mesmo tempo; deixe trechos de 2 s ou mais sem peça para respirar.
- Textos da tela resumem a fala (não copie frases longas), até 22 caracteres por linha.`;

export const pedidoVideo = (
  modo: "clone" | "narrado", c: Cliente, r: Respostas, e: Estrategia, fonte: FonteOpiniao | null, imagens: string[], artigo: string | null,
  anterior?: unknown, ajustes: Ajuste[] = [], refazer = false,
) => `${blocoCliente(c)}

Respostas do cliente:
- Tema: ${r.tema}
- Público: ${r.publico}
- CTA: ${r.cta}
- Material: ${r.material || "(nenhum)"}

Estratégia aprovada:
${JSON.stringify(e, null, 2)}

FATO COMENTADO (base da opinião):
${fonte ? [fonte.veiculo && `- Veículo/fonte: ${fonte.veiculo}`, fonte.titulo && `- Manchete: ${fonte.titulo}`, fonte.data && `- Data: ${fonte.data}`, fonte.url && `- Link: ${fonte.url}`, fonte.resumo && `- Texto da fonte (trecho):\n${fonte.resumo}`].filter(Boolean).join("\n") : "(o cliente não informou link; use o tema e o material)"}
${artigo ? `\nArtigo da produção (a opinião do vídeo é a mesma do artigo, em versão falada e curta):\n${artigo.slice(0, 12000)}\n` : ""}
Imagens enviadas pelo cliente para o fundo do vídeo: ${imagens.length ? imagens.map((n, i) => `${i}: ${n}`).join("; ") : "nenhuma (use só o print da fonte)"}

${REGRAS_VIDEO(modo)}

Escreva o ROTEIRO e o PLANO DE CENAS do vídeo.${blocoAjustes(anterior, ajustes, refazer)}`;
