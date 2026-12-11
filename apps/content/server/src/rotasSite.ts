// Site do cliente: configuração do cPanel (passo 2 de Configurações) e publicação do artigo aprovado.
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod/v4";
import { coreDb, exigeLogin, podeAcessarEmpresa, podeAprovar, type Sessao } from "@viti/core";
import { db } from "./lib/db.js";
import { cifrar, decifrar } from "./lib/redes.js";
import { ErroCpanel } from "./lib/cpanel.js";
import { ErroPublicacao, descobrirSite, publicarArtigo, validarConfig, type ConfigSite, type Etapa } from "./lib/publicarSite.js";
import { atualizarStatusProducao } from "./lib/status.js";
import type { DadosArtigo } from "./lib/site.js";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DADOS_DIR } from "./lib/marca.js";
import { Cpanel } from "./lib/cpanel.js";
import { arquivoDoPrimeiroArtigo } from "./lib/publicarSite.js";
import { gerarRetrato } from "./lib/retratoSite.js";
import { consultarRetrato, retratoEmMarkdown, type Retrato } from "./lib/retrato.js";
import { autorEscolhido, chamadaEscolhida, extrairAutoria, validarAutoria, type Autoria, type OpcoesSite } from "./lib/autoria.js";

const URL_OPC = z.string().trim().max(500).nullable().default(null).transform((x) => x || null);
const AUTORIA = z.object({
  autores: z.array(z.object({
    id: z.string().min(1).max(40), nome: z.string().trim().min(1).max(120), rotulo: z.string().trim().max(60).default("Autor"),
    cargo: z.string().trim().max(160).default(""), foto: URL_OPC, fotoArquivo: z.string().regex(/^[a-z0-9-]+\.(jpg|png|webp)$/).nullable().optional(),
    bio: z.string().trim().max(1500).default(""), perfilUrl: URL_OPC,
    redes: z.object({ instagram: URL_OPC, whatsapp: URL_OPC, site: URL_OPC, linkedin: URL_OPC }).partial().default({}),
    padrao: z.boolean().default(false),
  })).max(20),
  chamadas: z.array(z.object({
    id: z.string().min(1).max(40), nome: z.string().trim().max(80).default(""), titulo: z.string().trim().min(1).max(200),
    texto: z.string().trim().max(400).default(""), botao: z.string().trim().min(1).max(60),
    acao: z.enum(["formulario", "link"]), link: URL_OPC, padrao: z.boolean().default(false),
  })).max(20),
});
const OPCOES = z.object({
  autorId: z.string().max(40).nullable().optional(), chamadaId: z.string().max(40).nullable().optional(), semChamada: z.boolean().optional(),
  tituloChamada: z.string().trim().max(200).nullable().optional(), textoChamada: z.string().trim().max(400).nullable().optional(),
});
const pastaAutores = (empresaId: string) => path.join(DADOS_DIR, "autores", empresaId);
const limparRedes = (r: Record<string, string | null | undefined>) => Object.fromEntries(Object.entries(r).filter(([, v]) => !!v)) as Record<string, string>;
// Garante exatamente um padrão em cada lista.
function normalizarAutoria(a: Autoria): Autoria {
  const um = <T extends { padrao: boolean }>(l: T[]) => { const i = Math.max(0, l.findIndex((x) => x.padrao)); return l.map((x, j) => ({ ...x, padrao: j === i })); };
  return { autores: um(a.autores.map((x) => ({ ...x, redes: limparRedes(x.redes as Record<string, string>) }))), chamadas: um(a.chamadas) };
}

type Deps = {
  pecaDoPedido: (req: FastifyRequest, id: string) => Promise<any>;
  podeEditarMarca: (s: Sessao, empresaId: string) => boolean;
  marcaVisual: (empresaId: string) => Promise<{ cor: string | null } & Record<string, unknown>>;
};

const ACESSO = z.object({
  dominio: z.string().trim().min(4).max(200),
  host: z.string().trim().min(3).max(200),
  porta: z.coerce.number().int().min(1).max(65535).default(2083),
  usuario: z.string().trim().min(1).max(64).regex(/^[a-z0-9_.-]+$/i, "Usuário do cPanel inválido"),
  token: z.string().trim().max(200).optional(), // vazio = mantém a chave guardada
});
const CONFIG = ACESSO.extend({
  raiz: z.string().trim().min(2).max(300),
  rota: z.enum(["htaccess", "pasta"]),
  pastaArtigos: z.string().trim().max(120).default(""),
  modelo: z.string().trim().max(300).nullable().default(null),
  blog: z.object({ arquivo: z.string().trim().min(1).max(300), listaId: z.string().trim().min(1).max(80), url: z.string().trim().max(300).nullable() }).nullable().default(null),
  sitemap: z.string().trim().max(300).nullable().default(null),
  pastaImagens: z.string().trim().max(200).default("wp-content/uploads"),
  nomeSite: z.string().trim().min(1).max(120),
  autor: z.string().trim().max(120).nullable().default(null),
  categoria: z.string().trim().max(60).nullable().default(null),
});

