// Viti Contas: login único da Viti. Cada sistema (content, dashboard, adm) registra este plugin
// com o mesmo JWT_SECRET e COOKIE_DOMAIN=.vitimarketing.com.br, e a sessão vale em todos.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import bcrypt from "bcryptjs";
import { z } from "zod/v4";
import { coreDb } from "./db.js";
import { ehEquipe, temNivel, type Papel, type PapelEmpresa, type Sessao } from "./perfis.js";

declare module "@fastify/jwt" {
  interface FastifyJWT { payload: { id: string }; user: Sessao }
}

const COOKIE = "viti_sessao";
const opcoesCookie = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: process.env.NODE_ENV === "production",
  domain: process.env.COOKIE_DOMAIN || undefined,
});

export type Guarda = (req: FastifyRequest, rep: FastifyReply) => Promise<unknown>;

// Confere o token e relê o usuário a cada pedido: desativar ou trocar o perfil vale na hora.
export const exigeLogin: Guarda = async (req, rep) => {
  try { await req.jwtVerify(); } catch { return rep.code(401).send({ erro: "Faça login" }); }
  const u = await coreDb.usuario.findUnique({ where: { id: (req.user as any).id }, include: { empresa: true } });
  if (!u || !u.ativo || (u.empresa && !u.empresa.ativa)) {
    rep.clearCookie(COOKIE, opcoesCookie());
    return rep.code(401).send({ erro: "Acesso desativado" });
  }
  req.user = { id: u.id, nome: u.nome, papel: u.papel as Papel, empresaId: u.empresaId, papelEmpresa: u.papelEmpresa as PapelEmpresa | null };
};

