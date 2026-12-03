import "dotenv/config";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import fstatic from "@fastify/static";
import bcrypt from "bcryptjs";
import { z } from "zod/v4";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { db } from "./lib/db.js";
import { filaGeracao } from "./lib/fila.js";
import { FORMATOS, pecasParaFormatos, type Formatos } from "./lib/formatos.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { modoDemo } from "./gerar/claude.js";

const app = Fastify({ logger: { level: "info" } });
await app.register(cookie);
await app.register(jwt, { secret: process.env.JWT_SECRET!, cookie: { cookieName: "sessao", signed: false } });

declare module "@fastify/jwt" {
  interface FastifyJWT { user: { id: string; nome: string } }
}

const exigeLogin = async (req: any, rep: any) => {
  try { await req.jwtVerify(); } catch { return rep.code(401).send({ erro: "Faça login" }); }
};

// --- Sessão ---
app.post("/api/login", async (req, rep) => {
  const { email, senha } = z.object({ email: z.string(), senha: z.string() }).parse(req.body);
  const u = await db.usuario.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!u || !(await bcrypt.compare(senha, u.senhaHash))) return rep.code(401).send({ erro: "E-mail ou senha incorretos" });
  const token = app.jwt.sign({ id: u.id, nome: u.nome }, { expiresIn: "14d" });
  rep.setCookie("sessao", token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 14 * 86400 });
  return { nome: u.nome };
});
app.post("/api/logout", async (_req, rep) => { rep.clearCookie("sessao", { path: "/" }); return { ok: true }; });
app.get("/api/eu", { preHandler: exigeLogin }, async (req) => ({ ...req.user, demo: modoDemo() }));

// --- Produções ---
app.get("/api/formatos", { preHandler: exigeLogin }, async () => FORMATOS);

const NovaProducao = z.object({
  tema: z.string().min(3),
  publico: z.string().min(3),
  cta: z.string().min(2),
  material: z.string().default(""),
  formatos: z.record(z.string(), z.array(z.string())),
});

app.post("/api/producoes", { preHandler: exigeLogin }, async (req, rep) => {
  const dados = NovaProducao.parse(req.body);
  const pecas = pecasParaFormatos(dados.formatos as Formatos);
  if (pecas.length === 0) return rep.code(400).send({ erro: "Escolha pelo menos um formato" });
  const producao = await db.producao.create({
    data: {
      ...dados,
      usuarioId: req.user.id,
      pecas: { create: pecas.map((p) => ({ ...p, status: p.tipo === "video" ? "aguardando_video" : "na_fila" })) },
    },
  });
  await filaGeracao.add("estrategia", { etapa: "estrategia", producaoId: producao.id });
  return { id: producao.id };
});

app.get("/api/producoes", { preHandler: exigeLogin }, async () =>
  db.producao.findMany({
    orderBy: { criadoEm: "desc" },
    take: 100,
    select: { id: true, titulo: true, tema: true, status: true, criadoEm: true, formatos: true, _count: { select: { pecas: true } } },
  }),
);

app.get("/api/producoes/:id", { preHandler: exigeLogin }, async (req, rep) => {
  const { id } = req.params as { id: string };
  const p = await db.producao.findUnique({ where: { id }, include: { pecas: { orderBy: { criadoEm: "asc" } } } });
  return p ?? rep.code(404).send({ erro: "Produção não encontrada" });
});

// --- Revisão de peças ---
app.patch("/api/pecas/:id", { preHandler: exigeLogin }, async (req) => {
  const { id } = req.params as { id: string };
  const { conteudo } = z.object({ conteudo: z.any() }).parse(req.body);
  return db.peca.update({ where: { id }, data: { conteudo } });
});

app.post("/api/pecas/:id/aprovar", { preHandler: exigeLogin }, async (req, rep) => {
  const { id } = req.params as { id: string };
  const peca = await db.peca.findUniqueOrThrow({ where: { id } });
  if (peca.status !== "pronta") return rep.code(409).send({ erro: "Só dá para aprovar uma peça pronta" });
  const nova = await db.peca.update({ where: { id }, data: { status: "aprovada" } });
  await atualizarStatusProducao(peca.producaoId);
  return nova;
});

app.post("/api/pecas/:id/desaprovar", { preHandler: exigeLogin }, async (req) => {
  const { id } = req.params as { id: string };
  const nova = await db.peca.update({ where: { id }, data: { status: "pronta" } });
  await atualizarStatusProducao(nova.producaoId);
  return nova;
});

app.post("/api/pecas/:id/ajuste", { preHandler: exigeLogin }, async (req) => {
  const { id } = req.params as { id: string };
  const { pedido } = z.object({ pedido: z.string().min(3) }).parse(req.body);
  const atual = await db.peca.findUniqueOrThrow({ where: { id } });
  const nova = await db.peca.update({
    where: { id },
    data: { status: "na_fila", pedidoAjuste: pedido, versao: atual.versao + 1 },
  });
  await atualizarStatusProducao(atual.producaoId);
  await filaGeracao.add("peca", { etapa: "peca", pecaId: id });
  return nova;
});

// --- Painel (build do React) ---
const aqui = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(aqui, "../../web/dist");
if (existsSync(web)) {
  await app.register(fstatic, { root: web });
  app.setNotFoundHandler((req, rep) => (req.url.startsWith("/api") ? rep.code(404).send({ erro: "Não encontrado" }) : rep.sendFile("index.html")));
}

await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
