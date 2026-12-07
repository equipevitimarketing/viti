// Conteúdo de exemplo (Piloto 01) para o painel funcionar sem chave da API.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Artigo, Carrossel, Estrategia, Legenda } from "./esquemas.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));

export const estrategiaDemo: Estrategia = {
  titulo: "IA para distribuidora de autopeças: como escalar vendas sem aumentar despesas",
  angulo: "A escala da distribuidora não precisa continuar presa ao número de vendedores.",
  slug: "ia-para-escalar-vendas-distribuidora-de-autopecas",
  palavraChave: "ia para distribuidora de autopeças",
  mensagens: [
    "Hoje a capacidade de vender é igual à capacidade do time comercial.",
    "Um agente de IA ligado ao estoque e ao ERP confirma a peça e cota na hora.",
    "O vendedor entra só no fechamento.",
    "A escala deixa de depender do tamanho do time.",
  ],
  dados: [
    { fato: "Aftermarket de autopeças faturou R$ 43 bi em 2024", fonte: "McKinsey, Conexão Abipeças" },
    { fato: "Projeção de R$ 79 bi em 2040", fonte: "McKinsey, Conexão Abipeças" },
  ],
  cta: "Formulário do site",
};

export const artigoDemo = (): Artigo => ({
  titulo: estrategiaDemo.titulo,
  metaDescricao: "Como um agente de IA ligado ao estoque e ao ERP faz a distribuidora de autopeças vender mais sem inchar o time comercial.",
  slug: estrategiaDemo.slug,
  resumo:
    "IA para distribuidora de autopeças é o uso de agentes de inteligência artificial integrados ao estoque, ao catálogo e ao ERP para atender, confirmar a peça, cotar e conduzir a venda. O objetivo é tirar a escala da dependência do tamanho do time.",
  html: readFileSync(path.join(aqui, "../../demo/artigo-corpo.html"), "utf8"),
  faq: [
    { pergunta: "O agente de IA substitui o vendedor?", resposta: "Não. Ele assume atendimento, confirmação da peça e cotação; o vendedor cuida do fechamento." },
    { pergunta: "Preciso trocar de ERP?", resposta: "Não. A orquestração consulta o ERP e o estoque que a distribuidora já usa." },
  ],
});

export const carrosselDemo: Carrossel = {
  slides: [
    { layout: "capa", eyebrow: "IA · Autopeças", titulo: "Vender mais peças sem contratar mais vendedores", texto: "", itens: [], numero: "", foto: "msh00367", destaque: "", alinhamento: "base", tamanhoTitulo: "padrao", fundo: "escuro", realce: "", prova: "", elemento: "nenhum" },
    { layout: "afirmacao", eyebrow: "01 · O problema", titulo: "Sua capacidade de vender é o tamanho do seu time", texto: "Cada pedido passa por um vendedor antes de virar cotação.", itens: [], numero: "", foto: "nenhuma", destaque: "", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "escuro", realce: "", prova: "", elemento: "nenhum" },
    { layout: "numero", eyebrow: "02 · O mercado", titulo: "O mercado de reposição vai quase dobrar", texto: "De R$ 43 bi em 2024 para R$ 79 bi em 2040, segundo a McKinsey.", itens: [], numero: "R$ 79 bi", foto: "nenhuma", destaque: "", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "vinho", realce: "", prova: "", elemento: "nenhum" },
    { layout: "lista", eyebrow: "03 · Como funciona", titulo: "O agente conduz a venda até o fechamento", texto: "", itens: ["Recebe o pedido e confirma a peça", "Consulta ERP e estoque em tempo real", "Envia a cotação na hora", "Entrega a venda qualificada ao vendedor"], numero: "", foto: "nenhuma", destaque: "", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "escuro", realce: "", prova: "", elemento: "nenhum" },
    { layout: "comparacao", eyebrow: "04 · Antes e depois", titulo: "A cotação sai em minutos, não no dia seguinte", texto: "", itens: ["Antes: vendedor cota tudo à mão", "Depois: agente cota, vendedor fecha"], numero: "", foto: "nenhuma", destaque: "", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "escuro", realce: "", prova: "", elemento: "nenhum" },
    { layout: "afirmacao", eyebrow: "05 · O ponto", titulo: "Não é substituir o vendedor", texto: "É substituir a dependência entre escala e número de vendedores.", itens: [], numero: "", foto: "nenhuma", destaque: "Escala deixa de depender de contratação.", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "escuro", realce: "", prova: "", elemento: "nenhum" },
    { layout: "cta", eyebrow: "Vitimarketing", titulo: "Artigo completo no link da bio", texto: "Veja a arquitetura e como começar sem parar a operação.", itens: [], numero: "", foto: "msh00379", destaque: "", alinhamento: "base", tamanhoTitulo: "padrao", fundo: "vinho", realce: "", prova: "", elemento: "nenhum" },
  ],
};

export const legendasDemo: Record<string, Legenda> = {
  instagram: {
    titulo: "",
    texto:
      "Sua distribuidora só vende mais quando contrata mais vendedor?\n\nO mercado de reposição automotiva faturou R$ 43 bilhões em 2024 e deve chegar a R$ 79 bilhões em 2040. Quem continuar atendendo tudo no braço pelo WhatsApp vai crescer com margem cada vez menor.\n\nCom um agente de IA ligado ao estoque e ao ERP, o pedido chega, a peça é confirmada, o estoque é consultado em tempo real e a cotação sai na hora. O vendedor entra só no fechamento.\n\nA escala deixa de depender do tamanho do time.\n\nArtigo completo no link da bio.",
    hashtags: ["autopecas", "distribuidoradeautopecas", "inteligenciaartificial", "vendasB2B", "mercadodereposicao"],
  },
  linkedin: {
    titulo: "",
    texto:
      "Na maioria das distribuidoras de autopeças, a capacidade de vender ainda é igual à capacidade do time comercial. Cada pedido passa por um vendedor antes de virar cotação.\n\nNum mercado que deve sair de R$ 43 bilhões (2024) para R$ 79 bilhões (2040), segundo estudo da McKinsey apresentado na Conexão Abipeças, essa relação linear entre faturamento e headcount vira um teto.\n\nO que muda com IA, na prática:\n1. O agente recebe o pedido e confirma a descrição exata da peça.\n2. Uma camada de orquestração consulta ERP, catálogo e estoque em tempo real.\n3. A cotação sai na hora, e o agente combina pagamento e entrega.\n4. O vendedor recebe a venda qualificada e cuida do fechamento.\n\nA ideia não é substituir o vendedor. É substituir a dependência entre escala e número de vendedores.\n\nEscrevemos sobre a arquitetura e sobre como começar sem parar a operação: https://www.vitimarketing.com.br/ia-para-escalar-vendas-distribuidora-de-autopecas",
    hashtags: ["autopecas", "inteligenciaartificial", "vendasB2B"],
  },
  youtube: {
    titulo: "Como vender mais peças sem contratar mais vendedores",
    texto: "Agente de IA ligado ao estoque em tempo real: o vendedor só entra no fechamento. Artigo completo: https://www.vitimarketing.com.br/ia-para-escalar-vendas-distribuidora-de-autopecas",
    hashtags: ["shorts", "autopecas", "ia"],
  },
  tiktok: {
    titulo: "",
    texto: "Distribuidora de peças que só cresce contratando vendedor está deixando dinheiro na mesa. Veja como um agente de IA muda essa conta.",
    hashtags: ["autopecas", "ia", "vendas", "distribuidora"],
  },
};
