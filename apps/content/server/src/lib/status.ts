import { db } from "./db.js";

// Produção vai para revisão quando todas as peças de texto/imagem terminaram.
export async function atualizarStatusProducao(producaoId: string) {
  const pecas = await db.peca.findMany({ where: { producaoId, tipo: { not: "video" } } });
  const todas = (s: string[]) => pecas.every((x) => s.includes(x.status));
  const status = todas(["aprovada", "publicada"]) ? "aprovada" : todas(["pronta", "aprovada", "publicada", "erro"]) ? "revisao" : "gerando";
  await db.producao.update({ where: { id: producaoId }, data: { status } });
}
