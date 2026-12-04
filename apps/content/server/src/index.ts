import "dotenv/config";
import Fastify, { type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import fstatic from "@fastify/static";
import multipart from "@fastify/multipart";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import mammoth from "mammoth";
import { z } from "zod/v4";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registrarContas, exigeLogin, coreDb, escopoEmpresa, podeAcessarEmpresa, podeAprovar, ehEquipe, type Sessao } from "@viti/core";
import { IMAGENS, LIMITE_ARQUIVO, LIMITE_IMAGEM, PAPEIS, pastaMarca } from "./lib/marca.js";
import type { Ajuste } from "./gerar/pedidos.js";
import type { GuiaMarca } from "./gerar/esquemas.js";
import { db } from "./lib/db.js";
import { filaGeracao } from "./lib/fila.js";
import { FORMATOS, pecasParaFormatos, type Formatos } from "./lib/formatos.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { modoDemo } from "./gerar/claude.js";

const app = Fastify({ logger: { level: "info" }, trustProxy: true });
await app.register(helmet, { contentSecurityPolicy: { directives: { "img-src": ["'self'", "data:"] } } });
await app.register(multipart, { limits: { fileSize: LIMITE_ARQUIVO, files: 10 } });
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
  return { ...p, empresa, podeAprovar: podeAprovar(req.user, p.empresaId), marca: await marcaVisual(p.empresaId) };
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

// Pedido de ajuste ou "refazer do zero": guarda o histórico e põe a peça de volta na fila.
async function novaVersao(pecaId: string, versao: number, historico: unknown, pedido: string, modo: Ajuste["modo"]) {
  const ajustes = [...((historico as Ajuste[] | null) ?? []), { versao: versao + 1, pedido, modo, em: new Date().toISOString() }];
  const nova = await db.peca.update({
    where: { id: pecaId },
    data: { status: "na_fila", pedidoAjuste: pedido || null, versao: versao + 1, refazer: modo === "refazer", ajustes },
  });
  await atualizarStatusProducao(nova.producaoId);
  await filaGeracao.add("peca", { etapa: "peca", pecaId });
  return nova;
}

app.post("/api/pecas/:id/ajuste", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (peca.status === "aprovada" || peca.status === "publicada") return rep.code(409).send({ erro: "Reabra a peça antes de pedir ajuste" });
  const { pedido } = z.object({ pedido: z.string().trim().min(3) }).parse(req.body);
  return novaVersao(peca.id, peca.versao, peca.ajustes, pedido, "ajuste");
});

// Descarta a peça atual e gera outra do zero, seguindo os comandos (opcionais).
app.post("/api/pecas/:id/refazer", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (peca.status === "publicada") return rep.code(409).send({ erro: "Peça já publicada" });
  if (peca.status === "aprovada" && !podeAprovar(req.user, peca.producao.empresaId))
    return rep.code(403).send({ erro: "Só quem aprova pode refazer uma peça aprovada" });
  const { comandos } = z.object({ comandos: z.string().trim().default("") }).parse(req.body ?? {});
  return novaVersao(peca.id, peca.versao, peca.ajustes, comandos, "refazer");
});

// --- Identidade da marca do cliente ---
// Vê: quem acessa o cliente. Altera: equipe Viti ou dono do cliente.
const podeEditarMarca = (s: Sessao, empresaId: string) =>
  ehEquipe(s) || (s.papel === "cliente" && s.papelEmpresa === "dono" && s.empresaId === empresaId);

async function marcaVisual(empresaId: string) {
  const [guia, logo] = await Promise.all([
    db.guiaMarca.findUnique({ where: { empresaId } }),
    db.materialMarca.findFirst({ where: { empresaId, papel: "logo" }, orderBy: { criadoEm: "desc" } }),
  ]);
  const g = guia?.status === "pronto" ? (guia.guia as GuiaMarca) : null;
  const cor = g && /^#[0-9a-f]{6}$/i.test(g.corDestaque) ? g.corDestaque : null;
  return { cor, logo: logo ? `/api/marca/materiais/${logo.id}/arquivo` : null };
}

const TIPOS_ACEITOS: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain", ".md": "text/markdown",
};

