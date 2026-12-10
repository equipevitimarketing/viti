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
  titulo: z.string().describe("Até 7 palavras"),
  texto: z.string().describe("No máximo 2 frases curtas, até 20 palavras; vazio se o layout não pedir"),
  itens: z.array(z.string()).describe("Itens da lista, da comparação ou os dados da ilustração (elemento); vazio se não houver"),
  numero: z.string().describe("Para layout numero (ex. 'R$ 79 bi'); vazio nos outros"),
  destaque: z.string().describe("Frase de impacto curta (até 14 palavras) mostrada em bloco com barra de cor; vazio se não houver"),
  foto: z.string().describe("Id de uma foto da lista de fotos disponíveis, ou 'nenhuma'"),
  alinhamento: z.enum(["topo", "centro", "base"]).describe("Onde o bloco de texto fica na altura do slide"),
  tamanhoTitulo: z.enum(["padrao", "grande"]),
  fundo: z.enum(["escuro", "vinho", "claro"]).describe("Cor de fundo do slide"),
  realce: z.string().describe("Trecho exato do título que sai na cor de destaque (1 a 3 palavras); vazio se não houver"),
  elemento: z.enum(["nenhum", "grafico", "fluxo", "conversa", "chips", "pessoas", "relogio", "escala", "comparacao"]).describe("Ilustração Motion Fino do slide; os dados vão em itens"),
  prova: z.string().describe("Linha curta de prova ou autoridade (ex. 'aqui: 15 s de fala em 0,6 s' ou 'LIVRO: Hábitos Atômicos, James Clear'); vazio se não houver"),
});
export const Carrossel = z.object({
  slides: z.array(Slide).describe("Slides na ordem da história; a quantidade segue o modelo pedido"),
});
export type Carrossel = z.infer<typeof Carrossel>;

// Quem aparece na capa: a plataforma busca a foto depois, conforme a escolha.
export const CapaPessoa = z.object({
  origem: z.enum(["foto_do_cliente", "pessoa_publica", "banco_de_imagens", "sem_pessoa"]).describe("De onde vem a pessoa da capa"),
  pessoaPublica: z.string().describe("Nome completo da PESSOA (fundador, CEO, autor, autoridade) quando origem = pessoa_publica, nunca o nome da empresa; vazio nos outros casos"),
  busca: z.string().describe("3 a 6 palavras em inglês que descrevem a pessoa e a cena para o banco de imagens (ex. 'female lawyer office portrait'); sem nome de pessoa real nem marca. Preencha também com pessoa_publica, como reserva"),
});
export type CapaPessoa = z.infer<typeof CapaPessoa>;
// O que a geração devolve nos formatos com pessoa na capa (tweet e escuro).
export const CarrosselComCapa = Carrossel.extend({ capa: CapaPessoa });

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

