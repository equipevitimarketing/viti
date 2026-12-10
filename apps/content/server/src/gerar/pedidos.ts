import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Estrategia, GuiaMarca } from "./esquemas.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const VOZ_VITI = readFileSync(path.join(aqui, "../prompts/voz-vitimarketing.md"), "utf8");

type Respostas = { tema: string; publico: string; cta: string; material: string };
export type FotoMarca = { id: string; nome: string };
// slides: números (1 em diante) dos slides do carrossel que podem mudar; ausente = peça inteira.
export type Ajuste = { versao: number; pedido: string; modo: "ajuste" | "refazer"; em: string; slides?: number[] };
export type Cliente = {
  nome: string; slug: string; site: string | null;
  cadastro?: { segmento?: string; cidade?: string; uf?: string } | null;
  guia?: GuiaMarca | null; fotos?: FotoMarca[];
  linhaEditorial: { tom?: string; publico?: string; pilares?: string[]; ctaPadrao?: string; evitar?: string; hashtags?: string[]; carrossel?: { modelo?: ModeloCarrossel | "automatico"; nome?: string; arroba?: string; pessoasPublicas?: boolean } } | null;
};

// Bloco do cliente: quem é, como fala e o que evitar.
function blocoCliente(c: Cliente) {
  const l = c.linhaEditorial ?? {};
  const linhas = [
    `Cliente: ${c.nome}${c.site ? ` (${c.site})` : ""}`,
    c.cadastro?.segmento && `Segmento do negócio: ${c.cadastro.segmento}`,
    c.cadastro?.cidade && `Cidade: ${c.cadastro.cidade}${c.cadastro.uf ? `/${c.cadastro.uf}` : ""}`,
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
    "- Fundo dos slides: CLARO é o padrão da plataforma e vale ACIMA deste guia. Se o guia falar em alternar grafite e vinho, em fundo escuro ou em papel claro só num slide, ignore essa parte: use as cores escuras da marca só em 1 ou 2 slides de virada e na chamada final. A estrutura e o número de slides vêm do FORMATO, não do guia.",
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

export type ModeloCarrossel = "editorial" | "tweet" | "escuro";
export const FORMATOS_CARROSSEL: ModeloCarrossel[] = ["tweet", "escuro", "editorial"];
// Formato fixo escolhido pelo cliente, ou null quando é automático (o worker alterna).
export const modeloFixo = (c: Cliente): ModeloCarrossel | null => {
  const m = c.linhaEditorial?.carrossel?.modelo;
  return m && m !== "automatico" ? m : null;
};
export const modeloCarrossel = (c: Cliente): ModeloCarrossel => modeloFixo(c) ?? "tweet";

// Biblioteca Motion Fino: ilustrações de linha fina que o painel desenha nas cores da marca.
const ELEMENTOS = `ILUSTRAÇÕES (biblioteca Motion Fino, linhas finas nas cores da marca). Em cada slide do miolo sem foto, escolha em "elemento" a ilustração que mostra a ideia; use em pelo menos 3 slides e varie. Os dados vão em "itens", sempre curtos (até 4 palavras cada):
- grafico: evolução de um número. itens = 2 a 4 pontos "rótulo: valor", ex. ["2024: R$ 43 bi", "2040: R$ 79 bi"]. Só números do material.
- fluxo: passo a passo ligado por uma linha com nós. itens = 3 a 5 passos.
- conversa: balões de WhatsApp. itens = 2 ou 3 mensagens curtas do cliente ou do lead.
- chips: etiquetas lado a lado. itens = 2 a 4 palavras-chave.
- pessoas: bonecos de linha mostrando equipe ou gente; numero = quantos (2 a 6); itens[0] = o resultado ao lado, ex. "+ vendas".
- relogio: tempo perdido (relógio riscado). itens[0] = rótulo curto, ex. "horas no braço".
- escala: duas linhas que se afastam (uma sobe, outra fica). itens = [o que cresce, o que fica], ex. ["Vendas", "Equipe"].
- comparacao: antes e depois em duas colunas separadas por um fio. itens = [antes, depois].
- nenhum: sem ilustração (capa, chamada final ou slide só de frase).
Com ilustração, o texto do slide fica ainda mais curto (1 frase) e a lista de itens não aparece em tópicos.`;

// Quem aparece na capa: o Claude escolhe pelo contexto e a plataforma busca a foto (lib/bancoImagens).
// Estilo tweet: a pessoa do contexto (fundador, CEO, autor) vem antes de tudo.
const CAPA_TWEET = `- CAPA COM PESSOA DO CONTEXTO, OBRIGATÓRIO. Escolha em "capa" quem aparece no slide 1, nesta ordem de prioridade:
  1. pessoa_publica: SEMPRE que o assunto tiver um protagonista com rosto conhecido. Se o assunto é uma empresa, produto ou plataforma, use o fundador ou o CEO dela (ex. Meta, Instagram, WhatsApp: Mark Zuckerberg; X, Tesla, SpaceX: Elon Musk; Oracle: Larry Ellison; Google: Larry Page, ou Sundar Pichai quando for uma decisão atual do CEO; Nvidia: Jensen Huang; Apple: Tim Cook; OpenAI: Sam Altman). Se é uma lei, decisão ou órgão, a autoridade à frente dele. Se é um livro ou uma ideia, o autor. Escreva em pessoaPublica o NOME COMPLETO DA PESSOA, nunca o da empresa, e confira que é a pessoa certa para aquela empresa.
     O carrossel informa sobre a pessoa ou a empresa dela; nunca sugira que ela indica, usa, patrocina ou recomenda o cliente, e não invente fala dela (só frase pública e verificável, citada como tal).
  2. foto_do_cliente: quando o assunto não tem protagonista conhecido e o conteúdo é a voz, a opinião ou a experiência da marca, com foto adequada do dono ou da equipe na lista. Ponha o id no campo foto do slide 1.
  3. banco_de_imagens: nos demais casos. A pessoa deve parecer o público ou o personagem da história (ex. o advogado, o dono da loja, a paciente), no clima do tema.
  4. sem_pessoa: só se nada acima fizer sentido.
  Com pessoa_publica ou banco_de_imagens, o slide 1 fica com foto "nenhuma": a plataforma busca a imagem. Preencha sempre "busca" (em inglês) com a pessoa e a cena ideais, para servir de reserva.`;
// Escuro com foto: o dono vem primeiro; pessoa pública só quando o assunto é ela.
const CAPA_ESCURO = `- CAPA COM PESSOA, OBRIGATÓRIO. Escolha em "capa" quem aparece no slide 1, pelo assunto desta produção:
  - foto_do_cliente: o conteúdo é a voz, a opinião ou a experiência da marca e a lista de fotos tem o dono ou alguém da equipe que combina. É a escolha PREFERIDA quando existe foto adequada. Ponha o id no campo foto do slide 1.
  - pessoa_publica: SÓ quando o assunto é diretamente essa pessoa (notícia sobre ela, declaração pública, livro ou ideia dela). Nome completo da pessoa em pessoaPublica. O carrossel informa sobre ela; nunca sugira que ela indica, usa, patrocina ou recomenda o cliente, e não invente fala dela (só frase pública e verificável, citada como tal).
  - banco_de_imagens: nos demais casos. A pessoa deve parecer o público ou o personagem da história (ex. o advogado, o dono da loja, a paciente), no clima do tema.
  - sem_pessoa: só se nada acima fizer sentido.
  Com pessoa_publica ou banco_de_imagens, o slide 1 fica com foto "nenhuma": a plataforma busca a imagem. Preencha sempre "busca" (em inglês) com a pessoa e a cena ideais, para servir de reserva.`;
const semPublicas = (c: Cliente) => (c.linhaEditorial?.carrossel?.pessoasPublicas === false ? "\n- Neste cliente, pessoas públicas não entram na capa: não use a origem pessoa_publica." : "");
// Formatos em que a capa tem uma pessoa.
export const capaComPessoa = (m: ModeloCarrossel) => m === "tweet" || m === "escuro";

// Regras que valem para os padrões aprovados (tweet e escuro): história, pouco texto e gente na capa.
const BASE_STORY = `O FORMATO define a estrutura (ordem da história, layout, onde fica a foto, chamada final). As cores, o tom e os elementos visuais vêm SEMPRE da identidade da marca do cliente, quando ela existir. Nunca troque a identidade dele pelo vermelho, branco e preto dos exemplos.
Regras do formato:
- Conte uma HISTÓRIA: gancho na capa, tese no slide 2, um item ou passo por slide (numerado), uma ressalva ou alerta perto do fim e a chamada final.
- Pouco texto: título de até 7 palavras e no máximo 2 frases curtas por slide (até 20 palavras no total). Nada de parágrafo. O painel usa fonte GRANDE e o texto precisa preencher o slide sem sobrar espaço vazio e sem letra miúda; se a ideia não cabe, divida em outro slide em vez de encolher.
- prova também curta: até 8 palavras.
- realce: 1 a 3 palavras do título que levam a cor de destaque (copie o trecho exato do título).
- prova: uma linha curta que sustenta o slide (dado do material, fonte, livro, resultado). Nunca invente número.
- FUNDO CLARO É O PADRÃO (vale acima do guia da marca): a maioria dos slides de conteúdo com fundo "claro" e 1 ou 2 slides de virada ou alerta com fundo "escuro", para quebrar o ritmo. Nunca dois escuros seguidos.
${ELEMENTOS}`;

const MODELOS: Record<ModeloCarrossel, (c: Cliente) => string> = {
  editorial: () => `Escreva o CARROSSEL de 7 slides (capa, 5 de conteúdo e chamada final), com texto e visual de cada slide.
FUNDO CLARO É O PADRÃO (vale acima do guia da marca): a capa e a maioria do miolo com fundo "claro"; só 1 ou 2 slides de virada e a chamada final com fundo "escuro" ou "vinho". Nunca dois escuros seguidos.
${ELEMENTOS}
Pouco texto: título de até 7 palavras e no máximo 2 frases curtas (até 20 palavras). Fonte grande, sem espaço vazio sobrando e sem texto pequeno. As cores vêm da identidade do cliente.`,
  tweet: (c) => `Escreva o CARROSSEL no modelo ESTILO TWEET, de 8 a 10 slides.
Como o painel desenha: capa com a foto da pessoa ocupando o slide, cabeçalho de perfil (${c.linhaEditorial?.carrossel?.nome || c.nome}${c.linhaEditorial?.carrossel?.arroba ? `, @${c.linhaEditorial.carrossel.arroba.replace(/^@/, "")}` : ""}), eyebrow vira uma etiqueta vermelha curta (ex. "AGORA") e o texto da capa sai pequeno entre parênteses. Miolo com o mesmo cabeçalho (fundo branco, ou preto nos slides com fundo "escuro"), contador n/total, título em negrito com o realce na cor, 1 ou 2 frases, a linha de prova em negrito e, se houver foto, um cartão de prova com a imagem.
Use layout "capa" no slide 1, "cta" no último e "afirmacao" ou "lista" no miolo. O campo alinhamento é ignorado neste modelo.
Bom exemplo de ritmo: um item por slide com uma metáfora curta ("o ouvido", "a mão", "o olho").

${BASE_STORY}
${CAPA_TWEET}${semPublicas(c)}`,
  escuro: (c) => `Escreva o CARROSSEL no modelo ESCURO COM FOTO, de 8 a 10 slides.
Como o painel desenha: capa com foto de pessoa e título em caixa alta embaixo, com reticências de curiosidade quando couber. Miolo (fundo branco nos slides "claro", preto nos "escuro") com o logo pequeno no topo, contador n/total, eyebrow com o número do item, título, 2 frases curtas (a dor e a virada), a prova em caixa alta (ex. "LIVRO: título, autor" ou a fonte do dado) e, se houver foto, uma foto cinematográfica com moldura branca.
Use layout "capa" no slide 1, "cta" no último e "afirmacao" no miolo. O campo alinhamento é ignorado neste modelo.

${BASE_STORY}
${CAPA_ESCURO}${semPublicas(c)}`,
};

// Chamada final: segue o que o cliente escolheu. Comentar palavra só quando ele pediu.
const regraChamada = (r: Respostas, url: string) => `Chamada final (último slide e fim da legenda): siga exatamente esta escolha do cliente: "${r.cta}".
- Se a escolha for levar ao artigo, o último slide convida a ler na íntegra e a legenda traz ${url}.
- Nunca peça para "comentar uma palavra" se o cliente não pediu isso na escolha acima.`;

// Como o slide é desenhado: o que o Claude controla em cada slide, além do texto.
const VISUAL_CARROSSEL = `Controles visuais de cada slide (o painel desenha o slide a partir deles, então mudanças de visual pedidas pelo cliente PRECISAM aparecer aqui):
- layout: capa | afirmacao | lista | numero | comparacao | cta.
- alinhamento: topo | centro | base. Onde o bloco de texto fica na altura do slide. Slide com pouco texto fica vazio no topo; prefira centro ou base e preencha com texto e destaque.
- tamanhoTitulo: padrao | grande.
- fundo: claro (padrão) | escuro | vinho.
- elemento: ilustração Motion Fino do slide (veja ILUSTRAÇÕES); os dados dela vão em itens.
- destaque: frase de impacto em bloco com barra de cor. Use para dar corpo a slides de afirmação.
- foto: id da lista de fotos, ou "nenhuma". A foto ocupa o fundo do slide.
- realce e prova: veja as regras do modelo; no modelo editorial podem ficar vazios.
- texto: até 20 palavras. Slide de conteúdo não deve ficar com metade da altura vazia: equilibre título, texto, destaque ou itens.`;

const listaSlides = (n: number[]) => (n.length === 1 ? `o slide ${n[0]}` : `os slides ${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`);

function blocoAjustes(anterior: unknown, ajustes: Ajuste[], refazer: boolean) {
  if (!ajustes.length) return "";
  const ultimo = ajustes[ajustes.length - 1];
  const historico = ajustes.slice(0, -1).map((a) => `- v${a.versao} (${a.modo}${a.slides?.length ? `, slides ${a.slides.join(", ")}` : ""}): ${a.pedido}`).join("\n");
  // Só alguns slides: devolve o carrossel inteiro, mas o painel só aproveita os slides escolhidos.
  if (ultimo.slides?.length) {
    return `

Versão atual do carrossel:
${JSON.stringify(anterior, null, 2)}

O CLIENTE ESCOLHEU MEXER SÓ EM ${listaSlides(ultimo.slides).toUpperCase()}.
${refazer ? `Recrie ${listaSlides(ultimo.slides)} do zero, com outra abordagem de texto e visual.` : `Aplique o ajuste em ${listaSlides(ultimo.slides)}.`}${ultimo.pedido ? `
Pedido do cliente (obrigatório): ${ultimo.pedido}` : ""}
Regras:
- Devolva o carrossel com o MESMO número de slides e na mesma ordem.
- Todos os outros slides devem sair IDÊNTICOS à versão atual, campo por campo.
- O slide alterado continua conversando com os vizinhos (mesma história, mesma numeração e eyebrow no padrão).
- Pedido sobre aparência se resolve nos controles visuais do slide, não só no texto.`;
  }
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
    : tipo === "carrossel" ? `${MODELOS[modeloCarrossel(c)](c)}\n\n${VISUAL_CARROSSEL}\n\n${regraChamada(r, urlArtigo(c, e.slug))}`
    : `Escreva a LEGENDA para ${rede?.toUpperCase()}.\n\n${regraChamada(r, urlArtigo(c, e.slug))}`;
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

// Narrado v2: explicação animada no padrão dos vídeos de referência aprovados pelo dono da Viti (dez/2026).
export const ICONES_VIDEO = ["users", "user", "user-check", "message-circle", "message-square", "phone", "smartphone", "mail", "search", "package", "boxes", "warehouse", "truck", "car", "wrench", "settings", "database", "server", "cloud", "bot", "brain", "sparkles", "zap", "rocket", "target", "trending-up", "trending-down", "chart-line", "chart-column", "chart-pie", "dollar-sign", "wallet", "receipt", "shopping-cart", "store", "building-2", "briefcase", "scale", "gavel", "file-text", "clipboard-check", "calendar", "clock", "timer", "circle-check", "circle-x", "triangle-alert", "shield-check", "lock", "key", "globe", "monitor", "layout-dashboard", "megaphone", "heart", "star", "thumbs-up", "lightbulb", "puzzle", "link", "workflow", "refresh-cw", "hand-coins", "handshake", "graduation-cap", "stethoscope", "house", "map-pin", "camera", "video", "pen-tool", "palette", "layers", "filter", "list-checks", "mouse-pointer-click", "bell", "send", "award", "crown", "flame", "hourglass", "percent", "calculator", "banknote", "piggy-bank", "credit-card", "gauge", "cpu", "headset", "inbox", "landmark", "newspaper", "eye", "ban"];
const REGRAS_NARRADO = `- Formato: explicação animada e rápida, sem rosto. A fala é dividida em seções numeradas (01, 02, 03...) e cada ideia vira uma ilustração de interface que se monta na palavra falada. Ritmo de vídeo profissional: uma cena nova a cada 2,5 a 5 segundos, 10 a 16 cenas emendadas (cada cena começa onde a anterior termina), nenhuma tela parada.
- Estrutura: 1ª cena "capa" (o gancho em 1 a 3 linhas grandes, com ícones soltos); depois as seções numeradas; perto do fim um "contraste" ou "numero" com a virada; última cena "cta" (destaque = a PALAVRA que a pessoa comenta, ex. 'AGENTE', e a fala termina pedindo o comentário).
- Varie: use pelo menos 6 tipos diferentes e não repita o mesmo tipo em seguida.
- Tipos de cena do narrado:
  capa (gancho: linhas grandes, rotulo = etiqueta curta, itens = até 4 ícones soltos) |
  icones (grade de 3 a 6 opções com ícone; uma lupa percorre e escolhe a do "destaque"; rotulo = selo do escolhido, ex. 'certa') |
  hub (centro = rotulo + icone; itens = 2 a 6 recursos que se ligam ao centro; destaque = selo, ex. '+ 5 recursos') |
  checklist (rotulo = título do cartão; itens = 2 a 5 passos marcados um a um, na palavra) |
  fluxo (itens = 2 a 3 entradas que se ligam ao centro rotulo/icone; dados = 2 a 3 indicadores do resultado; destaque = título do resultado) |
  painel (rotulo = título; dados = 2 a 3 indicadores contando; gráfico subindo) |
  numero (número falado grande com anel; rotulo = legenda) |
  colunas (barras = 2 a 3 colunas comparativas, com texto do valor) |
  celular (conversa: itens alternando cliente e marca, começando pelo cliente; rotulo = nome do contato; destaque = aviso que chega no fim) |
  janela (site ou sistema montando: linhas = título e botão; itens = 3 blocos com ícone; rotulo = endereço) |
  contraste (linhas = 'Não é X' e 'É Y'; itens = 1º ícone que é riscado e 1 a 2 ícones da virada) |
  broll (imagem ou vídeo real em tela cheia, 1 a 2 vezes no vídeo: busca em inglês com 2 a 4 palavras concretas do que aparece; ou imagem = índice da imagem enviada; linhas = 1 linha curta; rotulo = etiqueta) |
  fonte (print da notícia com a manchete marcada; use quando a fala cita a fonte, com secao) |
  prova_fonte (print de outra fonte listada em "fontes", pelo índice) |
  cta (chamada final).
- Seções: "secao" com numero ('01'...), titulo curto e subtitulo nas cenas de interface (icones, hub, checklist, fluxo, painel, numero, colunas, celular, janela, fonte). Cenas seguidas da mesma seção repetem o mesmo número e título. capa, broll, contraste e cta ficam sem número.
- Cores: tema escuro é o padrão; alterne com vinho; use claro 1 vez numa seção para dar respiro; vermelho no máximo 1 vez (fica forte).
- Ícones: só nomes desta lista: ${ICONES_VIDEO.join(", ")}.
- Números na tela só se estiverem na fala ou no material. Em fluxo/painel, sem dado real use rótulos ('Ok', 'Enviada', 'Na hora') em vez de inventar número.
- Textos da tela resumem a fala (até 22 caracteres por linha; mensagens do celular até 60). Todos os trechos "inicio" e "entra" copiados EXATAMENTE da fala, em ordem.`;

const REGRAS_VIDEO = (modo: "clone" | "narrado") => `Regras do vídeo ${modo === "clone" ? "de OPINIÃO com o CLONE do dono do perfil (ele aparece recortado no canto inferior direito, o fato comentado ocupa o fundo)" : "NARRADO (voz do dono, sem rosto; explicação animada com ilustrações de interface, B-roll e legenda viva)"}:
- Formato Reels 9:16, 45 a 60 segundos. Fala em primeira pessoa, como o dono do perfil comentando o fato: gancho forte na primeira frase (até 12 palavras), o fato em uma ou duas frases, a opinião com argumento, o que isso muda para o público, e a chamada no fim.
- Seja fiel à fonte: não invente número, data, nome de tribunal, número de processo ou detalhe que não esteja no material. Opinião é opinião: deixe claro o que é fato e o que é a sua leitura.
- Comente decisões e matérias com responsabilidade (para advogados, siga o Provimento 205/2021 da OAB: informativo, sem promessa de resultado, sem captação).
- Cenas: cada peça entra na palavra falada que ela ilustra. "inicio", "fim" e "entra" precisam ser trechos copiados EXATAMENTE da fala, na ordem em que aparecem.
${modo === "clone" ? `- Tipos de cena (só estes no clone):
  manchete (1 a 3 linhas grandes; a 1ª linha até 14 caracteres) | lista (enumeração falada) | numero (só número que a fala diz) | comparacao (barras) | tela_cheia (virada de ideia; no máximo 2 por vídeo) | destaque_fonte (aproxima e marca a manchete no print da fonte; use 1 vez, quando a fala cita a notícia ou a decisão) | prova_fonte (mostra o print de outra fonte listada em "fontes", pelo índice, enquanto a fala cita o dado dela) | mostrar_imagem (troca a imagem do fato pela imagem enviada de índice N; -1 volta ao print) | cta (chamada final).
- Uma peça a cada 4 a 7 segundos; nunca duas peças de texto ao mesmo tempo; deixe trechos de 2 s ou mais sem peça para respirar.
- Textos da tela resumem a fala (não copie frases longas), até 22 caracteres por linha.` : REGRAS_NARRADO}
- Fatos e fontes (conferidos antes de gravar): cada número, data, nome, decisão ou fato verificável da fala entra em "fontes", com quem publicou e o link quando estiver no material. Prefira a fonte primária (a decisão, a lei, o órgão oficial, o estudo, o relatório) à matéria que repercute. Se um dado não está no material, na fonte ou no artigo, NÃO use na fala (e se listar, marque noMaterial=false).
- Prova visual: quando a fala cita um dado de uma fonte com link que não é a fonte principal, use a cena prova_fonte com o índice dela em "fontes": o print daquela página aparece enquanto a frase é dita. A fonte principal continua com ${modo === "clone" ? "destaque_fonte" : "a cena fonte"}.
- resumo: a resposta direta do vídeo em até 2 linhas, sem gancho nem emoji.
- temaPolitico: marque restrito=true se o assunto for eleitoral ou partidário (eleições, candidatos, campanha, partidos, voto, político em exercício como personagem central). Lei aprovada, decisão de tribunal e política pública comentada de forma técnica não são restritas.${modo === "clone" ? `
- Este vídeo usa o apresentador digital do dono do perfil: o rigor com fatos é total. Sem fonte, sem afirmação. Nunca imite outra pessoa nem atribua falas a terceiros que não estejam no material.` : ""}`;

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
