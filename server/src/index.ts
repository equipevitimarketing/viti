import "dotenv/config";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import helmet from "@fastify/helmet";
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
await app.register(rateLimit, { global: false });
await app.register(helmet, { contentSecurityPolicy: { directives: { "img-src": ["'self'", "data:"] } } });
await app.register(jwt, { secret: process.env.JWT_SECRET!, cookie: { cookieName: "sessao", signed: false } });

declare module "@fastify/jwt" {
  interface FastifyJWT { user: { id: string; nome: string; papel: Papel } }
}

type Papel = "root" | "admin" | "editor";
const NIVEL: Record<Papel, number> = { editor: 1, admin: 2, root: 3 };

// Confere o token e, a cada pedido, o usuário no banco: desativar ou trocar o papel vale na hora.
const exigeLogin = async (req: any, rep: any) => {
  try { await req.jwtVerify(); } catch { return rep.code(401).send({ erro: "Faça login" }); }
  const u = await db.usuario.findUnique({ where: { id: req.user.id } });
  if (!u || !u.ativo) { rep.clearCookie("sessao", { path: "/" }); return rep.code(401).send({ erro: "Acesso desativado" }); }
  req.user = { id: u.id, nome: u.nome, papel: u.papel as Papel };
};
const exige = (minimo: Papel) => [
  exigeLogin,
  async (req: any, rep: any) => {
    if (NIVEL[req.user.papel as Papel] < NIVEL[minimo]) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  },
];

// --- Sessão ---
app.post("/api/login", { config: { rateLimit: { max: 8, timeWindow: "15 minutes" } } }, async (req, rep) => {
  const { email, senha } = z.object({ email: z.string(), senha: z.string() }).parse(req.body);
  const u = await db.usuario.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senhaHash))) return rep.code(401).send({ erro: "E-mail ou senha incorretos" });
  await db.usuario.update({ where: { id: u.id }, data: { ultimoAcesso: new Date() } });
  const token = app.jwt.sign({ id: u.id, nome: u.nome, papel: u.papel as Papel }, { expiresIn: "14d" });
  rep.setCookie("sessao", token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 14 * 86400 });
  return { nome: u.nome };
});
app.post("/api/logout", async (_req, rep) => { rep.clearCookie("sessao", { path: "/" }); return { ok: true }; });
app.get("/api/eu", { preHandler: exigeLogin }, async (req) => ({ ...req.user, demo: modoDemo() }));

app.post("/api/eu/senha", { preHandler: exigeLogin, config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (req, rep) => {
  const { atual, nova } = z.object({ atual: z.string(), nova: z.string().min(10) }).parse(req.body);
  const u = await db.usuario.findUniqueOrThrow({ where: { id: req.user.id } });
  if (!(await bcrypt.compare(atual, u.senhaHash))) return rep.code(400).send({ erro: "Senha atual incorreta" });
  await db.usuario.update({ where: { id: u.id }, data: { senhaHash: await bcrypt.hash(nova, 12) } });
  return { ok: true };
});

// --- Usuários (root gerencia todos; admin só cria e gerencia editores) ---
const camposUsuario = { id: true, email: true, nome: true, papel: true, ativo: true, ultimoAcesso: true, criadoEm: true };
const podeGerir = (quem: Papel, alvo: Papel) => quem === "root" || (quem === "admin" && alvo === "editor");

app.get("/api/usuarios", { preHandler: exige("admin") }, async () =>
  db.usuario.findMany({ select: camposUsuario, orderBy: { criadoEm: "asc" } }),
);

app.post("/api/usuarios", { preHandler: exige("admin") }, async (req, rep) => {
  const d = z.object({ email: z.email(), nome: z.string().min(2), senha: z.string().min(10), papel: z.enum(["root", "admin", "editor"]) }).parse(req.body);
  if (!podeGerir(req.user.papel, d.papel)) return rep.code(403).send({ erro: "Seu perfil não pode criar esse tipo de usuário" });
  const existe = await db.usuario.findUnique({ where: { email: d.email.toLowerCase() } });
  if (existe) return rep.code(409).send({ erro: "Já existe um usuário com esse e-mail" });
  return db.usuario.create({
    data: { email: d.email.toLowerCase(), nome: d.nome, papel: d.papel, senhaHash: await bcrypt.hash(d.senha, 12) },
    select: camposUsuario,
  });
});

app.patch("/api/usuarios/:id", { preHandler: exige("admin") }, async (req, rep) => {
  const { id } = req.params as { id: string };
  const d = z.object({ papel: z.enum(["root", "admin", "editor"]).optional(), ativo: z.boolean().optional(), senha: z.string().min(10).optional(), nome: z.string().min(2).optional() }).parse(req.body);
  const alvo = await db.usuario.findUniqueOrThrow({ where: { id } });
  if (!podeGerir(req.user.papel, alvo.papel as Papel) || (d.papel && !podeGerir(req.user.papel, d.papel)))
    return rep.code(403).send({ erro: "Seu perfil não pode alterar esse usuário" });
  // Nunca deixar o sistema sem um root ativo.
  if (alvo.papel === "root" && (d.ativo === false || (d.papel && d.papel !== "root"))) {
    const roots = await db.usuario.count({ where: { papel: "root", ativo: true } });
    if (roots <= 1) return rep.code(409).send({ erro: "Precisa existir pelo menos um root ativo" });
  }
  return db.usuario.update({
    where: { id },
    data: { papel: d.papel, ativo: d.ativo, nome: d.nome, senhaHash: d.senha ? await bcrypt.hash(d.senha, 12) : undefined },
    select: camposUsuario,
  });
});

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

app.post("/api/pecas/:id/aprovar", { preHandler: exige("admin") }, async (req, rep) => {
  const { id } = req.params as { id: string };
  const peca = await db.peca.findUniqueOrThrow({ where: { id } });
  if (peca.status !== "pronta") return rep.code(409).send({ erro: "Só dá para aprovar uma peça pronta" });
  const nova = await db.peca.update({ where: { id }, data: { status: "aprovada" } });
  await atualizarStatusProducao(peca.producaoId);
  return nova;
});

app.post("/api/pecas/:id/desaprovar", { preHandler: exige("admin") }, async (req) => {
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
