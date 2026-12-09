// Interromper uma peça em produção (ex.: "Refazer" clicado sem querer).
// Cada envio para a fila leva um código (Peca.tarefa). Interromper tira a tarefa da fila, apaga o código e
// devolve a peça como estava antes (Peca.anterior). Um trabalho que já tinha começado segue até o próximo
// ponto de gravação e para ali, sem gravar nada, porque o código dele não é mais o da peça.
import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { Prisma } from "../generated/prisma/client.js";
import { filaGeracao, filaVideo } from "./fila.js";
import { atualizarStatusProducao } from "./status.js";

export const EM_ANDAMENTO = ["na_fila", "gerando"];

type PecaBase = { id: string; versao: number; status: string; conteudo: unknown; pedidoAjuste: string | null; refazer: boolean; ajustes: unknown; erro: string | null; anterior?: unknown; tarefa?: string | null };
export type Anterior = { versao: number; status: string; conteudo: unknown; pedidoAjuste: string | null; refazer: boolean; ajustes: unknown; erro: string | null };

// Como a peça está agora, para voltar a ela. Se já está em produção, guarda o retrato de antes (não o meio do caminho).
export function retrato(peca: PecaBase): Anterior | null {
  if (EM_ANDAMENTO.includes(peca.status)) return (peca.anterior as Anterior | null) ?? null;
  if (peca.conteudo == null) return null;
  const { versao, status, conteudo, pedidoAjuste, refazer, ajustes, erro } = peca;
  return { versao, status, conteudo, pedidoAjuste, refazer, ajustes, erro };
}

export const novaTarefa = () => randomUUID();

// O trabalho ainda vale? Com código: só se for o código atual da peça. Sem código (tarefa antiga, de antes desta
// versão): só se ninguém interrompeu, ou seja, a peça segue em produção e sem código novo.
export function condicaoTarefa(pecaId: string, tarefa?: string | null): Prisma.PecaWhereInput {
  return tarefa ? { id: pecaId, tarefa } : { id: pecaId, tarefa: null, status: { in: EM_ANDAMENTO } };
}
export async function tarefaValida(pecaId: string, tarefa?: string | null) {
  return (await db.peca.count({ where: condicaoTarefa(pecaId, tarefa) })) > 0;
}

export class Interrompida extends Error {
  constructor() { super("Produção interrompida"); this.name = "Interrompida"; }
}

// Põe a peça na fila de texto com um código novo.
export async function enfileirarPeca(pecaId: string, tarefa = novaTarefa()) {
  await db.peca.update({ where: { id: pecaId }, data: { tarefa } });
  await filaGeracao.add("peca", { etapa: "peca", pecaId, tarefa }, { jobId: `peca-${pecaId}-${tarefa}`, removeOnComplete: true, removeOnFail: true });
  return tarefa;
}

// Tira da fila tudo o que ainda não começou desta peça (texto e montagem de vídeo).
async function tirarDaFila(pecaId: string) {
  let tiradas = 0;
  for (const fila of [filaGeracao, filaVideo] as const) {
    const jobs = await fila.getJobs(["waiting", "delayed", "prioritized", "waiting-children"]);
    for (const job of jobs) {
      if ((job?.data as { pecaId?: string } | undefined)?.pecaId !== pecaId) continue;
      await job.remove().then(() => tiradas++).catch(() => {}); // já começou: o próprio trabalho para sozinho
    }
  }
  return tiradas;
}

export const MSG_INTERROMPIDA = "Produção interrompida. Use Tentar de novo ou Refazer quando quiser gerar outra vez.";

// Para a produção da peça e devolve a versão anterior. Sem versão anterior (primeira vez), a peça fica parada com aviso.
export async function interromperPeca(peca: PecaBase & { producaoId: string }) {
  await tirarDaFila(peca.id);
  const antes = peca.anterior as Anterior | null;
  let data: Prisma.PecaUpdateInput;
  if (antes) {
    data = {
      versao: antes.versao, status: antes.status, conteudo: (antes.conteudo ?? Prisma.DbNull) as Prisma.InputJsonValue,
      pedidoAjuste: antes.pedidoAjuste, refazer: antes.refazer, ajustes: (antes.ajustes ?? Prisma.DbNull) as Prisma.InputJsonValue, erro: antes.erro,
    };
  } else {
    const c = peca.conteudo as { render?: Record<string, unknown> } | null;
    // vídeo com roteiro já escrito: a montagem fica parada e os botões voltam
    const conteudo = c?.render ? { ...c, render: { ...c.render, status: "erro", etapa: "Interrompido", erro: MSG_INTERROMPIDA, progresso: undefined } } : c;
    data = { status: "erro", erro: MSG_INTERROMPIDA, ...(conteudo ? { conteudo: conteudo as Prisma.InputJsonValue } : {}) };
  }
  // só interrompe se ainda estiver em produção (evita desfazer algo que acabou de ficar pronto)
  const r = await db.peca.updateMany({ where: { id: peca.id, status: { in: EM_ANDAMENTO } }, data: { ...(data as object), tarefa: null, anterior: Prisma.DbNull } });
  await atualizarStatusProducao(peca.producaoId);
  return { interrompida: r.count > 0, voltou: !!antes };
}
