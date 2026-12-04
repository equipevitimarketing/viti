import "dotenv/config";
import { Worker } from "bullmq";
import { db } from "./lib/db.js";
import { coreDb } from "@viti/core";
import { atualizarStatusProducao } from "./lib/status.js";
import { conexao, filaGeracao, type TarefaGeracao } from "./lib/fila.js";
import { gerarEstruturado, modoDemo } from "./gerar/claude.js";
import { Artigo, Carrossel, Estrategia, Legenda } from "./gerar/esquemas.js";
import { pedidoEstrategia, pedidoPeca, type Cliente } from "./gerar/pedidos.js";
import { artigoDemo, carrosselDemo, estrategiaDemo, legendasDemo } from "./gerar/demo.js";

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

const carregarCliente = async (empresaId: string) =>
  (await coreDb.empresa.findUniqueOrThrow({ where: { id: empresaId } })) as unknown as Cliente & { aprovacao: string };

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
    const anterior = peca.pedidoAjuste ? peca.conteudo : undefined;
    const pedido = pedidoPeca(peca.tipo, peca.rede, cliente, p, estrategia, anterior, peca.pedidoAjuste);
    const esquema = peca.tipo === "artigo" ? Artigo : peca.tipo === "carrossel" ? Carrossel : Legenda;
    conteudo = await gerarEstruturado(esquema, pedido);
  }

  // Cliente em "publicar direto" não revisa: a peça já sai aprovada.
  const status = cliente.aprovacao === "direto" ? "aprovada" : "pronta";
  await db.peca.update({ where: { id: peca.id }, data: { conteudo: conteudo as object, status } });
  await atualizarStatusProducao(p.id);
}

const worker = new Worker<TarefaGeracao>(
  "geracao",
  async (job) => {
    if (job.data.etapa === "estrategia") return rodarEstrategia(job.data.producaoId);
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
  } else {
    await db.producao.update({ where: { id: job.data.producaoId }, data: { status: "erro" } });
  }
});

console.log(`Worker de geração no ar (${modoDemo() ? "modo demonstração" : "Claude"})`);
