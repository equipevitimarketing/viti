import { Queue } from "bullmq";
import { Redis as IORedis } from "ioredis";

export const conexao = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

// Uma tarefa por peça. "estrategia" roda primeiro e enfileira as outras.
export type TarefaGeracao =
  | { etapa: "estrategia"; producaoId: string }
  | { etapa: "peca"; pecaId: string; tarefa?: string }
  | { etapa: "marca"; empresaId: string };

export const filaGeracao = new Queue<TarefaGeracao>("geracao", { connection: conexao });

// Montagem de vídeo (voz e clone no HeyGen, print da fonte, render): fila própria, um por vez no container de render.
export type TarefaVideo = { pecaId: string; versao: number; tarefa?: string };
export const filaVideo = new Queue<TarefaVideo>("video", { connection: conexao });
