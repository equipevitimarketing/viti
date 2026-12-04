// Teste manual na VPS: gera um carrossel com a IA para uma produção existente, sem salvar nada.
// Uso: npx tsx src/testar-carrossel.ts <producaoId> "pedido de ajuste opcional"
import "dotenv/config";
import { db } from "./lib/db.js";
import { coreDb } from "@viti/core";
import { gerarEstruturado } from "./gerar/claude.js";
import { Carrossel, type Estrategia } from "./gerar/esquemas.js";
import { pedidoPeca, type Cliente } from "./gerar/pedidos.js";
import { marcaParaGeracao } from "./lib/marca.js";

const [producaoId, pedido] = process.argv.slice(2);
const p = await db.producao.findUniqueOrThrow({ where: { id: producaoId }, include: { pecas: true } });
const empresa = await coreDb.empresa.findUniqueOrThrow({ where: { id: p.empresaId } });
const cliente = { ...empresa, ...(await marcaParaGeracao(p.empresaId)) } as unknown as Cliente;
const atual = p.pecas.find((x) => x.tipo === "carrossel");
const ajustes = pedido ? [{ versao: 2, pedido, modo: "ajuste" as const, em: new Date().toISOString() }] : [];
const r = await gerarEstruturado(Carrossel, pedidoPeca("carrossel", "instagram", cliente, p, p.estrategia as Estrategia, atual?.conteudo, ajustes));
for (const s of r.slides) console.log(`${s.layout} | ${s.alinhamento} | ${s.fundo} | ${s.tamanhoTitulo} | foto=${s.foto} | ${s.titulo} | destaque=${s.destaque ? "sim" : "não"} | texto=${s.texto.split(/\s+/).filter(Boolean).length} palavras`);
process.exit(0);
