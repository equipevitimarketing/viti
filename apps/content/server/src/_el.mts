import "dotenv/config";
import { db } from "./lib/db.js";
const modelo = process.argv[2] ?? "tweet";
const b = { eyebrow: "", texto: "", itens: [] as string[], numero: "", foto: "nenhuma", destaque: "", alinhamento: "centro", tamanhoTitulo: "padrao", fundo: "claro", realce: "", prova: "" };
const slides = [
  { ...b, layout: "capa", eyebrow: "Agora", titulo: "Vender mais sem contratar vendedores", realce: "sem contratar", foto: "msh00367", elemento: "nenhum" },
  { ...b, layout: "afirmacao", eyebrow: "01 · O mercado", titulo: "A reposição vai quase dobrar", realce: "quase dobrar", texto: "E quem atende no braço não acompanha.", itens: ["2024: R$ 43 bi", "2032: R$ 60 bi", "2040: R$ 79 bi"], prova: "Fonte: McKinsey, 2026", elemento: "grafico" },
  { ...b, layout: "afirmacao", eyebrow: "02 · Hoje", titulo: "Tudo chega no WhatsApp", realce: "WhatsApp", itens: ["Tem pastilha de freio?", "Tem sim, qual o modelo?", "Qual o preço do amortecedor?"], elemento: "conversa" },
  { ...b, layout: "afirmacao", eyebrow: "03 · O agente", titulo: "A IA faz a cotação inteira", realce: "cotação inteira", itens: ["Confirma a peça", "Consulta o estoque", "Informa o preço", "Fecha o pedido"], elemento: "fluxo" },
  { ...b, layout: "afirmacao", eyebrow: "04 · A virada", titulo: "O vendedor só entra no fechamento", realce: "fechamento", fundo: "escuro", itens: ["horas no braço"], elemento: "relogio" },
  { ...b, layout: "afirmacao", eyebrow: "05 · Escala", titulo: "As vendas sobem, o time não", realce: "sobem", itens: ["Vendas", "Equipe"], elemento: "escala" },
  { ...b, layout: "afirmacao", eyebrow: "06 · Modelo antigo", titulo: "Mais vendas pedia mais gente", realce: "mais gente", numero: "4", itens: ["+ vendas"], elemento: "pessoas" },
  { ...b, layout: "comparacao", eyebrow: "07 · Antes e depois", titulo: "O que muda na rotina", realce: "muda", itens: ["Cotação em 2 horas", "Cotação em 2 minutos"], elemento: "comparacao" },
  { ...b, layout: "afirmacao", eyebrow: "08 · O que entra", titulo: "Três peças do agente", realce: "agente", itens: ["Estoque", "Preço", "Entrega"], elemento: "chips" },
  { ...b, layout: "cta", eyebrow: "", titulo: "Leia o artigo completo", realce: "completo", fundo: "escuro", elemento: "nenhum", destaque: "Leia na íntegra" },
];
await db.peca.update({ where: { id: "cmx9bhn5d0001v57djkzdadx7" }, data: { conteudo: { slides, modelo } } });
console.log("ok", modelo); process.exit(0);
