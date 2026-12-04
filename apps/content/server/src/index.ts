import "dotenv/config";
import Fastify, { type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import fstatic from "@fastify/static";
import { z } from "zod/v4";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registrarContas, exigeLogin, coreDb, escopoEmpresa, podeAcessarEmpresa, podeAprovar, ehEquipe } from "@viti/core";
import { db } from "./lib/db.js";
import { filaGeracao } from "./lib/fila.js";
import { FORMATOS, pecasParaFormatos, type Formatos } from "./lib/formatos.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { modoDemo } from "./gerar/claude.js";

const app = Fastify({ logger: { level: "info" }, trustProxy: true });
await app.register(helmet, { contentSecurityPolicy: { directives: { "img-src": ["'self'", "data:"] } } });
await registrarContas(app, { extrasEu: () => ({ demo: modoDemo(), sistema: "content" }) });

// Busca a produção já checando se quem pede pode ver esse cliente. Sem acesso = 404, para não revelar que existe.
async function producaoDoPedido(req: FastifyRequest, id: string) {
  const p = await db.producao.findUnique({ where: { id }, include: { pecas: { orderBy: { criadoEm: "asc" } } } });
  return p && podeAcessarEmpresa(req.user, p.empresaId) ? p : null;
}
async function pecaDoPedido(req: FastifyRequest, id: string) {
  const peca = await db.peca.findUnique({ where: { id }, include: { producao: true } });
  return peca && podeAcessarEmpresa(req.user, peca.producao.empresaId) ? peca : null;
}

app.get("/api/formatos", { preHandler: exigeLogin }, async () => FORMATOS);

// --- Produções ---
const NovaProducao = z.object({
  empresaId: z.string().optional(),
  tema: z.string().min(3),
  publico: z.string().min(3),
  cta: z.string().min(2),
  material: z.string().default(""),
  formatos: z.record(z.string(), z.array(z.string())),
  agendadaPara: z.iso.datetime({ offset: true }).optional(),
  respostaEmAudio: z.boolean().default(false),
});

app.post("/api/producoes", { preHandler: exigeLogin }, async (req, rep) => {
  const dados = NovaProducao.parse(req.body);
  const empresaId = ehEquipe(req.user) ? dados.empresaId : req.user.empresaId;
  if (!empresaId) return rep.code(400).send({ erro: "Escolha o cliente" });
  const empresa = await coreDb.empresa.findUnique({ where: { id: empresaId } });
  if (!empresa || !empresa.ativa) return rep.code(400).send({ erro: "Cliente inválido" });

  const pecas = pecasParaFormatos(dados.formatos as Formatos);
  if (pecas.length === 0) return rep.code(400).send({ erro: "Escolha pelo menos um formato" });

  const quando = dados.agendadaPara ? new Date(dados.agendadaPara) : null;
  const atraso = quando ? Math.max(0, quando.getTime() - Date.now()) : 0;
  const { empresaId: _, agendadaPara: __, ...respostas } = dados;
  const producao = await db.producao.create({
    data: {
      ...respostas,
      empresaId,
      criadoPorId: req.user.id,
      agendadaPara: quando,
      status: atraso > 0 ? "agendada" : "gerando",
      pecas: { create: pecas.map((p) => ({ ...p, status: p.tipo === "video" ? "aguardando_video" : "na_fila" })) },
    },
  });
  await filaGeracao.add("estrategia", { etapa: "estrategia", producaoId: producao.id }, { delay: atraso, jobId: `estrategia-${producao.id}` });
  return { id: producao.id };
});

app.get("/api/producoes", { preHandler: exigeLogin }, async (req) => {
  const { empresaId, de, ate } = req.query as { empresaId?: string; de?: string; ate?: string };
  // Cronograma: de/ate filtram pela data da produção (agendada ou, sem agenda, a de criação).
  const periodo = de && ate ? (() => {
    const ini = new Date(de), fim = new Date(ate);
    return { OR: [{ agendadaPara: { gte: ini, lt: fim } }, { agendadaPara: null, criadoEm: { gte: ini, lt: fim } }] };
  })() : {};
  const lista = await db.producao.findMany({
    where: { ...escopoEmpresa(req.user, empresaId), ...periodo },
    orderBy: { criadoEm: "desc" },
    take: 200,
    select: { id: true, titulo: true, tema: true, publico: true, status: true, criadoEm: true, agendadaPara: true, formatos: true, empresaId: true, pecas: { select: { id: true, tipo: true, rede: true, status: true } } },
  });
  const empresas = await coreDb.empresa.findMany({ where: { id: { in: [...new Set(lista.map((p) => p.empresaId))] } }, select: { id: true, nome: true } });
  const nome = Object.fromEntries(empresas.map((e) => [e.id, e.nome]));
  return lista.map((p) => ({ ...p, empresaNome: nome[p.empresaId] ?? "" }));
});

app.get("/api/producoes/:id", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  const empresa = await coreDb.empresa.findUnique({ where: { id: p.empresaId }, select: { id: true, nome: true, aprovacao: true } });
  return { ...p, empresa, podeAprovar: podeAprovar(req.user, p.empresaId) };
});

// --- Revisão de peças ---
app.patch("/api/pecas/:id", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (peca.status === "aprovada" || peca.status === "publicada") return rep.code(409).send({ erro: "Reabra a peça antes de editar" });
  const { conteudo } = z.object({ conteudo: z.any() }).parse(req.body);
  return db.peca.update({ where: { id: peca.id }, data: { conteudo } });
});

app.post("/api/pecas/:id/aprovar", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (!podeAprovar(req.user, peca.producao.empresaId)) return rep.code(403).send({ erro: "Seu perfil não aprova peças" });
  if (peca.status !== "pronta") return rep.code(409).send({ erro: "Só dá para aprovar uma peça pronta" });
  const nova = await db.peca.update({ where: { id: peca.id }, data: { status: "aprovada" } });
  await atualizarStatusProducao(peca.producaoId);
  return nova;
});

app.post("/api/pecas/:id/desaprovar", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (!podeAprovar(req.user, peca.producao.empresaId)) return rep.code(403).send({ erro: "Seu perfil não aprova peças" });
  const nova = await db.peca.update({ where: { id: peca.id }, data: { status: "pronta" } });
  await atualizarStatusProducao(peca.producaoId);
  return nova;
});

app.post("/api/pecas/:id/ajuste", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  const { pedido } = z.object({ pedido: z.string().min(3) }).parse(req.body);
  const nova = await db.peca.update({ where: { id: peca.id }, data: { status: "na_fila", pedidoAjuste: pedido, versao: peca.versao + 1 } });
  await atualizarStatusProducao(peca.producaoId);
  await filaGeracao.add("peca", { etapa: "peca", pecaId: peca.id });
  return nova;
});

// --- Painel (build do React) ---
const aqui = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(aqui, "../../web/dist");
if (existsSync(web)) {
  await app.register(fstatic, { root: web });
  // Só rotas da tela (GET, sem extensão, fora de /api e de pontos ocultos) caem no index.html; o resto é 404.
  app.setNotFoundHandler((req, rep) => {
    const caminho = req.url.split("?")[0];
    const ehTela = req.method === "GET" && !caminho.startsWith("/api") && !/\/\.|\.[a-z0-9]+$/i.test(caminho);
    return ehTela ? rep.sendFile("index.html") : rep.code(404).send({ erro: "Não encontrado" });
  });
}

await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
