import "dotenv/config";
import { Worker } from "bullmq";
import { db } from "./lib/db.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { conexao, filaGeracao, type TarefaGeracao } from "./lib/fila.js";
import { gerarEstruturado, modoDemo } from "./gerar/claude.js";
import { Artigo, Carrossel, Estrategia, Legenda } from "./gerar/esquemas.js";
import { pedidoEstrategia, pedidoPeca } from "./gerar/pedidos.js";
import { artigoDemo, carrosselDemo, estrategiaDemo, legendasDemo } from "./gerar/demo.js";

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rodarEstrategia(producaoId: string) {
  const p = await db.producao.findUniqueOrThrow({ where: { id: producaoId }, include: { pecas: true } });
  let estrategia: Estrategia;
  if (modoDemo()) {
    await pausa(1500);
    estrategia = estrategiaDemo;
  } else {
    estrategia = await gerarEstruturado(Estrategia, pedidoEstrategia(p));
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
  let conteudo: unknown;

  if (modoDemo()) {
    await pausa(1000 + Math.random() * 2500);
    conteudo =
      peca.tipo === "artigo" ? artigoDemo()
      : peca.tipo === "carrossel" ? carrosselDemo
      : legendasDemo[peca.rede ?? "instagram"];
  } else {
    const anterior = peca.pedidoAjuste ? peca.conteudo : undefined;
    const pedido = pedidoPeca(peca.tipo, peca.rede, p, estrategia, anterior, peca.pedidoAjuste);
    const esquema = peca.tipo === "artigo" ? Artigo : peca.tipo === "carrossel" ? Carrossel : Legenda;
    conteudo = await gerarEstruturado(esquema, pedido);
  }

  await db.peca.update({ where: { id: peca.id }, data: { conteudo: conteudo as object, status: "pronta" } });
  await atualizarStatusProducao(p.id);
}

const worker = new Worker<TarefaGeracao>(
  "geracao",
  async (job) => {
    if (job.data.etapa === "estrategia") return rodarEstrategia(job.data.producaoId);
    return rodarPeca(job.data.pecaId);
  },
  { connection: conexao, concurrency: 4 },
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
