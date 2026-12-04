import { Queue } from "bullmq";
import { Redis as IORedis } from "ioredis";

export const conexao = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

// Uma tarefa por peça. "estrategia" roda primeiro e enfileira as outras.
export type TarefaGeracao =
  | { etapa: "estrategia"; producaoId: string }
  | { etapa: "peca"; pecaId: string }
  | { etapa: "marca"; empresaId: string };

export const filaGeracao = new Queue<TarefaGeracao>("geracao", { connection: conexao });