export const exige = (minimo: Papel): Guarda[] => [
  exigeLogin,
  async (req, rep) => { if (!temNivel(req.user, minimo)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" }); },
];

const Linha = z.object({
  tom: z.string().default(""),
  publico: z.string().default(""),
  pilares: z.array(z.string()).default([]),
  ctaPadrao: z.string().default(""),
  evitar: z.string().default(""),
  hashtags: z.array(z.string()).default([]),
  corPrincipal: z.string().default("#E8112B"),
  // Padrão de carrossel aprovado do cliente e o cabeçalho de perfil usado no modelo "estilo tweet".
  carrossel: z.object({
    modelo: z.enum(["automatico", "editorial", "tweet", "escuro"]).default("automatico"),
    nome: z.string().trim().max(80).default(""),
    arroba: z.string().trim().max(60).default(""),
    verificado: z.boolean().default(false),
    fotoPerfil: z.string().trim().max(60).default(""),
    // Capa automática: pode usar pessoa pública quando o conteúdo é sobre ela.
    pessoasPublicas: z.boolean().default(true),
  }),
  // Formato do Reels: automático (reveza; opinião usa o clone) ou fixo.
  reels: z.object({
    modo: z.enum(["automatico", "clone", "narrado", "gravado"]).default("automatico"),
  }),
}).partial();

// Cadastro da empresa. Tudo opcional: a conta nasce só com o nome e vai sendo completada.
const txt = (max: number) => z.string().trim().max(max).optional();
export const Cadastro = z.object({
  razaoSocial: txt(160), documento: txt(20), email: z.union([z.email(), z.literal("")]).optional(),
  telefone: txt(30), whatsapp: txt(30), segmento: txt(80), responsavel: txt(100), cargoResponsavel: txt(80),
  emailResponsavel: z.union([z.email(), z.literal("")]).optional(),
  cep: txt(10), endereco: txt(200), cidade: txt(80), uf: txt(2), inicioContrato: txt(10), observacoes: txt(1000),
});
// Logo da conta: o navegador já reduz para até 512 px. Só imagens raster (SVG fica de fora por segurança).
const Logo = z.union([z.string().max(700_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Logo inválido"), z.null()]);

const slugify = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const camposUsuario = { id: true, email: true, nome: true, papel: true, empresaId: true, papelEmpresa: true, ativo: true, ultimoAcesso: true, criadoEm: true };

// Quem pode criar/alterar quem.
function podeGerirUsuario(eu: Sessao, alvo: { papel: string; empresaId: string | null }) {
  if (eu.papel === "root") return true;
  if (eu.papel === "admin") return alvo.papel === "editor" || alvo.papel === "cliente";
  if (eu.papel === "cliente" && eu.papelEmpresa === "dono") return alvo.papel === "cliente" && alvo.empresaId === eu.empresaId;
  return false;
}

export async function registrarContas(app: FastifyInstance, opcoes: { extrasEu?: () => Record<string, unknown> } = {}) {
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(jwt, { secret: process.env.JWT_SECRET!, cookie: { cookieName: COOKIE, signed: false } });

  // --- Sessão ---
  app.post("/api/login", { config: { rateLimit: { max: 8, timeWindow: "15 minutes" } } }, async (req, rep) => {
    const { email, senha } = z.object({ email: z.string(), senha: z.string() }).parse(req.body);
    const u = await coreDb.usuario.findUnique({ where: { email: email.toLowerCase().trim() }, include: { empresa: true } });
    if (!u || !u.ativo || (u.empresa && !u.empresa.ativa) || !(await bcrypt.compare(senha, u.senhaHash)))
      return rep.code(401).send({ erro: "E-mail ou senha incorretos" });
    await coreDb.usuario.update({ where: { id: u.id }, data: { ultimoAcesso: new Date() } });
    rep.setCookie(COOKIE, app.jwt.sign({ id: u.id }, { expiresIn: "14d" }), { ...opcoesCookie(), maxAge: 14 * 86400 });
    return { nome: u.nome };
  });

  app.post("/api/logout", async (_req, rep) => { rep.clearCookie(COOKIE, opcoesCookie()); return { ok: true }; });

  app.get("/api/eu", { preHandler: exigeLogin }, async (req) => {
    const empresa = req.user.empresaId ? await coreDb.empresa.findUnique({ where: { id: req.user.empresaId } }) : null;
    const u = await coreDb.usuario.findUnique({ where: { id: req.user.id }, select: { tema: true, email: true } });
    return { ...req.user, ...u, empresa: empresa && { id: empresa.id, nome: empresa.nome, logo: empresa.logo }, ...(opcoes.extrasEu?.() ?? {}) };
  });

  app.patch("/api/eu", { preHandler: exigeLogin }, async (req) => {
    const { tema, nome } = z.object({ tema: z.enum(["escuro", "claro", "sistema"]).optional(), nome: z.string().min(2).max(80).optional() }).parse(req.body);
    await coreDb.usuario.update({ where: { id: req.user.id }, data: { tema, nome } });
    return { ok: true };
  });

  app.post("/api/eu/senha", { preHandler: exigeLogin, config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (req, rep) => {
    const { atual, nova } = z.object({ atual: z.string(), nova: z.string().min(10) }).parse(req.body);
    const u = await coreDb.usuario.findUniqueOrThrow({ where: { id: req.user.id } });
    if (!(await bcrypt.compare(atual, u.senhaHash))) return rep.code(400).send({ erro: "Senha atual incorreta" });
    await coreDb.usuario.update({ where: { id: u.id }, data: { senhaHash: await bcrypt.hash(nova, 12) } });
    return { ok: true };
  });

  // --- Planos (root edita; equipe vê) ---
  const Recursos = z.object({ identidade: z.boolean(), video: z.boolean(), publicacao: z.boolean(), marcaAgencia: z.boolean() }).partial();
  const DadosPlano = z.object({
    nome: z.string().trim().min(2), precoCentavos: z.number().int().min(0), producoesMes: z.number().int().min(0),
    usuarios: z.number().int().min(0), recursos: Recursos.default({}), ativo: z.boolean().default(true), ordem: z.number().int().default(0),
  });
  app.get("/api/planos", { preHandler: exige("editor") }, async () => coreDb.plano.findMany({ orderBy: { ordem: "asc" } }));
  app.post("/api/planos", { preHandler: exige("root") }, async (req, rep) => {
    const d = DadosPlano.extend({ slug: z.string().optional() }).parse(req.body);
    const slug = slugify(d.slug || d.nome);
    if (await coreDb.plano.findUnique({ where: { slug } })) return rep.code(409).send({ erro: "Já existe um plano com esse nome" });
    return coreDb.plano.create({ data: { ...d, slug } });
  });
  app.patch("/api/planos/:slug", { preHandler: exige("root") }, async (req) => {
    const d = DadosPlano.partial().parse(req.body);
    return coreDb.plano.update({ where: { slug: (req.params as { slug: string }).slug }, data: d });
  });

  // --- Empresas (clientes) ---
  app.get("/api/empresas", { preHandler: exigeLogin }, async (req) =>
    coreDb.empresa.findMany({ where: ehEquipe(req.user) ? {} : { id: req.user.empresaId ?? "__" }, omit: { logo: true }, orderBy: { nome: "asc" } }),
  );

  app.get("/api/empresas/:id", { preHandler: exigeLogin }, async (req, rep) => {
    const { id } = req.params as { id: string };
    if (!ehEquipe(req.user) && req.user.empresaId !== id) return rep.code(404).send({ erro: "Cliente não encontrado" });
    const e = await coreDb.empresa.findUnique({ where: { id } });
    if (!e) return rep.code(404).send({ erro: "Cliente não encontrado" });
    // Nome do plano contratado: o cliente não lê a lista de planos, então vai junto.
    const plano = await coreDb.plano.findUnique({ where: { slug: e.plano }, select: { nome: true } });
    return { ...e, planoNome: plano?.nome ?? e.plano };
  });

  app.post("/api/empresas", { preHandler: exige("admin") }, async (req, rep) => {
    const d = z.object({ nome: z.string().min(2), site: z.string().optional(), plano: z.string().optional(), linhaEditorial: Linha.optional() }).parse(req.body);
    const slug = slugify(d.nome);
    if (await coreDb.empresa.findUnique({ where: { slug } })) return rep.code(409).send({ erro: "Já existe um cliente com esse nome" });
    return coreDb.empresa.create({ data: { ...d, slug } });
  });

  // Equipe admin+ altera tudo; o dono do cliente altera nome, cadastro, logo, linha editorial, site e aprovação.
  // Plano e ativação ficam só com a equipe.
  app.patch("/api/empresas/:id", { preHandler: exigeLogin }, async (req, rep) => {
    const { id } = req.params as { id: string };
    const ehDono = req.user.papel === "cliente" && req.user.papelEmpresa === "dono" && req.user.empresaId === id;
    if (!temNivel(req.user, "admin") && !ehDono) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    const base = z.object({
      site: z.string().optional(), aprovacao: z.enum(["revisar", "direto"]).optional(), linhaEditorial: Linha.optional(),
      nome: z.string().trim().min(2).max(120).optional(), cadastro: Cadastro.optional(), logo: Logo.optional(),
    });
    const d = temNivel(req.user, "admin")
      ? base.extend({ plano: z.string().optional(), ativa: z.boolean().optional() }).parse(req.body)
      : base.parse(req.body);
    const planoNovo = (d as { plano?: string }).plano;
    if (planoNovo && !(await coreDb.plano.findUnique({ where: { slug: planoNovo } }))) return rep.code(400).send({ erro: "Plano não existe" });
    // Início do contrato é dado da equipe: o dono não muda, mesmo mandando no corpo.
    if (d.cadastro && !temNivel(req.user, "admin")) {
      const atual = await coreDb.empresa.findUnique({ where: { id }, select: { cadastro: true } });
      d.cadastro = { ...d.cadastro, inicioContrato: (atual?.cadastro as { inicioContrato?: string } | null)?.inicioContrato };
    }
    const { logo, ...resto } = d;
    return coreDb.empresa.update({ where: { id }, data: { ...resto, ...(logo !== undefined ? { logo } : {}) }, omit: { logo: true } });
  });

  // --- Usuários ---
  app.get("/api/usuarios", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.query as { empresaId?: string };
    if (temNivel(req.user, "admin"))
      return coreDb.usuario.findMany({ where: empresaId ? { empresaId } : {}, select: camposUsuario, orderBy: { criadoEm: "asc" } });
    if (req.user.papel === "cliente" && req.user.papelEmpresa === "dono")
      return coreDb.usuario.findMany({ where: { empresaId: req.user.empresaId }, select: camposUsuario, orderBy: { criadoEm: "asc" } });
    return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  });

  app.post("/api/usuarios", { preHandler: exigeLogin }, async (req, rep) => {
    const d = z.object({
      email: z.email(), nome: z.string().min(2), senha: z.string().min(10),
      papel: z.enum(["root", "admin", "editor", "cliente"]),
      empresaId: z.string().optional(), papelEmpresa: z.enum(["dono", "membro"]).optional(),
    }).parse(req.body);
    // O dono do cliente só cria gente da própria empresa.
    if (req.user.papel === "cliente") { d.papel = "cliente"; d.empresaId = req.user.empresaId ?? undefined; }
    if (d.papel === "cliente" && (!d.empresaId || !d.papelEmpresa)) return rep.code(400).send({ erro: "Usuário de cliente precisa de empresa e papel (dono ou membro)" });
    if (d.papel !== "cliente") { d.empresaId = undefined; d.papelEmpresa = undefined; }
    if (!podeGerirUsuario(req.user, { papel: d.papel, empresaId: d.empresaId ?? null })) return rep.code(403).send({ erro: "Seu perfil não pode criar esse usuário" });
    if (await coreDb.usuario.findUnique({ where: { email: d.email.toLowerCase() } })) return rep.code(409).send({ erro: "Já existe um usuário com esse e-mail" });
    const { senha, ...resto } = d;
    return coreDb.usuario.create({ data: { ...resto, email: d.email.toLowerCase(), senhaHash: await bcrypt.hash(senha, 12) }, select: camposUsuario });
  });

  app.patch("/api/usuarios/:id", { preHandler: exigeLogin }, async (req, rep) => {
    const { id } = req.params as { id: string };
    const d = z.object({
      papel: z.enum(["root", "admin", "editor", "cliente"]).optional(), papelEmpresa: z.enum(["dono", "membro"]).optional(),
      ativo: z.boolean().optional(), senha: z.string().min(10).optional(), nome: z.string().min(2).optional(),
    }).parse(req.body);
    const alvo = await coreDb.usuario.findUniqueOrThrow({ where: { id } });
    if (alvo.id === req.user.id) return rep.code(400).send({ erro: "Para mudar a própria conta, use Trocar senha" });
    const novoPapel = d.papel ?? alvo.papel;
    if (!podeGerirUsuario(req.user, alvo) || !podeGerirUsuario(req.user, { papel: novoPapel, empresaId: alvo.empresaId }))
      return rep.code(403).send({ erro: "Seu perfil não pode alterar esse usuário" });
    if ((novoPapel === "cliente") !== (alvo.papel === "cliente")) return rep.code(400).send({ erro: "Não dá para transformar equipe em cliente ou o contrário" });
    if (alvo.papel === "root" && (d.ativo === false || novoPapel !== "root")) {
      if ((await coreDb.usuario.count({ where: { papel: "root", ativo: true } })) <= 1) return rep.code(409).send({ erro: "Precisa existir pelo menos um root ativo" });
    }
    const { senha, ...resto } = d;
    return coreDb.usuario.update({ where: { id }, data: { ...resto, senhaHash: senha ? await bcrypt.hash(senha, 12) : undefined }, select: camposUsuario });
  });
}
