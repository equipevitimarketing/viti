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
    const salvo = await db.redeConta.upsert({
      where: { empresaId_rede: { empresaId, rede: "site" } },
      create: { empresaId, rede: "site", ativa: true, perfil: cfg.dominio, status: "conectada", dados: cfg, tokenCifrado, conectadoEm: new Date() },
      update: { ativa: true, perfil: cfg.dominio, status: "conectada", dados: cfg, tokenCifrado, conectadoEm: atual?.status === "conectada" ? undefined : new Date() },
    });
    return { ok: true, config: publico(salvo.dados, true) };
  });

  app.delete("/api/site/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
    const { empresaId } = req.params as { empresaId: string };
    if (!deps.podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
    await db.redeConta.updateMany({ where: { empresaId, rede: "site" }, data: { status: "nao_conectada", tokenCifrado: null, conectadoEm: null } });
    return { ok: true };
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

    if (simular) {
      try {
        const r = await publicarArtigo({ cfg, token, artigo, capa, palavraChave, corMarca: cor, simular: true });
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
      const r = await publicarArtigo({ cfg, token, artigo, capa, palavraChave, corMarca: cor, aoAvancar: salvarEtapas });
      await db.publicacao.update({ where: { id: pub.id }, data: { status: "publicada", link: r.url, etapas: r.etapas as object[], externoId: r.plano.arquivo } });
      await db.peca.update({ where: { id: peca.id }, data: { status: "publicada" } });
      await atualizarStatusProducao(peca.producaoId);
      req.log.info({ pecaId: peca.id, url: r.url, etapas: r.etapas }, "artigo publicado no site");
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