// Normaliza o que o cliente digita: "vitimarketing.com.br" vira "https://vitimarketing.com.br"; "https://srv.../cpsess.../" vira só o host.
const normalizarDominio = (s: string) => { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return `${u.protocol}//${u.host}`; };
const normalizarHost = (s: string) => { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return { host: u.hostname, porta: u.port ? Number(u.port) : null }; };

// Nunca devolve a chave para a tela; só se ela existe.
const publico = (dados: any, temToken: boolean) => (dados ? { ...dados, tokenSalvo: temToken } : null);

export function registrarSite(app: FastifyInstance, deps: Deps) {
  const contaSite = (empresaId: string) => db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede: "site" } } });

  async function tokenDe(empresaId: string, informado?: string) {
    if (informado) return informado;
    const c = await contaSite(empresaId);
    if (!c?.tokenCifrado) throw new ErroCpanel("Informe a chave de API do cPanel.");
    return (JSON.parse(decifrar(c.tokenCifrado)) as { token: string }).token;
  }

  app.get("/api/site/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    const c = await contaSite(empresaId);
    const empresa = await coreDb.empresa.findUnique({ where: { id: empresaId }, select: { nome: true } });
    return { podeEditar: deps.podeEditarMarca(req.user, empresaId), nomeEmpresa: empresa?.nome ?? "", perfil: c?.perfil ?? "", status: c?.status ?? "nao_conectada",
      config: publico((c?.dados as any)?.cpanel ? c!.dados : null, !!c?.tokenCifrado), conectadoEm: c?.conectadoEm ?? null };
  });

  // Passo 1 do assistente: com site, servidor, usuário e chave, acha a pasta do site, o modelo, o blog e o sitemap.
  app.post("/api/site/:empresaId/descobrir", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    const b = ACESSO.parse(req.body);
    try {
      const h = normalizarHost(b.host);
      const dominio = normalizarDominio(b.dominio);
      const token = await tokenDe(empresaId, b.token);
      const d = await descobrirSite({ host: h.host, porta: h.porta ?? b.porta, usuario: b.usuario, token }, dominio);
      // A chave só é guardada depois que funcionou.
      if (b.token) {
        await db.redeConta.upsert({
          where: { empresaId_rede: { empresaId, rede: "site" } },
          create: { empresaId, rede: "site", ativa: true, perfil: dominio, status: "nao_conectada", tokenCifrado: cifrar(JSON.stringify({ token: b.token })) },
          update: { tokenCifrado: cifrar(JSON.stringify({ token: b.token })) },
        });
      }
      return { ...d, dominio, host: h.host, porta: h.porta ?? b.porta };
    } catch (e) {
      if (e instanceof ErroCpanel || e instanceof TypeError) return rep.code(400).send({ erro: e instanceof TypeError ? "Endereço inválido." : e.message });
      throw e;
    }
  });

  // Passo 2: grava a configuração (a chave, se veio, vai cifrada).
  app.put("/api/site/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    const b = CONFIG.parse(req.body);
    const h = normalizarHost(b.host);
    const cfg: ConfigSite = {
      cpanel: { host: h.host, porta: h.porta ?? b.porta, usuario: b.usuario }, dominio: normalizarDominio(b.dominio), raiz: b.raiz.replace(/\/+$/, ""),
      rota: b.rota, pastaArtigos: b.pastaArtigos.replace(/^\/+|\/+$/g, ""), modelo: b.modelo?.replace(/^\/+/, "") || null,
      blog: b.blog ? { ...b.blog, arquivo: b.blog.arquivo.replace(/^\/+/, ""), url: b.blog.url ? (/^https?:/.test(b.blog.url) ? b.blog.url : `${normalizarDominio(b.dominio)}/${b.blog.url.replace(/^\/+/, "")}`) : null } : null,
      sitemap: b.sitemap?.replace(/^\/+/, "") || null, pastaImagens: b.pastaImagens.replace(/^\/+|\/+$/g, "") || "imagens",
      nomeSite: b.nomeSite, autor: b.autor || null, categoria: b.categoria || null,
    };
    try { validarConfig(cfg); } catch (e) { return rep.code(400).send({ erro: (e as Error).message }); }
    const atual = await contaSite(empresaId);
    if (!b.token && !atual?.tokenCifrado) return rep.code(400).send({ erro: "Informe a chave de API do cPanel." });
    const tokenCifrado = b.token ? cifrar(JSON.stringify({ token: b.token })) : atual!.tokenCifrado!;
    const autoriaAtual = (atual?.dados as { autoria?: Autoria } | null)?.autoria;
    if (autoriaAtual) (cfg as ConfigSite & { autoria?: Autoria }).autoria = autoriaAtual;
    const salvo = await db.redeConta.upsert({
      where: { empresaId_rede: { empresaId, rede: "site" } },
      create: { empresaId, rede: "site", ativa: true, perfil: cfg.dominio, status: "conectada", dados: cfg as object, tokenCifrado, conectadoEm: new Date() },
      update: { ativa: true, perfil: cfg.dominio, status: "conectada", dados: cfg as object, tokenCifrado, conectadoEm: atual?.status === "conectada" ? undefined : new Date() },
    });
    return { ok: true, config: publico(salvo.dados, true) };
  });

  app.delete("/api/site/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    await db.redeConta.updateMany({ where: { empresaId, rede: "site" }, data: { status: "nao_conectada", tokenCifrado: null, conectadoEm: null } });
    return { ok: true };
  });


  // --- Autores e chamadas para ação ---
  // Lê o bloco do autor e a chamada de um artigo já publicado no site (o modelo ou o mais recente do blog).
  async function importarDoSite(empresaId: string): Promise<Autoria> {
    const c = await contaSite(empresaId);
    if (!c?.tokenCifrado || !(c.dados as any)?.cpanel) throw new ErroCpanel("Conecte o site antes de importar.");
    const cfg = c.dados as unknown as ConfigSite;
    const cp = new Cpanel({ ...cfg.cpanel, token: (JSON.parse(decifrar(c.tokenCifrado)) as { token: string }).token });
    const ler = (rel: string) => { const p = `${cfg.raiz}/${rel}`; const i = p.lastIndexOf("/"); return cp.ler(p.slice(0, i), p.slice(i + 1)); };
    const candidatos: string[] = [];
    if (cfg.blog) {
      const [blog, ht] = await Promise.all([ler(cfg.blog.arquivo), ler(".htaccess")]);
      const a = blog && ht ? arquivoDoPrimeiroArtigo(blog, cfg.blog.listaId, ht) : null;
      if (a) candidatos.push(a);
    }
    if (cfg.modelo) candidatos.push(cfg.modelo);
    for (const arq of candidatos) {
      const html = await ler(arq);
      if (!html) continue;
      const e = extrairAutoria(html);
      if (!e.autor && !e.chamada) continue;
      return {
        autores: e.autor ? [{ ...e.autor, id: randomUUID().slice(0, 8), padrao: true }] : [],
        chamadas: e.chamada ? [{ ...e.chamada, id: randomUUID().slice(0, 8), nome: "Padrão", padrao: true }] : [],
      };
    }
    return { autores: [], chamadas: [] };
  }

  async function salvarAutoria(empresaId: string, autoria: Autoria) {
    const c = await contaSite(empresaId);
    if (!c) throw new ErroCpanel("Configure o site primeiro.");
    await db.redeConta.update({ where: { id: c.id }, data: { dados: { ...((c.dados as object | null) ?? {}), autoria } as object } });
  }

  app.get("/api/site/:empresaId/autoria", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    const c = await contaSite(empresaId);
    let autoria = (c?.dados as { autoria?: Autoria } | null)?.autoria ?? null;
    let importado = false;
    // Primeira vez com o site conectado: já traz o autor e a chamada que os artigos do site usam hoje.
    if (!autoria && c?.status === "conectada" && c.tokenCifrado && deps.podeEditarMarca(req.user, empresaId)) {
      try { autoria = await importarDoSite(empresaId); importado = autoria.autores.length + autoria.chamadas.length > 0; if (importado) await salvarAutoria(empresaId, autoria); }
      catch (e) { req.log.warn({ empresaId, erro: (e as Error).message }, "importar autoria"); }
    }
    return { podeEditar: deps.podeEditarMarca(req.user, empresaId), autoria: autoria ?? { autores: [], chamadas: [] }, importado };
  });

  app.post("/api/site/:empresaId/autoria/importar", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    try { return { autoria: await importarDoSite(empresaId) }; } catch (e) { return rep.code(400).send({ erro: (e as Error).message }); }
  });

  app.put("/api/site/:empresaId/autoria", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    const autoria = normalizarAutoria(AUTORIA.parse(req.body) as Autoria);
    try { validarAutoria(autoria); await salvarAutoria(empresaId, autoria); } catch (e) { return rep.code(400).send({ erro: (e as Error).message }); }
    return { ok: true, autoria };
  });

  // Foto do autor enviada pelo painel (JPEG, PNG ou WebP, até 2 MB).
  app.post("/api/site/:empresaId/autores/foto", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    if (!req.isMultipart()) return rep.code(400).send({ erro: "Envie a foto" });
    const parte = await req.file();
    if (!parte) return rep.code(400).send({ erro: "Envie a foto" });
    const dados = await parte.toBuffer();
    const ext = dados[0] === 0xff && dados[1] === 0xd8 ? "jpg" : dados.subarray(1, 4).toString() === "PNG" ? "png" : dados.subarray(8, 12).toString() === "WEBP" ? "webp" : null;
    if (!ext) return rep.code(400).send({ erro: "A foto precisa ser JPEG, PNG ou WebP" });
    if (dados.length > 2 * 1024 * 1024) return rep.code(400).send({ erro: "Foto grande demais (máx. 2 MB)" });
    const nome = `${randomUUID().slice(0, 12)}.${ext}`;
    await mkdir(pastaAutores(empresaId), { recursive: true });
    await writeFile(path.join(pastaAutores(empresaId), nome), dados);
    return { fotoArquivo: nome };
  });
  app.get("/api/site/:empresaId/autores/foto/:arquivo", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId, arquivo } = req.params as { empresaId: string; arquivo: string };
    if (!podeAcessarEmpresa(req.user, empresaId) || !/^[a-z0-9-]+\.(jpg|png|webp)$/.test(arquivo)) return rep.code(404).send({ erro: "Não encontrado" });
    const caminho = path.join(pastaAutores(empresaId), arquivo);
    if (!existsSync(caminho)) return rep.code(404).send({ erro: "Não encontrado" });
    return rep.type(arquivo.endsWith("png") ? "image/png" : arquivo.endsWith("webp") ? "image/webp" : "image/jpeg").send(createReadStream(caminho));
  });

  // Autor e chamada desta produção (o padrão do site vale quando vazio).
  app.patch("/api/producoes/:id/opcoes-site", { preHandler: exigeLogin }, async (req, rep) => {
    const p = await db.producao.findUnique({ where: { id: (req.params as { id: string }).id } });
    if (!p || !podeAcessarEmpresa(req.user, p.empresaId)) return rep.code(404).send({ erro: "Produção não encontrada" });
    if (!podeAprovar(req.user, p.empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    const o = OPCOES.parse(req.body);
    const atual = (p.opcoesSite as OpcoesSite | null) ?? {};
    await db.producao.update({ where: { id: p.id }, data: { opcoesSite: { ...atual, ...o } as object } });
    return { ok: true };
  });

  // --- Retrato do site: o que já está no ar, para consultar antes de cada artigo novo ---
  const ultimoRetrato = async (empresaId: string) => {
    const r = await db.retratoSite.findFirst({ where: { empresaId }, orderBy: { geradoEm: "desc" } });
    return r ? { ...r, dados: r.dados as unknown as Retrato } : null;
  };
  const gerando = new Set<string>();
  async function atualizarRetrato(empresaId: string, usuarioId: string | null) {
    const c = await contaSite(empresaId);
    const cfg = (c?.dados ?? null) as ConfigSite | null;
    if (!cfg?.dominio) throw new ErroCpanel("Configure o site primeiro (Configurações > Site / blog).");
    if (gerando.has(empresaId)) throw new ErroCpanel("O retrato deste site já está sendo gerado. Aguarde.");
    gerando.add(empresaId);
    try {
      // Com o cPanel: lê o .htaccess (qual arquivo serve cada endereço) e o sitemap direto do servidor. Só leitura.
      let htaccess: string | null = null, sitemapXml: string | null = null;
      if (c?.tokenCifrado && cfg.cpanel) {
        try {
          const cp = new Cpanel({ ...cfg.cpanel, token: (JSON.parse(decifrar(c.tokenCifrado)) as { token: string }).token });
          const ler = (rel: string) => { const p = `${cfg.raiz.replace(/\/+$/, "")}/${rel}`; const i = p.lastIndexOf("/"); return cp.ler(p.slice(0, i), p.slice(i + 1)); };
          [htaccess, sitemapXml] = await Promise.all([ler(".htaccess"), cfg.sitemap ? ler(cfg.sitemap) : Promise.resolve(null)]);
        } catch { /* sem cPanel agora: segue só pelo que é público */ }
      }
      const retrato = await gerarRetrato({ dominio: cfg.dominio, htaccess, sitemapXml, extras: cfg.blog?.url ? [cfg.blog.url] : [] });
      return await db.retratoSite.create({ data: { empresaId, dominio: retrato.dominio, dados: retrato as object, paginas: retrato.paginas.length, geradoPor: usuarioId } });
    } finally {
      gerando.delete(empresaId);
    }
  }

  app.get("/api/site/:empresaId/retrato", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    const r = await ultimoRetrato(empresaId);
    if ((req.query as { formato?: string }).formato === "md") return rep.type("text/markdown; charset=utf-8").send(r ? retratoEmMarkdown(r.dados) : "Sem retrato ainda.");
    return { retrato: r ? r.dados : null, geradoEm: r?.geradoEm ?? null, gerando: gerando.has(empresaId) };
  });
  app.post("/api/site/:empresaId/retrato", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    try {
      const r = await atualizarRetrato(empresaId, req.user.id);
      return { retrato: r.dados, geradoEm: r.geradoEm };
    } catch (e) {
      if (e instanceof ErroCpanel) return rep.code(409).send({ erro: e.message });
      throw e;
    }
  });
  // Antes de produzir: o tema/título/slug bate com algo que já existe? Quais links internos usar?
  app.post("/api/site/:empresaId/retrato/consultar", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
    const b = z.object({ titulo: z.string().trim().min(1).max(300), palavraChave: z.string().trim().max(200).nullable().optional(), slug: z.string().trim().max(120).nullable().optional() }).parse(req.body);
    const r = await ultimoRetrato(empresaId);
    if (!r) return rep.code(409).send({ erro: "Gere o retrato do site primeiro (Configurações > Site / blog)." });
    const cfg = ((await contaSite(empresaId))?.dados ?? null) as ConfigSite | null;
    return { geradoEm: r.geradoEm, ...consultarRetrato(r.dados, b, cfg ? { rota: cfg.rota, pastaArtigos: cfg.pastaArtigos, blogArquivo: cfg.blog?.arquivo ?? null, sitemap: cfg.sitemap } : undefined) };
  });

  // Publica (ou simula, com ?simular=1) o artigo aprovado. Corpo multipart com a capa em JPEG (opcional).
  const emAndamento = new Set<string>();
  app.post("/api/pecas/:id/publicar-site", { preHandler: exigeLogin }, async (req, rep) => {
    const peca = await deps.pecaDoPedido(req, (req.params as { id: string }).id);
    if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
    const empresaId: string = peca.producao.empresaId;
    if (!podeAprovar(req.user, empresaId)) return rep.code(403).send({ erro: "Só quem aprova pode publicar" });
    if (peca.tipo !== "artigo") return rep.code(400).send({ erro: "Só o artigo vai para o site" });
    const simular = (req.query as { simular?: string }).simular === "1";
    if (!simular && !["aprovada", "publicada"].includes(peca.status)) return rep.code(409).send({ erro: "Aprove o artigo antes de publicar" });

    const conta = await contaSite(empresaId);
    if (!conta?.tokenCifrado || conta.status !== "conectada" || !(conta.dados as any)?.cpanel)
      return rep.code(409).send({ erro: "Configure o site em Configurações, passo 2 (Site / blog)." });
    const cfg = conta.dados as unknown as ConfigSite;

    let capa: Buffer | null = null;
    if (req.isMultipart()) {
      for await (const parte of req.parts()) {
        if (parte.type !== "file") continue;
        const dados = await parte.toBuffer();
        if (dados[0] !== 0xff || dados[1] !== 0xd8) return rep.code(400).send({ erro: "A capa precisa ser JPEG" });
        if (dados.length > 5 * 1024 * 1024) return rep.code(400).send({ erro: "Capa grande demais (máx. 5 MB)" });
        capa = dados;
      }
    }

    const a = peca.conteudo as DadosArtigo;
    const artigo: DadosArtigo = { titulo: a.titulo, metaDescricao: a.metaDescricao, slug: String(a.slug ?? "").toLowerCase(), resumo: a.resumo, html: a.html, faq: a.faq ?? [] };
    const palavraChave = (peca.producao.estrategia as { palavraChave?: string } | null)?.palavraChave;
    const token = (JSON.parse(decifrar(conta.tokenCifrado)) as { token: string }).token;
    const cor = (await deps.marcaVisual(empresaId)).cor;
    // Autor e chamada: os da produção, senão os padrões cadastrados. Sem cadastro, mantém os blocos do modelo.
    const cadastro = (conta.dados as { autoria?: Autoria } | null)?.autoria;
    let autoria: Parameters<typeof publicarArtigo>[0]["autoria"];
    if (cadastro && (cadastro.autores.length || cadastro.chamadas.length)) {
      const o = (peca.producao.opcoesSite as OpcoesSite | null) ?? null;
      const autor = autorEscolhido(cadastro, o?.autorId);
      let fotoAutor = null;
      if (autor?.fotoArquivo) {
        const caminho = path.join(pastaAutores(empresaId), autor.fotoArquivo);
        if (existsSync(caminho)) fotoAutor = { nome: autor.fotoArquivo, dados: await readFile(caminho), mime: autor.fotoArquivo.endsWith("png") ? "image/png" : autor.fotoArquivo.endsWith("webp") ? "image/webp" : "image/jpeg" };
      }
      autoria = { autor, chamada: chamadaEscolhida(cadastro, o), fotoAutor };
    }

    const retrato = (await ultimoRetrato(empresaId))?.dados ?? null;

    if (simular) {
      try {
        const r = await publicarArtigo({ cfg, token, artigo, capa, palavraChave, corMarca: cor, simular: true, autoria, retrato });
        return { ok: true, simulacao: true, ...r };
      } catch (e) {
        if (e instanceof ErroPublicacao) return rep.code(422).send({ erro: e.message, etapas: e.etapas });
        throw e;
      }
    }

    // Uma publicação por site de cada vez (blog, sitemap e .htaccess são compartilhados).
    const recentes = await db.publicacao.findMany({ where: { rede: "site", status: "publicando", criadoEm: { gt: new Date(Date.now() - 10 * 60_000) } }, select: { producaoId: true } });
    const ocupado = recentes.length > 0 && (await db.producao.count({ where: { id: { in: recentes.map((x) => x.producaoId) }, empresaId } })) > 0;
    if (emAndamento.has(empresaId) || ocupado) return rep.code(409).send({ erro: "Já tem uma publicação em andamento neste site. Aguarde ela terminar." });
    emAndamento.add(empresaId);
    const pub = await db.publicacao.create({ data: { producaoId: peca.producaoId, pecaId: peca.id, rede: "site", status: "publicando", usuarioId: req.user.id, etapas: [] } });
    const salvarEtapas = (etapas: Etapa[]) => { db.publicacao.update({ where: { id: pub.id }, data: { etapas: etapas as object[] } }).catch(() => {}); };
    try {
      const r = await publicarArtigo({ cfg, token, artigo, capa, palavraChave, corMarca: cor, aoAvancar: salvarEtapas, autoria, retrato });
      await db.publicacao.update({ where: { id: pub.id }, data: { status: "publicada", link: r.url, etapas: r.etapas as object[], externoId: r.plano.arquivo } });
      await db.peca.update({ where: { id: peca.id }, data: { status: "publicada" } });
      await atualizarStatusProducao(peca.producaoId);
      req.log.info({ pecaId: peca.id, url: r.url, etapas: r.etapas }, "artigo publicado no site");
      // O site mudou: o retrato é refeito em segundo plano para o próximo artigo já contar com este.
      atualizarRetrato(empresaId, null).catch((e) => req.log.warn({ empresaId, erro: (e as Error).message }, "retrato do site não foi atualizado"));
      return { ok: true, link: r.url, etapas: r.etapas, avisos: r.plano.avisos };
    } catch (e) {
      const erro = (e as Error).message;
      const etapas = e instanceof ErroPublicacao ? e.etapas : [];
      await db.publicacao.update({ where: { id: pub.id }, data: { status: "erro", erro, etapas: etapas as object[] } });
      req.log.error({ pecaId: peca.id, empresaId, erro, etapas }, "falha ao publicar artigo no site");
      return rep.code(502).send({ erro, etapas });
    } finally {
      emAndamento.delete(empresaId);
    }
  });
}