// Vídeo de opinião (clone do dono no canto) ou narrado (print da notícia fixado): roteiro + plano de cenas.
// As cenas apontam trechos EXATOS da fala; o motor encontra o tempo de cada palavra na voz gerada.
export const CenaVideo = z.object({
  tipo: z.enum([
    // clone (opinião) e narrado antigo
    "manchete", "lista", "numero", "comparacao", "tela_cheia", "destaque_fonte", "prova_fonte", "mostrar_imagem", "cta",
    // narrado v2 (explicação animada)
    "capa", "icones", "hub", "checklist", "fluxo", "painel", "colunas", "celular", "janela", "contraste", "broll", "fonte",
  ]),
  inicio: z.string().describe("Trecho EXATO da fala (2 a 5 palavras seguidas, copiadas da fala) onde a peça entra"),
  fim: z.string().describe("Trecho EXATO da fala (2 a 5 palavras) em cujo final a peça sai"),
  linhas: z.array(z.object({
    texto: z.string().describe("Texto curto da tela, até 22 caracteres, resumo da fala"),
    entra: z.string().describe("Trecho EXATO da fala (1 a 4 palavras) em que esta linha aparece"),
  })).describe("manchete/capa: 1 a 3 linhas; lista: 2 a 4 itens; tela_cheia: 1 a 3 linhas; contraste: 2 linhas (não é / é); broll: 1 linha; janela: título e botão; cta: 1 a 2 linhas; vazio nos outros tipos"),
  destaque: z.string().describe("Palavra das linhas que fica na cor de destaque; em icones, o item escolhido; em cta, a PALAVRA que a pessoa comenta; em celular, o aviso final (ex. 'Cotação enviada'); vazio se nenhuma"),
  rotulo: z.string().describe("numero: legenda do número (até 30 caracteres); tela_cheia: rótulo pequeno acima (até 20); capa/broll: etiqueta curta; hub/fluxo: nome do centro; checklist/painel: título do cartão; icones: selo do escolhido; celular: nome do contato; janela: endereço; vazio nos outros"),
  numero: z.string().describe("Só no tipo numero: o número FALADO, ex. '70%', 'R$ 2,4 mi', '5 anos'; vazio nos outros"),
  barras: z.array(z.object({
    rotulo: z.string(), valor: z.number().describe("0 a 100"), vermelho: z.boolean(), entra: z.string(),
    texto: z.string().describe("Valor como aparece na tela, ex. 'R$ 43 bi', '70%'; vazio usa o número"),
  })).describe("Só em comparacao/colunas: 2 ou 3 barras; vazio nos outros"),
  tema: z.enum(["escuro", "vinho", "claro", "vermelho"]).describe("Cor de fundo da cena: escuro é o padrão; alterne com vinho e use claro 1 vez para respirar; vermelho no máximo 1 vez"),
  imagem: z.number().describe("Só em mostrar_imagem/broll: índice da imagem enviada (0, 1...) ou -1 (broll usa o banco de imagens pela busca)"),
  fonte: z.number().describe("Só em prova_fonte: índice (0, 1...) da fonte em 'fontes' cujo print aparece enquanto a fala cita aquele dado; -1 nos outros tipos"),
  // narrado v2
  secao: z.object({
    numero: z.string().describe("'01', '02'... da seção da explicação; vazio se a cena não tem cabeçalho"),
    titulo: z.string().describe("Título curto da seção, até 18 caracteres"),
    subtitulo: z.string().describe("Complemento curto, até 34 caracteres; vazio se não houver"),
  }).describe("Cabeçalho numerado do narrado (icones, hub, checklist, fluxo, painel, colunas, celular, janela, numero, fonte). Cenas seguidas da mesma seção repetem o mesmo número"),
  icone: z.string().describe("Ícone principal da cena (nome da lista de ícones); vazio se não houver"),
  itens: z.array(z.object({
    texto: z.string().describe("Rótulo curto, até 20 caracteres (celular: a mensagem, até 60)"),
    icone: z.string().describe("Nome do ícone da lista; vazio se não houver"),
    entra: z.string().describe("Trecho EXATO da fala (1 a 4 palavras) em que o item aparece"),
  })).describe("icones: 3 a 6 opções; hub: 2 a 6 satélites; checklist: 2 a 5 passos; fluxo: 2 a 3 entradas; celular: mensagens alternando cliente e marca, começando pelo cliente; janela: 3 blocos; capa: até 4 ícones soltos (texto vazio); contraste: 1º ícone riscado e 1 a 2 ícones da virada; vazio nos outros"),
  dados: z.array(z.object({
    rotulo: z.string().describe("Nome do indicador, até 12 caracteres"),
    valor: z.string().describe("Valor exibido, ex. 'R$ 189', '24,8%', '12 un.'; número só se a fala ou o material o trouxer, senão um rótulo ('Ok', 'Enviada')"),
    entra: z.string().describe("Trecho EXATO da fala (1 a 4 palavras)"),
  })).describe("fluxo e painel: 2 a 3 indicadores; vazio nos outros"),
  busca: z.string().describe("Só em broll: busca em INGLÊS para o banco de imagens/vídeos (2 a 4 palavras concretas, ex. 'auto parts warehouse'); vazio nos outros"),
});
// Cada fato da fala com a fonte que o comprova (conferido antes de gravar).
export const FonteFato = z.object({
  afirmacao: z.string().describe("Trecho da fala com número, data, nome, decisão ou fato verificável"),
  fonte: z.string().describe("Quem publicou: órgão, tribunal, estudo, relatório oficial ou veículo (ex. 'STJ, REsp 1.234.567', 'IBGE, PNAD 2025'); vazio se não houver"),
  url: z.string().describe("Link da fonte se estiver no material; vazio se não houver"),
  primaria: z.boolean().describe("true se a fonte é a origem do dado (decisão, lei, órgão oficial, estudo, relatório); false se é repercussão (blog, post, matéria que cita outra)"),
  noMaterial: z.boolean().describe("true só se a informação está no material, na fonte ou no artigo desta produção; false se veio de memória ou suposição"),
});
export const RoteiroVideo = z.object({
  titulo: z.string().describe("Título interno do vídeo"),
  resumo: z.string().describe("Resposta direta do vídeo em até 2 linhas (até 220 caracteres), para abrir a descrição no YouTube e no TikTok"),
  fontes: z.array(FonteFato).describe("Todos os números, datas, nomes e fatos verificáveis da fala, cada um com a fonte; vazio se a fala for só opinião"),
  temaPolitico: z.object({
    restrito: z.boolean().describe("true se o assunto é eleitoral ou partidário: eleições, candidatos, campanhas, partidos, voto, ou político em exercício como personagem central da opinião"),
    motivo: z.string().describe("Por que é restrito, em poucas palavras; vazio se não for"),
  }),
  fala: z.string().describe("Texto falado completo, em português do Brasil, 110 a 160 palavras (45 a 60 segundos), frases curtas, sem emojis, sem hashtags, números escritos como se falam quando forem ditos (ex. 'setenta por cento')"),
  kicker: z.string().describe("Faixa vermelha do gancho, até 3 palavras, ex. 'DECISÃO DO STJ'"),
  palavrasChave: z.array(z.string()).describe("3 a 6 palavras da fala que ficam em vermelho na legenda"),
  cenas: z.array(CenaVideo).describe("Clone: 6 a 10 cenas, uma peça a cada 4 a 7 segundos. Narrado: 10 a 16 cenas emendadas, uma a cada 2,5 a 5 segundos, em ordem cronológica"),
  fraseFinal: z.string().describe("Frase curta da tela final (até 28 caracteres)"),
  destaqueFinal: z.string().describe("Palavra da frase final em vermelho"),
});
export type RoteiroVideo = z.infer<typeof RoteiroVideo>;
