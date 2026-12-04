import "dotenv/config";
import { Worker } from "bullmq";
import { db } from "./lib/db.js";
import { coreDb } from "@viti/core";
import { atualizarStatusProducao } from "./lib/status.js";
import { conexao, filaGeracao, type TarefaGeracao } from "./lib/fila.js";
import { gerarEstruturado, modoDemo } from "./gerar/claude.js";
import { Artigo, Carrossel, Estrategia, GuiaMarca, Legenda } from "./gerar/esquemas.js";
import { PEDIDO_GUIA, pedidoEstrategia, pedidoPeca, type Ajuste, type Cliente } from "./gerar/pedidos.js";
import { blocosDosMateriais, marcaParaGeracao } from "./lib/marca.js";
import { artigoDemo, carrosselDemo, estrategiaDemo, legendasDemo } from "./gerar/demo.js";

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function carregarCliente(empresaId: string) {
  const empresa = await coreDb.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  const marca = await marcaParaGeracao(empresaId);
  return { ...empresa, ...marca } as unknown as Cliente & { aprovacao: string };
}

async function rodarEstrategia(producaoId: string) {
  const p = await db.producao.findUniqueOrThrow({ where: { id: producaoId }, include: { pecas: true } });
  const cliente = await carregarCliente(p.empresaId);
  await db.producao.update({ where: { id: p.id }, data: { status: "gerando" } });
  let estrategia: Estrategia;
  if (modoDemo()) {
    await pausa(1500);
    estrategia = estrategiaDemo;
  } else {
    estrategia = await gerarEstruturado(Estrategia, pedidoEstrategia(cliente, p));
  }
  await db.producao.update({ where: { id: p.id }, data: { estrategia, titulo: estrategia.titulo } });
  for (const peca of p.pecas) {
    if (peca.tipo === "video") continue; // vídeo entra na fase 4 (precisa do bruto enviado)
    await filaGeracao.add("peca", { etapa: "peca", pecaId: peca.id });
  }
}

async function rodarPeca(pecaId: string) {
  const peca = await db.peca.update({ where: { id: pecaId }, data: { status: "gerando", erro: null } });
  const p = await db.producao.findUniqueOrThrow({ where: { id: peca.producaoId } });
  const estrategia = p.estrategia as Estrategia;
  const cliente = await carregarCliente(p.empresaId);
  let conteudo: unknown;

  if (modoDemo()) {
    await pausa(1000 + Math.random() * 2500);
    conteudo =
      peca.tipo === "artigo" ? artigoDemo()
      : peca.tipo === "carrossel" ? carrosselDemo
      : legendasDemo[peca.rede ?? "instagram"];
  } else {
    const ajustes = (peca.ajustes as Ajuste[] | null) ?? [];
    const pedido = pedidoPeca(peca.tipo, peca.rede, cliente, p, estrategia, peca.conteudo, ajustes, peca.refazer);
    const esquema = peca.tipo === "artigo" ? Artigo : peca.tipo === "carrossel" ? Carrossel : Legenda;
    conteudo = await gerarEstruturado(esquema, pedido);
  }

  // Cliente em "publicar direto" não revisa: a peça já sai aprovada.
  const status = cliente.aprovacao === "direto" ? "aprovada" : "pronta";
  await db.peca.update({ where: { id: peca.id }, data: { conteudo: conteudo as object, status } });
  await atualizarStatusProducao(p.id);
  console.log(`peça ${peca.id} (${peca.tipo}${peca.rede ? `/${peca.rede}` : ""}) v${peca.versao}${peca.refazer ? " refeita" : ""} pronta`);
}

// Lê todos os materiais de marca do cliente e salva o guia aprendido.
async function rodarMarca(empresaId: string) {
  await db.guiaMarca.upsert({ where: { empresaId }, create: { empresaId, status: "aprendendo" }, update: { status: "aprendendo", erro: null } });
  if (modoDemo()) throw new Error("O aprendizado precisa da chave do Claude no servidor.");
  const guia = await gerarEstruturado(GuiaMarca, await blocosDosMateriais(empresaId, PEDIDO_GUIA));
  await db.guiaMarca.update({ where: { empresaId }, data: { status: "pronto", guia } });
  console.log(`guia de marca de ${empresaId} pronto`);
}

const worker = new Worker<TarefaGeracao>(
  "geracao",
  async (job) => {
    console.log(`tarefa ${job.data.etapa} ${JSON.stringify(job.data)}`);
    if (job.data.etapa === "estrategia") return rodarEstrategia(job.data.producaoId);
    if (job.data.etapa === "marca") return rodarMarca(job.data.empresaId);
    return rodarPeca(job.data.pecaId);
  },
  { connection: conexao, concurrency: Number(process.env.GERACAO_CONCORRENCIA ?? 4) },
);

worker.on("failed", async (job, err) => {
  console.error("falhou", job?.data, err.message);
  if (!job) return;
  if (job.data.etapa === "peca") {
    const peca = await db.peca.update({ where: { id: job.data.pecaId }, data: { status: "erro", erro: err.message } });
    await atualizarStatusProducao(peca.producaoId);
  } else if (job.data.etapa === "marca") {
    await db.guiaMarca.update({ where: { empresaId: job.data.empresaId }, data: { status: "erro", erro: err.message } }).catch(() => {});
  } else {
    await db.producao.update({ where: { id: job.data.producaoId }, data: { status: "erro" } });
  }
});

console.log(`Worker de geração no ar (${modoDemo() ? "modo demonstração" : "Claude"})`);