app.get("/api/marca/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
  const [materiais, guia] = await Promise.all([
    db.materialMarca.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" }, select: { id: true, papel: true, nome: true, mime: true, tamanho: true, criadoEm: true, caminho: true } }),
    db.guiaMarca.findUnique({ where: { empresaId } }),
  ]);
  return {
    podeEditar: podeEditarMarca(req.user, empresaId),
    materiais: materiais.map(({ caminho, ...m }) => ({ ...m, arquivo: caminho ? `/api/marca/materiais/${m.id}/arquivo` : null })),
    guia,
  };
});

app.post("/api/marca/:empresaId/arquivos", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const papelOk = z.enum(PAPEIS).safeParse((req.query as { papel?: string }).papel);
  if (!papelOk.success) return rep.code(400).send({ erro: "Escolha o tipo do material" });
  const papel = papelOk.data;
  const pasta = pastaMarca(empresaId);
  await mkdir(pasta, { recursive: true });
  const salvos = [];
  for await (const parte of req.files()) {
    const ext = path.extname(parte.filename).toLowerCase();
    const mime = TIPOS_ACEITOS[ext];
    const dados = await parte.toBuffer();
    if (!mime) return rep.code(400).send({ erro: `Formato não aceito: ${parte.filename}. Use PDF, DOCX, TXT, PNG, JPG ou WEBP.` });
    if (IMAGENS.includes(mime) && dados.length > LIMITE_IMAGEM) return rep.code(400).send({ erro: `${parte.filename} passa de 5 MB. Reduza a imagem e envie de novo.` });
    const nome = parte.filename.slice(0, 180);
    if (mime.startsWith("text/") || ext === ".docx") {
      // Texto e Word viram texto puro: é o que o Claude lê.
      const texto = ext === ".docx" ? (await mammoth.extractRawText({ buffer: dados })).value : dados.toString("utf8");
      salvos.push(await db.materialMarca.create({ data: { empresaId, papel, nome, mime, tamanho: dados.length, texto } }));
    } else {
      const caminho = `${randomUUID()}${ext}`;
      await writeFile(path.join(pasta, caminho), dados);
      salvos.push(await db.materialMarca.create({ data: { empresaId, papel, nome, mime, tamanho: dados.length, caminho } }));
    }
  }
  return { enviados: salvos.length };
});

app.post("/api/marca/:empresaId/textos", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const d = z.object({ nome: z.string().trim().min(2).max(180), texto: z.string().trim().min(10).max(200_000) }).parse(req.body);
  return db.materialMarca.create({ data: { empresaId, papel: "texto", nome: d.nome, tamanho: d.texto.length, texto: d.texto } });
});

async function materialDoPedido(req: FastifyRequest) {
  const m = await db.materialMarca.findUnique({ where: { id: (req.params as { id: string }).id } });
  return m && podeAcessarEmpresa(req.user, m.empresaId) ? m : null;
}

app.get("/api/marca/materiais/:id/arquivo", { preHandler: exigeLogin }, async (req, rep) => {
  const m = await materialDoPedido(req);
  if (!m?.caminho) return rep.code(404).send({ erro: "Arquivo não encontrado" });
  rep.header("Content-Type", m.mime).header("Cache-Control", "private, max-age=86400");
  return rep.send(createReadStream(path.join(pastaMarca(m.empresaId), m.caminho)));
});

app.delete("/api/marca/materiais/:id", { preHandler: exigeLogin }, async (req, rep) => {
  const m = await materialDoPedido(req);
  if (!m) return rep.code(404).send({ erro: "Material não encontrado" });
  if (!podeEditarMarca(req.user, m.empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  await db.materialMarca.delete({ where: { id: m.id } });
  if (m.caminho) await unlink(path.join(pastaMarca(m.empresaId), m.caminho)).catch(() => {});
  return { ok: true };
});

app.post("/api/marca/:empresaId/aprender", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  if (!(await db.materialMarca.count({ where: { empresaId } }))) return rep.code(400).send({ erro: "Envie pelo menos um material antes" });
  const guia = await db.guiaMarca.upsert({ where: { empresaId }, create: { empresaId, status: "aprendendo" }, update: { status: "aprendendo", erro: null } });
  await filaGeracao.add("marca", { etapa: "marca", empresaId });
  return guia;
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
