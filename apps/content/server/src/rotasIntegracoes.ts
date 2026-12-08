// Central de integrações: estado de cada plataforma da empresa e o que isso libera na produção.
import type { FastifyInstance } from "fastify";
import { exigeLogin, podeAcessarEmpresa, type Sessao } from "@viti/core";
import { db } from "./lib/db.js";
import { provedorPronto, type Provedor } from "./lib/redes.js";
import { credencialDaEmpresa } from "./video/credencial.js";
import { ehRoot } from "./lib/sigilo.js";
import { liberacoes, montarIntegracoes } from "./lib/integracoes.js";

export async function integracoesDaEmpresa(empresaId: string, root: boolean) {
  const [contas, cfg] = await Promise.all([
    db.redeConta.findMany({ where: { empresaId } }),
    db.configIA.findUnique({ where: { empresaId } }),
  ]);
  // Só a conexão de vídeo da própria empresa conta (nunca a de outra, nem a da Viti para um cliente).
  const contaVideo = cfg ? !!(await credencialDaEmpresa(empresaId, cfg)).chave : false;
  const lista = montarIntegracoes({
    contas: contas.map((r) => ({ rede: r.rede, status: r.status, dados: r.dados, conectadoEm: r.conectadoEm, expiraEm: r.expiraEm, perfil: r.perfil, temToken: !!r.tokenCifrado })),
    video: cfg ? { avatarId: cfg.heygenAvatarId, avatarNome: cfg.heygenAvatarNome, vozId: cfg.heygenVozId, vozNome: cfg.heygenVozNome, contaPronta: contaVideo } : null,
    provedorPronto: (p) => provedorPronto(p as Provedor),
    root,
  });
  return { integracoes: lista, libera: liberacoes(lista) };
}

export function registrarIntegracoes(app: FastifyInstance, deps: { podeEditarMarca: (s: Sessao, empresaId: string) => boolean }) {
  // Cada empresa só enxerga as próprias integrações; outra empresa recebe 404, como se não existisse.
  app.get("/api/integracoes/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    return { podeEditar: deps.podeEditarMarca(req.user, empresaId), ...(await integracoesDaEmpresa(empresaId, ehRoot(req.user))) };
  });
}
