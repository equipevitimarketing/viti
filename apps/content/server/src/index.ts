import "dotenv/config";
import Fastify, { type FastifyRequest } from "fastify";
import helmet from "@fastify/helmet";
import fstatic from "@fastify/static";
import multipart from "@fastify/multipart";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import mammoth from "mammoth";
import { z } from "zod/v4";
import path from "node:path";
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registrarContas, exigeLogin, coreDb, escopoEmpresa, podeAcessarEmpresa, podeAprovar, ehEquipe, type Sessao } from "@viti/core";
import { DADOS_DIR, IMAGENS, LIMITE_ARQUIVO, LIMITE_IMAGEM, PAPEIS, pastaMarca, pastaProducao } from "./lib/marca.js";
import { IDS_MODELOS, MODELOS } from "./lib/modelos.js";
import { paginasLinkedin, pdfDosSlides, publicarLinkedin, renovarLinkedin, textoLinkedin } from "./lib/linkedin.js";
import { contaInstagram, contasMeta, lerSignedRequest, paginaMeta, paginasMeta, publicarFacebook, publicarInstagram, publicarReelInstagram, publicarVideoFacebook, renovarInstagram, type Via } from "./lib/meta.js";
import { conta as contaHeygen, listarAvatares, listarVozes } from "./video/heygen.js";
import { SEM_ESCOLHA, credencialDaEmpresa, limparEscolhasSemConexao } from "./video/credencial.js";
import { IDS_REDES, PROVEDORES, REDES, cifrar, decifrar, dadosDaConta, provedorPronto, trocarCodigo, urlAutorizacao, urlRetorno, type Provedor } from "./lib/redes.js";
import { MODELO } from "./gerar/claude.js";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import type { Ajuste } from "./gerar/pedidos.js";
import type { GuiaMarca, RoteiroVideo } from "./gerar/esquemas.js";
import { AVISO_AVATAR, ROTULO_MANUAL, termosEleitorais, descricaoDoVideo, fontesDoVideo, usaApresentador, videoObject, type RedeVideo } from "./video/transparencia.js";
import { autorEscolhido, type Autoria, type OpcoesSite } from "./lib/autoria.js";
type FonteProducao = { url?: string; veiculo?: string; titulo?: string } | null;
import { db } from "./lib/db.js";
import { Prisma } from "./generated/prisma/client.js";
import { EM_ANDAMENTO, enfileirarPeca, interromperPeca, novaTarefa, retrato } from "./lib/interromper.js";
import { filaGeracao, filaVideo } from "./lib/fila.js";
import { FORMATOS, pecasParaFormatos, type Formatos } from "./lib/formatos.js";
import { atualizarStatusProducao } from "./lib/status.js";
import { modoDemo } from "./gerar/claude.js";
import { registrarSite } from "./rotasSite.js";
import { registrarIntegracoes } from "./rotasIntegracoes.js";
import { ERRO_CLIENTE, ehRoot, limparParaCliente, sessaoDaEquipe } from "./lib/sigilo.js";

// O retorno do login das redes traz code e state na URL: o log guarda só o caminho.
const semSegredo = (url: string) => (url.startsWith("/api/redes/") ? url.split("?")[0] : url);
const app = Fastify({
  logger: { level: "info", serializers: { req: (r) => ({ method: r.method, url: semSegredo(r.url), host: r.host, remoteAddress: r.ip }) } },
  trustProxy: true,
});
// Nenhum fornecedor de vídeo aparece na política: as prévias da tela do root passam pelo próprio servidor.
await app.register(helmet, { contentSecurityPolicy: { directives: { "img-src": ["'self'", "data:", "https://*.fbcdn.net", "https://*.cdninstagram.com"], "media-src": ["'self'"] } } });
// Vídeo bruto pode ser grande; os outros tipos têm limite próprio checado na rota.
const LIMITE_VIDEO = 500 * 1024 * 1024;
await app.register(multipart, { limits: { fileSize: LIMITE_VIDEO, files: 10 } });
// Os avisos da Meta (remoção do app e exclusão de dados) chegam como formulário (signed_request).
app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string", bodyLimit: 64 * 1024 }, (_req, corpo, pronto) => {
  pronto(null, Object.fromEntries(new URLSearchParams(String(corpo))));
});
// Dado inválido vira 400 com mensagem curta, não 500.
app.setErrorHandler((err, req, rep) => {
  if (err instanceof z.ZodError) return rep.code(400).send({ erro: "Dados inválidos: " + err.issues.map((i) => i.message).join("; ") });
  // Erro inesperado: o cliente vê uma mensagem neutra; o detalhe fica no log e para a equipe.
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  if (status >= 500 && !sessaoDaEquipe(req.user as { papel?: string } | undefined)) { req.log.error(err); return rep.code(status).send({ erro: ERRO_CLIENTE }); }
  return rep.send(err);
});
// Sigilo: toda resposta para cliente passa pela limpeza dos campos de operação (erros, andamento, avisos).
app.addHook("preSerialization", async (req, _rep, payload) =>
  sessaoDaEquipe(req.user as { papel?: string } | undefined) ? payload : limparParaCliente(payload));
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
  instrucoes: z.string().trim().max(50_000).optional(),
  // true = o painel ainda vai enviar anexos; a geração começa em /iniciar.
  aguardarAnexos: z.boolean().default(false),
  // Vídeo: clone (opinião com o clone HeyGen), narrado (voz + motion + print fixado) ou vazio (bruto enviado pelo cliente)
  // automatico = segue o padrão do cliente (Configurações, passo 4), que por padrão reveza clone e narrado
  videoModo: z.enum(["automatico", "clone", "narrado", "gravado"]).optional(),
  // Formato do carrossel só desta produção; ausente ou "automatico" = segue o cliente (ou alterna).
  formatoCarrossel: z.enum(["automatico", "tweet", "escuro", "editorial"]).optional(),
  // Fato comentado no vídeo/artigo de opinião
  fonte: z.object({
    url: z.string().trim().max(2000).refine((u) => !u || /^https?:\/\//i.test(u), "O link da fonte precisa começar com http"),
    veiculo: z.string().trim().max(120).default(""),
    titulo: z.string().trim().max(300).default(""),
    data: z.string().trim().max(40).default(""),
  }).optional(),
});

app.post("/api/producoes", { preHandler: exigeLogin }, async (req, rep) => {
  const dados = NovaProducao.parse(req.body);
  const empresaId = ehEquipe(req.user) ? dados.empresaId : req.user.empresaId;
  if (!empresaId) return rep.code(400).send({ erro: "Escolha o cliente" });
  const empresa = await coreDb.empresa.findUnique({ where: { id: empresaId } });
  if (!empresa || !empresa.ativa) return rep.code(400).send({ erro: "Cliente inválido" });

  // Limite de produções do plano no mês (0 = sem limite). Vale para o cliente; a equipe Viti passa.
  if (!ehEquipe(req.user)) {
    const plano = await coreDb.plano.findUnique({ where: { slug: empresa.plano } });
    if (plano?.producoesMes) {
      const usadas = await db.producao.count({ where: { empresaId, criadoEm: { gte: inicioDoMes() } } });
      if (usadas >= plano.producoesMes) return rep.code(403).send({ erro: `Seu plano ${plano.nome} inclui ${plano.producoesMes} produções por mês e todas já foram usadas. Fale com a Viti para ampliar.` });
    }
  }

  const pecas = pecasParaFormatos(dados.formatos as Formatos);
  if (pecas.length === 0) return rep.code(400).send({ erro: "Escolha pelo menos um formato" });

  const quando = dados.agendadaPara ? new Date(dados.agendadaPara) : null;
  const atraso = quando ? Math.max(0, quando.getTime() - Date.now()) : 0;
  const { empresaId: _, agendadaPara: __, aguardarAnexos, fonte, videoModo, formatoCarrossel, ...respostas } = dados;
  const temVideo = pecas.some((p) => p.tipo === "video");
  const modoVideo = temVideo ? await decidirVideoModo(empresaId, empresa.linhaEditorial, videoModo, fonte, respostas.tema) : null;
  const producao = await db.producao.create({
    data: {
      ...respostas,
      videoModo: modoVideo,
      formatoCarrossel: formatoCarrossel && formatoCarrossel !== "automatico" ? formatoCarrossel : null,
      fonte: fonte && Object.values(fonte).some(Boolean) ? fonte : undefined,
      empresaId,
      criadoPorId: req.user.id,
      agendadaPara: quando,
      status: atraso > 0 ? "agendada" : "gerando",
      pecas: { create: pecas.map((p) => ({ ...p, status: p.tipo === "video" && !modoVideo ? "aguardando_video" : "na_fila" })) },
    },
  });
  if (!aguardarAnexos) await iniciarProducao(producao.id, atraso);
  return { id: producao.id };
});

// Formato do Reels: escolha da produção > padrão do cliente > automático.
// Automático: opinião sobre um fato (link ou manchete) usa o clone; nos outros, reveza clone e narrado.
// Sem clone configurado vai narrado; sem voz do HeyGen, fica para o cliente gravar e enviar.
async function decidirVideoModo(empresaId: string, linha: unknown, escolha: string | undefined, fonte: { url?: string; titulo?: string } | undefined, tema = ""): Promise<"clone" | "narrado" | null> {
  const padrao = (linha as { reels?: { modo?: string } } | null)?.reels?.modo;
  const modo = escolha && escolha !== "automatico" ? escolha : padrao && padrao !== "automatico" ? padrao : "automatico";
  if (modo === "gravado") return null;
  const cfg = await db.configIA.findUnique({ where: { empresaId } });
  // Sem conexão de vídeo própria (nunca a de outra empresa), não há voz nem clone.
  if (!cfg?.heygenVozId || !(await credencialDaEmpresa(empresaId, cfg)).chave) return null;
  if (!cfg.heygenAvatarId) return "narrado";
  if (modo === "clone" || modo === "narrado") return modo;
  // Tema eleitoral: o automático não usa o apresentador digital (as redes restringem).
  if (termosEleitorais(tema, fonte?.titulo).length) return "narrado";
  if (fonte?.url || fonte?.titulo) return "clone";
  const ultimo = await db.producao.findFirst({ where: { empresaId, videoModo: { not: null } }, orderBy: { criadoEm: "desc" }, select: { videoModo: true } });
  return ultimo?.videoModo === "clone" ? "narrado" : "clone";
}

async function iniciarProducao(producaoId: string, atraso: number) {
  await filaGeracao.add("estrategia", { etapa: "estrategia", producaoId }, { delay: atraso, jobId: `estrategia-${producaoId}` });
}

// Começa a geração depois que os anexos subiram (jobId fixo: chamar duas vezes não duplica).
app.post("/api/producoes/:id/iniciar", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  if (p.estrategia) return { ok: true };
  await iniciarProducao(p.id, p.agendadaPara ? Math.max(0, p.agendadaPara.getTime() - Date.now()) : 0);
  return { ok: true };
});

// Reagendar pelo cronograma (arrastar ou "Alterar agendamento").
// Agendada: muda o horário da geração na fila. Já gerada e ainda não publicada: muda só a data no cronograma.
// Recusa produção gerando agora, publicada (toda ou em parte) e datas no passado.
app.patch("/api/producoes/:id/agenda", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  // null = volta para a data de criação (só para produção já gerada; usado no "Desfazer").
  const { agendadaPara } = z.object({ agendadaPara: z.iso.datetime({ offset: true }).nullable() }).parse(req.body);
  const quando = agendadaPara ? new Date(agendadaPara) : null;
  if (p.status === "publicada" || p.pecas.some((x) => x.status === "publicada"))
    return rep.code(409).send({ erro: "Esta produção já foi publicada e não pode mudar de data." });
  if (p.status === "gerando" || p.pecas.some((x) => x.status === "gerando"))
    return rep.code(409).send({ erro: "Esta produção está sendo preparada agora. Espere terminar para mudar a data." });

  if (p.status === "agendada") {
    if (!quando || quando.getTime() < Date.now() - 60_000) return rep.code(400).send({ erro: "Escolha um horário a partir de agora." });
    const atraso = Math.max(0, quando.getTime() - Date.now());
    const job = await filaGeracao.getJob(`estrategia-${p.id}`);
    if (job) try {
      const estado = await job.getState();
      if (estado === "delayed") await job.changeDelay(atraso);
      else if (estado === "waiting" || estado === "prioritized") {
        // Já saiu da espera mas ninguém pegou: volta para a espera com o novo horário (ou segue se for agora).
        if (atraso > 0) { await job.remove(); await iniciarProducao(p.id, atraso); }
      } else return rep.code(409).send({ erro: "Esta produção começou a ser preparada agora. Espere terminar para mudar a data." });
    } catch {
      return rep.code(409).send({ erro: "Esta produção começou a ser preparada agora. Espere terminar para mudar a data." });
    }
    // Sem tarefa na fila: ainda aguardando anexos; /iniciar usa a data nova.
  }
  const nova = await db.producao.update({ where: { id: p.id }, data: { agendadaPara: quando }, select: { id: true, agendadaPara: true, status: true } });
  return nova;
});

// --- Anexos da produção: mídias, referências e instruções que valem só para ela ---
const PAPEIS_ANEXO = ["midia", "referencia", "instrucao"] as const;
const VIDEOS: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };

app.get("/api/producoes/:id/anexos", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  const lista = await db.anexoProducao.findMany({ where: { producaoId: p.id, pecaId: null }, orderBy: { criadoEm: "asc" } });
  return {
    instrucoes: p.instrucoes ?? "",
    anexos: lista.map(({ caminho, texto, ...a }) => ({ ...a, arquivo: caminho ? `/api/anexos/${a.id}/arquivo` : null, trecho: texto?.slice(0, 200) ?? null })),
  };
});

app.patch("/api/producoes/:id/instrucoes", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  const { instrucoes } = z.object({ instrucoes: z.string().max(50_000) }).parse(req.body);
  await db.producao.update({ where: { id: p.id }, data: { instrucoes: instrucoes.trim() || null } });
  return { ok: true };
});

app.post("/api/producoes/:id/anexos", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await producaoDoPedido(req, (req.params as { id: string }).id);
  if (!p) return rep.code(404).send({ erro: "Produção não encontrada" });
  const papelOk = z.enum(PAPEIS_ANEXO).safeParse((req.query as { papel?: string }).papel);
  if (!papelOk.success) return rep.code(400).send({ erro: "Escolha o tipo do anexo" });
  const papel = papelOk.data;
  const pasta = pastaProducao(p.id);
  await mkdir(pasta, { recursive: true });
  let enviados = 0;
  for await (const parte of req.files()) {
    const ext = path.extname(parte.filename).toLowerCase();
    const nome = parte.filename.slice(0, 180);
    const video = VIDEOS[ext];
    if (video) {
      // Vídeo vai direto para o disco, sem passar pela memória.
      const caminho = `${randomUUID()}${ext}`;
      await pipeline(parte.file, createWriteStream(path.join(pasta, caminho)));
      if (parte.file.truncated) { await unlink(path.join(pasta, caminho)).catch(() => {}); return rep.code(400).send({ erro: `${parte.filename} passa de 500 MB.` }); }
      await db.anexoProducao.create({ data: { producaoId: p.id, papel, nome, mime: video, tamanho: parte.file.bytesRead, caminho } });
      enviados++; continue;
    }
    const mime = TIPOS_ACEITOS[ext];
    if (!mime) return rep.code(400).send({ erro: `Formato não aceito: ${parte.filename}. Use imagem, vídeo (MP4, MOV), PDF, Word ou texto.` });
    const dados = await parte.toBuffer();
    if (dados.length > LIMITE_ARQUIVO) return rep.code(400).send({ erro: `${parte.filename} passa de 25 MB.` });
    if (IMAGENS.includes(mime) && dados.length > LIMITE_IMAGEM) return rep.code(400).send({ erro: `${parte.filename} passa de 5 MB. Reduza a imagem e envie de novo.` });
    if (mime.startsWith("text/") || ext === ".docx") {
      const texto = ext === ".docx" ? (await mammoth.extractRawText({ buffer: dados })).value : dados.toString("utf8");
      await db.anexoProducao.create({ data: { producaoId: p.id, papel, nome, mime, tamanho: dados.length, texto } });
    } else {
      const caminho = `${randomUUID()}${ext}`;
      await writeFile(path.join(pasta, caminho), dados);
      await db.anexoProducao.create({ data: { producaoId: p.id, papel, nome, mime, tamanho: dados.length, caminho } });
    }
    enviados++;
  }
  return { enviados };
});

async function anexoDoPedido(req: FastifyRequest) {
  const a = await db.anexoProducao.findUnique({ where: { id: (req.params as { id: string }).id } });
  if (!a) return null;
  const p = await db.producao.findUnique({ where: { id: a.producaoId }, select: { empresaId: true } });
  return p && podeAcessarEmpresa(req.user, p.empresaId) ? a : null;
}

app.get("/api/anexos/:id/arquivo", { preHandler: exigeLogin }, async (req, rep) => {
  const a = await anexoDoPedido(req);
  if (!a?.caminho) return rep.code(404).send({ erro: "Arquivo não encontrado" });
  rep.header("Content-Type", a.mime).header("Cache-Control", "private, max-age=86400");
  return rep.send(createReadStream(path.join(pastaProducao(a.producaoId), a.caminho)));
});

app.delete("/api/anexos/:id", { preHandler: exigeLogin }, async (req, rep) => {
  const a = await anexoDoPedido(req);
  if (!a) return rep.code(404).send({ erro: "Anexo não encontrado" });
  const quadros = a.papel === "insight" && a.mime.startsWith("video/") && a.pecaId
    ? await db.anexoProducao.findMany({ where: { pecaId: a.pecaId, papel: "quadro", nome: { startsWith: `${a.nome} · ` } } }) : [];
  for (const x of [a, ...quadros]) {
    await db.anexoProducao.delete({ where: { id: x.id } });
    if (x.caminho) await unlink(path.join(pastaProducao(x.producaoId), x.caminho)).catch(() => {});
  }
  return { ok: true };
});

// --- Visão geral do root: contas, planos e uso do mês ---
function inicioDoMes() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); }

app.get("/api/admin/contas", { preHandler: exigeLogin }, async (req, rep) => {
  if (!ehEquipe(req.user)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const [empresas, planos, usuarios] = await Promise.all([
    coreDb.empresa.findMany({ orderBy: { nome: "asc" } }),
    coreDb.plano.findMany({ orderBy: { ordem: "asc" } }),
    coreDb.usuario.groupBy({ by: ["empresaId"], where: { papel: "cliente", ativo: true }, _count: true }),
  ]);
  const ini = inicioDoMes();
  const [doMes, total, ultima] = await Promise.all([
    db.producao.groupBy({ by: ["empresaId"], where: { criadoEm: { gte: ini } }, _count: true }),
    db.producao.groupBy({ by: ["empresaId"], _count: true }),
    db.producao.groupBy({ by: ["empresaId"], _max: { criadoEm: true } }),
  ]);
  const mapa = <T extends { empresaId: string | null }>(l: T[]) => new Map(l.map((x) => [x.empresaId, x]));
  const mMes = mapa(doMes), mTotal = mapa(total), mUlt = mapa(ultima), mUsu = mapa(usuarios);
  const planoDe = new Map(planos.map((p) => [p.slug, p]));
  const contas = empresas.map((e) => ({
    id: e.id, nome: e.nome, site: e.site, ativa: e.ativa, plano: e.plano, aprovacao: e.aprovacao, criadoEm: e.criadoEm,
    producoesMes: mMes.get(e.id)?._count ?? 0, limiteMes: planoDe.get(e.plano)?.producoesMes ?? 0,
    producoesTotal: mTotal.get(e.id)?._count ?? 0, ultimaProducao: mUlt.get(e.id)?._max.criadoEm ?? null,
    usuarios: mUsu.get(e.id)?._count ?? 0,
  }));
  const ativas = contas.filter((c) => c.ativa);
  const receita = ativas.reduce((s, c) => s + (planoDe.get(c.plano)?.precoCentavos ?? 0), 0);
  return {
    contas, planos,
    resumo: { contasAtivas: ativas.length, producoesMes: contas.reduce((s, c) => s + c.producoesMes, 0), receitaMensalCentavos: receita,
      perto: ativas.filter((c) => c.limiteMes && c.producoesMes >= c.limiteMes * 0.8).length },
  };
});

// --- Redes do cliente: quais usa e a conexão de cada uma ---
app.get("/api/redes/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
  const salvas = await db.redeConta.findMany({ where: { empresaId } });
  return {
    podeEditar: podeEditarMarca(req.user, empresaId),
    redes: IDS_REDES.map((id) => {
      const r = salvas.find((x) => x.rede === id);
      const conexao = REDES[id].conexao;
      return {
        id, nome: REDES[id].nome, campo: REDES[id].campo, conexao, nomeConexao: conexao ? PROVEDORES[conexao].nome : null,
        conexaoDisponivel: conexao ? provedorPronto(conexao) : false,
        // Instagram também conecta direto pelo login do Instagram (conta profissional sem Página do Facebook).
        alternativa: id === "instagram" ? { id: "instagram", nome: "Instagram", disponivel: provedorPronto("instagram") } : null,
        ativa: r?.ativa ?? false, perfil: r?.perfil ?? "", status: conexao ? (r?.status ?? "nao_conectada") : null,
        dados: dadosVisiveis(r?.dados, req.user), conectadoEm: r?.conectadoEm ?? null, expiraEm: r?.expiraEm ?? null,
      };
    }),
  };
});

app.put("/api/redes/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const { redes } = z.object({ redes: z.array(z.object({ id: z.enum(IDS_REDES), ativa: z.boolean(), perfil: z.string().trim().max(300).default("") })) }).parse(req.body);
  for (const r of redes) {
    await db.redeConta.upsert({
      where: { empresaId_rede: { empresaId, rede: r.id } },
      create: { empresaId, rede: r.id, ativa: r.ativa, perfil: r.perfil || null },
      update: { ativa: r.ativa, perfil: r.perfil || null },
    });
  }
  return { ok: true };
});

// Página que a janelinha de login mostra no fim. Avisa a tela de Configurações (BroadcastChannel funciona
// mesmo quando a rede corta o window.opener) e fecha sozinha. O script leva um nonce próprio por causa da CSP.
const NONCE_RETORNO = randomUUID().replace(/-/g, "");
const paginaRetorno = (ok: boolean, msg: string) => `<!doctype html><meta charset="utf-8"><title>Conexão</title>
<body style="font-family:system-ui;background:#0b0c0f;color:#f2f2f3;display:grid;place-items:center;height:100vh;margin:0;text-align:center">
<div><p style="font-size:18px">${msg.replace(/[<>&"]/g, "")}</p><p style="color:#a6a8ae">Esta janela fecha sozinha.</p></div>
<script nonce="${NONCE_RETORNO}">var m={vitiRede:${ok ? "true" : "false"}};try{new BroadcastChannel("viti-redes").postMessage(m)}catch(e){};try{window.opener&&window.opener.postMessage(m,location.origin)}catch(e){};setTimeout(function(){window.close()},${ok ? 1200 : 4000})</script></body>`;
const cspRetorno = `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${NONCE_RETORNO}'`;

// --- Isolamento entre contas na Meta ---
// Uma pessoa pode administrar Páginas de várias empresas (a equipe Viti, por exemplo). O login da Meta devolve todas.
// Enquanto a Página da empresa não é confirmada, a lista fica visível só para quem conectou e para a equipe Viti.
// Ao confirmar, a conta guarda só o token daquela Página: nada das outras Páginas, nem o token pessoal de quem conectou.
type DadosMeta = {
  paginas?: { id: string; nome: string; foto?: string | null; igId: string | null; igUser?: string | null; igFoto?: string | null }[];
  paginaId?: string | null; confirmada?: boolean; modo?: "instagram"; conectadoPor?: string; contaExternaIds?: string[];
};
type SegredoMeta = { token?: string; paginas?: { id: string; token: string; igId: string | null }[] };
const CAMPOS_INTERNOS = ["conectadoPor", "contaExternaIds"];
function dadosVisiveis(dados: unknown, u: Sessao) {
  if (!dados || typeof dados !== "object") return dados ?? null;
  const d = { ...(dados as DadosMeta & Record<string, unknown>) };
  const conectadoPorEle = d.conectadoPor === u.id;
  for (const k of CAMPOS_INTERNOS) delete d[k];
  if (d.paginas && d.confirmada === false && !conectadoPorEle && !ehEquipe(u)) return { ...d, paginas: [], paginaId: null, aguardandoEscolha: true };
  return d;
}
const metaConfirmada = (d: DadosMeta | null | undefined) => !!d && (d.confirmada === true || (d.confirmada === undefined && (d.paginas?.length ?? 0) <= 1));

// Grava a conexão da Meta nas duas redes. Com uma Página só, já fica confirmada.
async function salvarMeta(empresaId: string, m: Awaited<ReturnType<typeof contasMeta>>, conectadoPor: string) {
  const paginas = m.paginas.map(({ token, ...x }) => x);
  const unica = paginas.length === 1;
  const segredo: SegredoMeta = unica
    ? { paginas: m.paginas.map(({ id, token, igId }) => ({ id, token, igId })) }
    : { token: m.tokenUsuario, paginas: m.paginas.map(({ id, token, igId }) => ({ id, token, igId })) };
  const tokenCifrado = cifrar(JSON.stringify(segredo));
  for (const rede of ["instagram", "facebook"] as const) {
    const atual = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede } } });
    // Instagram conectado pelo login direto continua como está: para trocar, desconecte e conecte pelo Facebook.
    if (rede === "instagram" && atual?.status === "conectada" && (atual.dados as DadosMeta | null)?.modo === "instagram") continue;
    const anterior = (atual?.dados as DadosMeta | null)?.paginaId;
    const validas = rede === "instagram" ? paginas.filter((x) => x.igId) : paginas;
    const paginaId = validas.find((x) => x.id === anterior)?.id ?? validas[0]?.id ?? null;
    const dados: DadosMeta = { paginas, paginaId, confirmada: unica, conectadoPor, contaExternaIds: [m.usuarioMetaId] };
    const tempo = { expiraEm: unica ? null : m.expiraEm, conectadoEm: new Date() };
    await db.redeConta.upsert({
      where: { empresaId_rede: { empresaId, rede } },
      create: { empresaId, rede, ativa: false, status: "conectada", dados: dados as object, tokenCifrado, ...tempo },
      update: { status: "conectada", dados: dados as object, tokenCifrado, ...tempo },
    });
  }
}

// Confirma a Página desta empresa: guarda só o token dela e descarta as outras Páginas e o token pessoal.
app.post("/api/redes/:empresaId/meta/confirmar", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const { paginaId } = z.object({ paginaId: z.string().min(1) }).parse(req.body);
  const contas = await db.redeConta.findMany({ where: { empresaId, rede: { in: ["instagram", "facebook"] }, status: "conectada", tokenCifrado: { not: null } } });
  const meta = contas.filter((c) => (c.dados as DadosMeta | null)?.modo !== "instagram");
  if (!meta.length) return rep.code(404).send({ erro: "Facebook não conectado" });
  const d0 = meta[0].dados as DadosMeta;
  if (d0.confirmada === false && d0.conectadoPor !== req.user.id && !ehEquipe(req.user)) return rep.code(403).send({ erro: "A Página está sendo escolhida por quem fez a conexão." });
  const seg = JSON.parse(decifrar(meta[0].tokenCifrado!)) as SegredoMeta;
  const escolhida = seg.paginas?.find((x) => x.id === paginaId);
  const publica = d0.paginas?.find((x) => x.id === paginaId);
  if (!escolhida || !publica) return rep.code(404).send({ erro: "Página não encontrada nesta conexão" });
  const tokenCifrado = cifrar(JSON.stringify({ paginas: [escolhida] } satisfies SegredoMeta));
  for (const c of meta) {
    const d = c.dados as DadosMeta;
    await db.redeConta.update({ where: { id: c.id }, data: {
      tokenCifrado, expiraEm: null,
      status: c.rede === "instagram" && !publica.igId ? "nao_conectada" : "conectada",
      dados: { ...d, paginas: [publica], paginaId: c.rede === "instagram" && !publica.igId ? null : publica.id, confirmada: true } as object,
    } });
  }
  req.log.info({ empresaId }, "Página da Meta confirmada");
  return { ok: true, instagram: !!publica.igId };
});

// Relê as Páginas (nomes e fotos) com o token já guardado, sem abrir o login de novo.
app.post("/api/redes/:empresaId/meta/atualizar", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
  const contas = await db.redeConta.findMany({ where: { empresaId, rede: { in: ["instagram", "facebook"] }, status: "conectada", tokenCifrado: { not: null } } });
  const conta = contas.find((c) => (c.dados as DadosMeta | null)?.modo !== "instagram");
  if (!conta?.tokenCifrado) return rep.code(404).send({ erro: "Meta não conectada" });
  const seg = JSON.parse(decifrar(conta.tokenCifrado)) as SegredoMeta;
  const d = conta.dados as DadosMeta;
  if (seg.token && !metaConfirmada(d)) {
    const m = await paginasMeta(seg.token);
    await salvarMeta(empresaId, { tokenUsuario: seg.token, usuarioMetaId: d.contaExternaIds?.[0] ?? "", expiraEm: conta.expiraEm, paginas: m }, d.conectadoPor ?? req.user.id);
    return { ok: true };
  }
  // Confirmada: relê só a Página guardada, com o token dela. Conexões antigas com várias Páginas são reduzidas à escolhida.
  const escolhida = seg.paginas?.find((x) => x.id === d.paginaId) ?? seg.paginas?.[0];
  if (!escolhida) return rep.code(404).send({ erro: "Meta não conectada" });
  const { token, ...publica } = await paginaMeta(escolhida.id, escolhida.token);
  const tokenCifrado = cifrar(JSON.stringify({ paginas: [{ id: escolhida.id, token, igId: publica.igId }] } satisfies SegredoMeta));
  for (const c of contas.filter((x) => (x.dados as DadosMeta | null)?.modo !== "instagram")) {
    await db.redeConta.update({ where: { id: c.id }, data: { tokenCifrado, expiraEm: null, dados: { ...(c.dados as DadosMeta), paginas: [publica], paginaId: c.rede === "instagram" && !publica.igId ? null : publica.id, confirmada: true } as object } });
  }
  return { ok: true };
});

// Abre o login oficial da rede numa janela pequena; o cliente não sai da plataforma e a senha nunca passa por aqui.
app.get("/api/redes/conectar/:provedor", { preHandler: exigeLogin }, async (req, rep) => {
  const provedor = (req.params as { provedor: string }).provedor as Provedor;
  const { empresaId } = req.query as { empresaId?: string };
  rep.type("text/html").header("Content-Security-Policy", cspRetorno);
  if (!(provedor in PROVEDORES) || !empresaId) return rep.code(400).send(paginaRetorno(false, "Pedido de conexão inválido."));
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send(paginaRetorno(false, "Seu perfil não pode conectar redes desta conta."));
  if (!provedorPronto(provedor)) return rep.send(paginaRetorno(false, `A conexão com ${PROVEDORES[provedor].nome} ainda não foi liberada. A Viti está concluindo a aprovação do app nessa rede.`));
  const state = app.jwt.sign({ id: `rede|${empresaId}|${provedor}|${req.user.id}` }, { expiresIn: "15m" });
  return rep.redirect(urlAutorizacao(provedor, state));
});

app.get("/api/redes/retorno/:provedor", async (req, rep) => {
  const provedor = (req.params as { provedor: string }).provedor as Provedor;
  const q = req.query as { code?: string; state?: string; error?: string; error_description?: string };
  rep.type("text/html").header("Content-Security-Policy", cspRetorno);
  if (q.error) return rep.send(paginaRetorno(false, `A conexão foi cancelada: ${q.error_description ?? q.error}.`));
  let partes: string[];
  try { partes = (app.jwt.verify<{ id: string }>(q.state ?? "")).id.split("|"); } catch { return rep.code(400).send(paginaRetorno(false, "O link de conexão expirou. Tente de novo.")); }
  const [tipo, empresaId, prov, usuarioId] = partes;
  if (tipo !== "rede" || prov !== provedor || !q.code) return rep.code(400).send(paginaRetorno(false, "Pedido de conexão inválido."));
  try {
    const t = await trocarCodigo(provedor, q.code);
    if (provedor === "meta") {
      // Token longo + token de cada Página (não expira). Cada rede guarda a Página escolhida.
      const m = await contasMeta(t.token);
      if (!m.paginas.length) return rep.send(paginaRetorno(false, "Nenhuma Página do Facebook foi autorizada. Conecte de novo e marque a Página da empresa."));
      await salvarMeta(empresaId, m, usuarioId);
      return rep.send(paginaRetorno(true, m.paginas.length > 1 ? "Conectado. Agora confirme a Página desta empresa." : "Facebook e Instagram conectados."));
    }
    if (provedor === "instagram") {
      // Login direto pelo Instagram: a conta é a própria pessoa jurídica no Instagram, sem Página do Facebook.
      const ig = await contaInstagram(t.token);
      const dados: DadosMeta = {
        modo: "instagram", confirmada: true, conectadoPor: usuarioId, paginaId: ig.igId,
        paginas: [{ id: ig.igId, nome: ig.nome, foto: ig.igFoto, igId: ig.igId, igUser: ig.igUser, igFoto: ig.igFoto }],
        contaExternaIds: [ig.igId, t.usuarioId ?? ""].filter(Boolean),
      };
      const tokenCifrado = cifrar(JSON.stringify({ paginas: [{ id: ig.igId, token: ig.token, igId: ig.igId }] } satisfies SegredoMeta));
      await db.redeConta.upsert({
        where: { empresaId_rede: { empresaId, rede: "instagram" } },
        create: { empresaId, rede: "instagram", ativa: true, status: "conectada", dados: dados as object, tokenCifrado, expiraEm: ig.expiraEm, conectadoEm: new Date() },
        update: { status: "conectada", dados: dados as object, tokenCifrado, expiraEm: ig.expiraEm, conectadoEm: new Date() },
      });
      return rep.send(paginaRetorno(true, `Instagram @${ig.igUser} conectado.`));
    }
    if (provedor === "linkedin") {
      const paginas = await paginasLinkedin(t.token);
      if (!paginas.length) return rep.send(paginaRetorno(false, "Sua conta não administra nenhuma Página de empresa no LinkedIn."));
      const atual = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede: "linkedin" } } });
      const anterior = (atual?.dados as { paginaId?: string } | null)?.paginaId;
      const dados = { paginas, paginaId: paginas.find((x) => x.id === anterior)?.id ?? paginas[0].id };
      const tokenCifrado = cifrar(JSON.stringify({ token: t.token, renovar: t.renovar }));
      await db.redeConta.upsert({
        where: { empresaId_rede: { empresaId, rede: "linkedin" } },
        create: { empresaId, rede: "linkedin", ativa: true, status: "conectada", dados, tokenCifrado, expiraEm: t.expiraEm, conectadoEm: new Date() },
        update: { status: "conectada", dados, tokenCifrado, expiraEm: t.expiraEm, conectadoEm: new Date() },
      });
      return rep.send(paginaRetorno(true, "LinkedIn conectado."));
    }
    const dados = await dadosDaConta(provedor, t.token);
    const tokenCifrado = cifrar(JSON.stringify({ token: t.token, renovar: t.renovar }));
    for (const rede of IDS_REDES.filter((r) => REDES[r].conexao === provedor)) {
      await db.redeConta.upsert({
        where: { empresaId_rede: { empresaId, rede } },
        create: { empresaId, rede, ativa: false, status: "conectada", dados: dados as object, tokenCifrado, expiraEm: t.expiraEm, conectadoEm: new Date() },
        update: { status: "conectada", dados: dados as object, tokenCifrado, expiraEm: t.expiraEm, conectadoEm: new Date() },
      });
    }
    return rep.send(paginaRetorno(true, `${PROVEDORES[provedor].nome} conectado.`));
  } catch (e) {
    req.log.error(e);
    return rep.send(paginaRetorno(false, `Não deu para conectar: ${(e as Error).message}`));
  }
});

app.delete("/api/redes/:empresaId/conexao/:provedor", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId, provedor } = req.params as { empresaId: string; provedor: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const desligar = { status: "nao_conectada", tokenCifrado: null, dados: Prisma.DbNull, expiraEm: null, conectadoEm: null };
  if (provedor === "instagram" || provedor === "meta") {
    // Facebook e Instagram direto são conexões separadas: desligar uma não mexe na outra.
    const contas = await db.redeConta.findMany({ where: { empresaId, rede: { in: ["instagram", "facebook"] } } });
    const alvo = contas.filter((c) => ((c.dados as DadosMeta | null)?.modo === "instagram") === (provedor === "instagram"));
    await db.redeConta.updateMany({ where: { id: { in: alvo.map((c) => c.id) } }, data: desligar });
    return { ok: true };
  }
  const redes = IDS_REDES.filter((r) => REDES[r].conexao === provedor);
  await db.redeConta.updateMany({ where: { empresaId, rede: { in: redes } }, data: desligar });
  return { ok: true };
});

// --- Avisos da Meta: a pessoa removeu o app ou pediu a exclusão dos dados no Facebook/Instagram ---
// URLs para o painel da Meta:
//   Facebook: /api/redes/meta/desautorizar e /api/redes/meta/exclusao
//   Instagram (login direto): /api/redes/instagram/desautorizar e /api/redes/instagram/exclusao
// Apaga o token e os dados públicos de toda conexão daquela pessoa, em qualquer empresa.
async function esquecerContaMeta(origem: "meta" | "instagram", contaId: string) {
  const contas = await db.redeConta.findMany({ where: { rede: { in: ["instagram", "facebook"] }, tokenCifrado: { not: null } } });
  const alvo = contas.filter((c) => {
    const d = c.dados as DadosMeta | null;
    return ((d?.modo === "instagram") === (origem === "instagram")) && !!d?.contaExternaIds?.includes(contaId);
  });
  if (alvo.length) await db.redeConta.updateMany({ where: { id: { in: alvo.map((c) => c.id) } }, data: { status: "nao_conectada", tokenCifrado: null, dados: Prisma.DbNull, expiraEm: null, conectadoEm: null } });
  return alvo.length;
}
const segredoDoAviso = (origem: string) => (origem === "instagram" ? process.env.INSTAGRAM_APP_SECRET : process.env.META_APP_SECRET) ?? "";
app.post("/api/redes/:origem/desautorizar", async (req, rep) => {
  const { origem } = req.params as { origem: string };
  if (origem !== "meta" && origem !== "instagram") return rep.code(404).send({ erro: "Não encontrado" });
  const sr = lerSignedRequest(String((req.body as { signed_request?: string } | null)?.signed_request ?? ""), segredoDoAviso(origem));
  if (!sr?.user_id) return rep.code(400).send({ erro: "Aviso inválido" });
  const n = await esquecerContaMeta(origem, String(sr.user_id));
  req.log.info({ origem, conexoes: n }, "app removido pela pessoa na rede");
  return { ok: true };
});
app.post("/api/redes/:origem/exclusao", async (req, rep) => {
  const { origem } = req.params as { origem: string };
  if (origem !== "meta" && origem !== "instagram") return rep.code(404).send({ erro: "Não encontrado" });
  const sr = lerSignedRequest(String((req.body as { signed_request?: string } | null)?.signed_request ?? ""), segredoDoAviso(origem));
  if (!sr?.user_id) return rep.code(400).send({ erro: "Aviso inválido" });
  const n = await esquecerContaMeta(origem, String(sr.user_id));
  const codigo = randomUUID().slice(0, 8).toUpperCase();
  req.log.info({ origem, conexoes: n, codigo }, "exclusão de dados pedida na rede");
  // A Meta mostra o link e o código para a pessoa acompanhar o pedido.
  return { url: `https://www.vitimarketing.com.br/viticontent/exclusao-de-dados/?codigo=${codigo}`, confirmation_code: codigo };
});

// --- Anexos de uma peça (Refazer/ajuste): imagens, textos e vídeos curtos, até 15 por peça ---

// --- Publicação na Meta ---
// Escolhe qual Página (e o Instagram ligado a ela) cada rede usa.
app.put("/api/redes/:empresaId/pagina", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeEditarMarca(req.user, empresaId)) return rep.code(403).send({ erro: "Seu perfil não permite esta ação" });
  const { rede, paginaId } = z.object({ rede: z.enum(["instagram", "facebook", "linkedin"]), paginaId: z.string().min(1) }).parse(req.body);
  const conta = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede } } });
  const dados = conta?.dados as { paginas?: { id: string; igId: string | null }[] } | null;
  const pagina = dados?.paginas?.find((x) => x.id === paginaId);
  if (!conta || !pagina) return rep.code(404).send({ erro: "Página não encontrada nesta conexão" });
  const dm = dados as DadosMeta;
  if (rede !== "linkedin" && dm.confirmada === false && dm.conectadoPor !== req.user.id && !ehEquipe(req.user)) return rep.code(403).send({ erro: "A Página está sendo escolhida por quem fez a conexão." });
  if (rede === "instagram" && !pagina.igId) return rep.code(400).send({ erro: "Esta Página não tem um Instagram profissional ligado" });
  await db.redeConta.update({ where: { id: conta.id }, data: { dados: { ...dados, paginaId } } });
  return { ok: true };
});

// Imagens públicas dos posts (a Meta baixa daqui). Pasta com nome aleatório, sem listagem.
const PASTA_PUBLICA = path.join(DADOS_DIR, "publico");
app.get("/publico/:pasta/:arquivo", async (req, rep) => {
  const { pasta, arquivo } = req.params as { pasta: string; arquivo: string };
  if (!/^[a-f0-9-]{36}$/.test(pasta) || !/^(\d{1,2}\.jpg|capa\.jpg|video\.mp4)$/.test(arquivo)) return rep.code(404).send({ erro: "Não encontrado" });
  const caminho = path.join(PASTA_PUBLICA, pasta, arquivo);
  if (!existsSync(caminho)) return rep.code(404).send({ erro: "Não encontrado" });
  rep.header("Cache-Control", "public, max-age=86400");
  if (arquivo === "video.mp4") return enviarVideo(req, rep, caminho);
  return rep.type("image/jpeg").send(createReadStream(caminho));
});

async function credencialLinkedin(empresaId: string) {
  const conta = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede: "linkedin" } } });
  if (!conta || conta.status !== "conectada" || !conta.tokenCifrado) throw new Error("Conecte o LinkedIn em Configurações, passo 2.");
  const paginaId = (conta.dados as { paginaId?: string } | null)?.paginaId;
  if (!paginaId) throw new Error("Escolha a Página do LinkedIn em Configurações, passo 2.");
  const seg = JSON.parse(decifrar(conta.tokenCifrado)) as { token: string; renovar?: string | null };
  // Faltando menos de 10 dias (ou já vencido), renova sozinho se o LinkedIn deu refresh token.
  if (conta.expiraEm && conta.expiraEm.getTime() - Date.now() < 10 * 864e5 && seg.renovar) {
    const n = await renovarLinkedin(seg.renovar);
    if (n) {
      await db.redeConta.update({ where: { id: conta.id }, data: { tokenCifrado: cifrar(JSON.stringify({ token: n.token, renovar: n.renovar })), expiraEm: n.expiraEm } });
      return { paginaId, token: n.token };
    }
  }
  if (conta.expiraEm && conta.expiraEm < new Date()) throw new Error("A conexão com o LinkedIn venceu (dura 60 dias). Clique em Reconectar em Configurações, passo 2.");
  return { paginaId, token: seg.token };
}

async function credencialMeta(empresaId: string, rede: "instagram" | "facebook"): Promise<{ id: string; token: string; igId: string | null; via: Via }> {
  const conta = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId, rede } } });
  if (!conta || conta.status !== "conectada" || !conta.tokenCifrado) throw new Error(`Conecte o ${rede === "instagram" ? "Instagram" : "Facebook"} em Configurações, passo 2.`);
  const dados = conta.dados as DadosMeta | null;
  const seg = JSON.parse(decifrar(conta.tokenCifrado)) as SegredoMeta;
  if (dados?.modo === "instagram") {
    const p = seg.paginas?.[0];
    if (!p) throw new Error("Conecte o Instagram de novo em Configurações, passo 2.");
    if (conta.expiraEm && conta.expiraEm < new Date()) {
      await db.redeConta.update({ where: { id: conta.id }, data: { status: "expirada" } });
      throw new Error("A conexão com o Instagram venceu. Clique em Reconectar em Configurações, passo 2.");
    }
    // O token do login direto dura ~60 dias: renova sozinho quando faltam menos de 15.
    if (conta.expiraEm && conta.expiraEm.getTime() - Date.now() < 15 * 864e5) {
      try {
        const n = await renovarInstagram(p.token);
        p.token = n.token;
        await db.redeConta.update({ where: { id: conta.id }, data: { tokenCifrado: cifrar(JSON.stringify({ paginas: [p] })), expiraEm: n.expiraEm } });
      } catch { /* vale o token atual até vencer */ }
    }
    return { id: p.id, token: p.token, igId: p.igId ?? p.id, via: "instagram" };
  }
  if (!metaConfirmada(dados)) throw new Error("Confirme a Página desta empresa em Configurações, passo 2.");
  const pagina = seg.paginas?.find((x) => x.id === dados?.paginaId);
  if (!pagina) throw new Error("Escolha a Página em Configurações, passo 2.");
  if (rede === "instagram" && !pagina.igId) throw new Error("A Página escolhida não tem Instagram profissional ligado.");
  return { ...pagina, via: "facebook" };
}

app.get("/api/producoes/:id/publicacoes", { preHandler: exigeLogin }, async (req, rep) => {
  const p = await db.producao.findUnique({ where: { id: (req.params as { id: string }).id } });
  if (!p || !podeAcessarEmpresa(req.user, p.empresaId)) return rep.code(404).send({ erro: "Produção não encontrada" });
  const [publicacoes, contas] = await Promise.all([
    db.publicacao.findMany({ where: { producaoId: p.id }, orderBy: { criadoEm: "desc" } }),
    db.redeConta.findMany({ where: { empresaId: p.empresaId, rede: { in: ["instagram", "facebook", "linkedin", "site"] } } }),
  ]);
  const site = contas.find((x) => x.rede === "site");
  return {
    podePublicar: podeAprovar(req.user, p.empresaId),
    site: {
      configurado: site?.status === "conectada" && !!site.tokenCifrado && !!(site.dados as { cpanel?: unknown } | null)?.cpanel, dominio: site?.perfil ?? null,
      autores: ((site?.dados as { autoria?: { autores: { id: string; nome: string; padrao: boolean }[] } } | null)?.autoria?.autores ?? []).map(({ id, nome, padrao }) => ({ id, nome, padrao })),
      chamadas: ((site?.dados as { autoria?: { chamadas: { id: string; nome: string; titulo: string; texto: string; padrao: boolean }[] } } | null)?.autoria?.chamadas ?? []).map(({ id, nome, titulo, texto, padrao }) => ({ id, nome, titulo, texto, padrao })),
      opcoes: p.opcoesSite ?? {},
    },
    redes: ["instagram", "facebook", "linkedin"].map((rede) => {
      const c = contas.find((x) => x.rede === rede);
      const d = c?.dados as { paginaId?: string; paginas?: { id: string; nome: string; igUser?: string | null; instagram?: string | null; foto?: string | null; igFoto?: string | null }[] } | null;
      const pg = d?.paginas?.find((x) => x.id === d.paginaId);
      const ig = pg?.igUser ?? pg?.instagram;
      return {
        rede, ativa: c?.ativa ?? false, conectada: c?.status === "conectada" && !!pg && (rede === "linkedin" || metaConfirmada(d as DadosMeta)),
        conta: pg ? (rede === "instagram" ? (ig ? `@${ig}` : null) : pg.nome) : null,
        foto: pg ? (rede === "instagram" ? pg.igFoto ?? null : pg.foto ?? null) : null,
      };
    }),
    publicacoes: publicacoes.map(({ imagens, ...x }) => x),
  };
});

const NOME_REDE_PUB: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" };

// Publica o carrossel aprovado. O navegador manda os slides já em JPEG 1080x1350; a legenda é a do Instagram aprovada.
app.post("/api/pecas/:id/publicar", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (!podeAprovar(req.user, peca.producao.empresaId)) return rep.code(403).send({ erro: "Só quem aprova pode publicar" });
  if (peca.tipo !== "carrossel") return rep.code(400).send({ erro: "Por enquanto só o carrossel é publicado automaticamente" });
  if (!["aprovada", "publicada"].includes(peca.status)) return rep.code(409).send({ erro: "Aprove o carrossel antes de publicar" });
  if (!req.isMultipart()) return rep.code(400).send({ erro: "Envie as imagens dos slides" });

  let rede = "";
  const pasta = randomUUID();
  const dir = path.join(PASTA_PUBLICA, pasta);
  await mkdir(dir, { recursive: true });
  const imagens: string[] = [];
  for await (const parte of req.parts()) {
    if (parte.type === "field") { if (parte.fieldname === "rede") rede = String(parte.value); continue; }
    const dados = await parte.toBuffer();
    if (dados[0] !== 0xff || dados[1] !== 0xd8) return rep.code(400).send({ erro: "As imagens precisam ser JPEG" });
    if (dados.length > LIMITE_IMAGEM * 2) return rep.code(400).send({ erro: "Imagem grande demais" });
    if (imagens.length >= 10) return rep.code(400).send({ erro: "Máximo de 10 slides" });
    const nome = `${imagens.length + 1}.jpg`;
    await writeFile(path.join(dir, nome), dados);
    imagens.push(`${(process.env.URL_PUBLICA ?? "https://content.vitimarketing.com.br").replace(/\/$/, "")}/publico/${pasta}/${nome}`);
  }
  if (rede !== "instagram" && rede !== "facebook" && rede !== "linkedin") return rep.code(400).send({ erro: "Rede inválida" });
  // "publicando" há mais de 10 min = travou (servidor reiniciou no meio); libera nova tentativa.
  if (await db.publicacao.findFirst({ where: { pecaId: peca.id, rede, OR: [{ status: "publicada" }, { status: "publicando", criadoEm: { gt: new Date(Date.now() - 10 * 60_000) } }] } }))
    return rep.code(409).send({ erro: `Este carrossel já foi publicado (ou está sendo publicado) no ${NOME_REDE_PUB[rede]}` });

  // LinkedIn usa a legenda do LinkedIn quando existe; as outras redes, a do Instagram.
  const legendaLi = rede === "linkedin" ? await db.peca.findFirst({ where: { producaoId: peca.producaoId, tipo: "legenda", rede: "linkedin" } }) : null;
  const legenda = legendaLi ?? await db.peca.findFirst({ where: { producaoId: peca.producaoId, tipo: "legenda", rede: "instagram" } });
  if (legenda && !["aprovada", "publicada"].includes(legenda.status)) return rep.code(409).send({ erro: `Aprove a legenda do ${legenda.rede === "linkedin" ? "LinkedIn" : "Instagram"} antes de publicar` });
  const c = legenda?.conteudo as { texto?: string; hashtags?: string[] } | null;
  const texto = rede === "linkedin"
    ? textoLinkedin(c?.texto ?? "", c?.hashtags ?? [])
    : [c?.texto ?? "", (c?.hashtags ?? []).map((h) => `#${h}`).join(" ")].filter(Boolean).join("\n\n");

  const pub = await db.publicacao.create({ data: { producaoId: peca.producaoId, pecaId: peca.id, rede, status: "publicando", imagens, usuarioId: req.user.id } });
  try {
    let r: { id: string; link: string | null };
    if (rede === "linkedin") {
      const li = await credencialLinkedin(peca.producao.empresaId);
      const jpegs = await Promise.all(imagens.map((_, i) => readFile(path.join(dir, `${i + 1}.jpg`))));
      const titulo = (await db.producao.findUnique({ where: { id: peca.producaoId } }))?.titulo || "Carrossel";
      r = await publicarLinkedin(li.paginaId, li.token, await pdfDosSlides(jpegs), titulo, texto);
    } else {
      const pg = await credencialMeta(peca.producao.empresaId, rede);
      r = rede === "instagram" ? await publicarInstagram(pg.igId!, pg.token, imagens, texto, pg.via) : await publicarFacebook(pg.id, pg.token, imagens, texto);
    }
    await db.publicacao.update({ where: { id: pub.id }, data: { status: "publicada", externoId: r.id, link: r.link } });
    await db.peca.updateMany({ where: { id: { in: [peca.id, ...(legenda ? [legenda.id] : [])] } }, data: { status: "publicada" } });
    await atualizarStatusProducao(peca.producaoId);
    req.log.info({ pecaId: peca.id, rede, externoId: r.id }, "publicado");
    return { ok: true, link: r.link };
  } catch (e) {
    const erro = (e as Error).message;
    await db.publicacao.update({ where: { id: pub.id }, data: { status: "erro", erro } });
    req.log.error({ pecaId: peca.id, rede, erro }, "falha ao publicar");
    return rep.code(502).send({ erro });
  }
});

// --- Vídeo montado (opinião com clone ou narrado) ---
// MP4 com suporte a Range (o navegador e a Meta pedem por partes).
function enviarVideo(req: FastifyRequest, rep: any, caminho: string) {
  const total = statSync(caminho).size;
  const range = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range ?? ""));
  rep.header("Accept-Ranges", "bytes").type("video/mp4");
  if (!range) return rep.header("Content-Length", total).send(createReadStream(caminho));
  const ini = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
  const fim = range[1] && range[2] ? Math.min(Number(range[2]), total - 1) : total - 1;
  if (ini >= total || ini > fim) return rep.code(416).header("Content-Range", `bytes */${total}`).send();
  return rep.code(206).header("Content-Range", `bytes ${ini}-${fim}/${total}`).header("Content-Length", fim - ini + 1).send(createReadStream(caminho, { start: ini, end: fim }));
}
const arquivoDoVideo = (peca: { id: string; versao: number; producaoId: string }, nome: string) =>
  path.join(pastaProducao(peca.producaoId), "video", `${peca.id}-v${peca.versao}`, nome);

app.get("/api/pecas/:id/video", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
  const caminho = arquivoDoVideo(peca, "final.mp4");
  if (!existsSync(caminho)) return rep.code(404).send({ erro: "O vídeo ainda não foi montado" });
  if ((req.query as { baixar?: string }).baixar) rep.header("Content-Disposition", `attachment; filename="${(peca.producao.titulo || "video").normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").toLowerCase().slice(0, 60) || "video"}-reels.mp4"`);
  return enviarVideo(req, rep, caminho);
});
app.get("/api/pecas/:id/video/capa", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
  const caminho = arquivoDoVideo(peca, "capa.jpg");
  if (!existsSync(caminho)) return rep.code(404).send({ erro: "Sem capa" });
  return rep.type("image/jpeg").send(createReadStream(caminho));
});

// Legenda SRT e transcrição do vídeo (texto exato do roteiro), para subir nas redes e no site.
for (const [rota, nome, tipo, sufixo] of [["legenda.srt", "legenda.srt", "application/x-subrip; charset=utf-8", "legenda.srt"], ["transcricao.txt", "transcricao.txt", "text/plain; charset=utf-8", "transcricao.txt"]] as const) {
  app.get(`/api/pecas/:id/video/${rota}`, { preHandler: exigeLogin }, async (req, rep) => {
    const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
    if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
    const caminho = arquivoDoVideo(peca, nome);
    if (!existsSync(caminho)) return rep.code(404).send({ erro: "Monte o vídeo de novo para gerar este arquivo" });
    const base = (peca.producao.titulo || "video").normalize("NFD").replace(/[^\w -]/g, "").trim().replace(/\s+/g, "-").toLowerCase().slice(0, 60) || "video";
    return rep.type(tipo).header("Content-Disposition", `attachment; filename="${base}-${sufixo}"`).send(await readFile(caminho));
  });
}

// Publicação segura: descrição pronta por rede (resumo, fontes, aviso), arquivos de legenda, marcação VideoObject
// e, só para a equipe, a lista de conferência com os rótulos de cada rede.
app.get("/api/pecas/:id/publicacao-segura", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
  const c = peca.conteudo as { modo?: string; roteiro?: Partial<RoteiroVideo>; render?: { status?: string; duracao?: number } } | null;
  const roteiro = c?.roteiro ?? null;
  const apresentador = usaApresentador(c?.modo);
  const fontes = fontesDoVideo(roteiro, peca.producao.fonte as FonteProducao);
  const formatos = (peca.producao.formatos ?? {}) as Formatos;
  const redes: RedeVideo[] = [];
  if (formatos.instagram?.includes("reels")) redes.push("instagram", "facebook");
  if (formatos.youtube?.includes("shorts")) redes.push("youtube");
  if (formatos.tiktok?.includes("video")) redes.push("tiktok");
  const legendas = await db.peca.findMany({ where: { producaoId: peca.producaoId, tipo: "legenda" } });
  const legendaDe = (rede: RedeVideo) => legendas.find((l) => l.rede === (rede === "facebook" ? "instagram" : rede))?.conteudo as { titulo?: string; texto?: string; hashtags?: string[] } | null;
  const descricoes = Object.fromEntries(redes.map((rede) => {
    const l = legendaDe(rede);
    return [rede, { titulo: rede === "youtube" ? l?.titulo ?? null : null, texto: descricaoDoVideo({ rede, texto: l?.texto ?? "", hashtags: l?.hashtags, resumo: roteiro?.resumo, fontes, apresentador }) }];
  }));
  const temSrt = existsSync(arquivoDoVideo(peca, "legenda.srt"));
  const temTranscricao = existsSync(arquivoDoVideo(peca, "transcricao.txt"));

  // VideoObject: autor real cadastrado no site (Integrações > Site) e o vídeo publicado.
  const site = await db.redeConta.findUnique({ where: { empresaId_rede: { empresaId: peca.producao.empresaId, rede: "site" } } });
  const autor = autorEscolhido((site?.dados as { autoria?: Autoria } | null)?.autoria, (peca.producao.opcoesSite as OpcoesSite | null)?.autorId);
  const empresa = await coreDb.empresa.findUnique({ where: { id: peca.producao.empresaId } });
  const pubs = await db.publicacao.findMany({ where: { pecaId: peca.id, status: "publicada" }, orderBy: { criadoEm: "asc" } });
  const publicada = pubs[0] ?? null;
  const schema = publicada && roteiro?.fala && c?.render?.status === "pronto"
    ? videoObject({
        nome: peca.producao.titulo || roteiro.titulo || "Vídeo", descricao: roteiro.resumo || peca.producao.titulo,
        capaUrl: String((publicada.imagens as string[] | null)?.[0] ?? "").replace(/video\.mp4$/, "capa.jpg"),
        videoUrl: (publicada.imagens as string[] | null)?.[0] ?? publicada.link ?? "", duracao: c.render.duracao ?? 60, publicadoEm: publicada.criadoEm,
        autor: autor ? { nome: autor.nome, cargo: autor.cargo || null, url: autor.perfilUrl } : null,
        empresa: { nome: empresa?.nome ?? "", site: site?.perfil ? (site.perfil.startsWith("http") ? site.perfil : `https://${site.perfil}`) : null },
        transcricao: roteiro.fala,
      })
    : null;

  const resposta: Record<string, unknown> = {
    apresentador, redes, descricoes, fontes, arquivos: { srt: temSrt, transcricao: temTranscricao },
    schema: schema ? `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>` : null,
    autor: autor?.nome ?? null,
  };
  if (!sessaoDaEquipe(req.user as { papel?: string })) return resposta;

  // Lista de conferência (só equipe): o que a plataforma já garantiu e o que ainda é manual em cada rede.
  type Item = { item: string; estado: "ok" | "manual" | "pendente" | "nao_se_aplica"; detalhe: string };
  const cenas = roteiro?.cenas ?? [];
  const provas = cenas.filter((x) => x.tipo === "destaque_fonte" || x.tipo === "prova_fonte" || x.tipo === "fonte").length;
  const fatos = roteiro?.fontes ?? [];
  const rotuloDe = (rede: RedeVideo): Item => {
    const nome = { instagram: "Instagram / Reels: Informações de IA", facebook: "Facebook: rótulo de IA", youtube: "YouTube: conteúdo alterado ou sintético", tiktok: "TikTok: conteúdo gerado por IA" }[rede];
    if (!apresentador) return { item: nome, estado: "nao_se_aplica", detalhe: "Vídeo sem o apresentador digital." };
    const pub = pubs.find((x) => x.rede === rede);
    const rot = (pub?.etapas as { rotuloIA?: string } | null)?.rotuloIA;
    if (rede === "instagram" && !pub) return { item: nome, estado: "ok", detalhe: "Vai marcado automaticamente ao publicar por aqui. Publicando pelo app: " + ROTULO_MANUAL.instagram };
    if (rot === "aplicado") return { item: nome, estado: "ok", detalhe: "Pedido pela API na publicação. Confira no post." };
    return { item: nome, estado: "manual", detalhe: ROTULO_MANUAL[rede] };
  };
  const grupos: { grupo: string; itens: Item[] }[] = [
    { grupo: "1. Roteiro e transparência", itens: [
      { item: "Fatos e fontes primárias conferidos antes de gravar", estado: !roteiro ? "pendente" : fatos.every((f) => f.noMaterial && f.fonte) ? "ok" : "pendente",
        detalhe: fatos.length ? `${fatos.length} ${fatos.length === 1 ? "fato conferido" : "fatos conferidos"}${fatos.some((f) => !f.primaria) ? "; há fonte que não é a origem do dado" : ""}.` : "A fala não traz dado verificável." },
      { item: "Prova visual das fontes na edição", estado: provas ? "ok" : fontes.length ? "pendente" : "nao_se_aplica", detalhe: provas ? `${provas} ${provas === 1 ? "cena mostra" : "cenas mostram"} o print da fonte.` : fontes.length ? "Nenhuma cena mostra o print da fonte: peça ajuste." : "Sem fonte com link." },
      { item: "Aviso de transparência na descrição", estado: apresentador ? "ok" : "nao_se_aplica", detalhe: apresentador ? `Entra sozinho em toda descrição: "${AVISO_AVATAR}."` : "Vídeo sem o apresentador digital." },
    ] },
    { grupo: "2. Rotulagem nas plataformas", itens: [
      ...redes.map(rotuloDe),
      { item: "Sem tema eleitoral ou político restrito", estado: apresentador ? "ok" : "nao_se_aplica", detalhe: apresentador ? "Conferido no roteiro; tema restrito para antes de gravar." : "Vídeo sem o apresentador digital." },
    ] },
    { grupo: "3. SEO, GEO e estrutura de fontes", itens: [
      { item: "Legenda revisada (SRT) e transcrição", estado: temSrt && temTranscricao ? "ok" : "pendente", detalhe: temSrt ? "Geradas do texto exato do roteiro. No YouTube, suba o SRT em Legendas." : "Monte o vídeo de novo para gerar os arquivos." },
      { item: "Descrição com resumo em 2 linhas e lista de fontes", estado: roteiro?.resumo ? "ok" : "pendente", detalhe: `${fontes.length} ${fontes.length === 1 ? "fonte listada" : "fontes listadas"} na descrição.` },
      { item: "Autor real no VideoObject (site)", estado: autor ? (schema ? "ok" : "pendente") : "pendente", detalhe: autor ? (schema ? `Criador: ${autor.nome}. Cole o código no artigo onde o vídeo entrar.` : `Criador: ${autor.nome}. O código sai depois da primeira publicação.`) : "Cadastre o autor em Integrações > Site para o vídeo levar o nome real." },
    ] },
  ];
  return { ...resposta, checklist: grupos };
});

// Monta de novo a mesma versão do roteiro (ex.: depois de instalar a chave do HeyGen ou trocar o clone).
app.post("/api/pecas/:id/remontar", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
  const c = peca.conteudo as { roteiro?: unknown; render?: Record<string, unknown> } | null;
  if (!c?.roteiro) return rep.code(409).send({ erro: "O roteiro ainda não foi escrito" });
  if (["aprovada", "publicada"].includes(peca.status)) return rep.code(409).send({ erro: "Reabra o vídeo antes de montar de novo" });
  const tarefa = novaTarefa();
  const anterior = retrato(peca);
  await db.peca.update({ where: { id: peca.id }, data: { status: "gerando", erro: null, tarefa, anterior: (anterior ?? Prisma.DbNull) as Prisma.InputJsonValue, conteudo: { ...c, render: { status: "na_fila", etapa: "Na fila da montagem" } } as object } });
  await filaVideo.add("montar", { pecaId: peca.id, versao: peca.versao, tarefa }, { jobId: `video-${peca.id}-${tarefa}`, attempts: 1, removeOnComplete: true, removeOnFail: true });
  await atualizarStatusProducao(peca.producaoId);
  return { ok: true };
});

// Publica o vídeo aprovado como Reels no Instagram ou vídeo na Página do Facebook, com a legenda aprovada.
app.post("/api/pecas/:id/publicar-video", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca || peca.tipo !== "video") return rep.code(404).send({ erro: "Vídeo não encontrado" });
  if (!podeAprovar(req.user, peca.producao.empresaId)) return rep.code(403).send({ erro: "Só quem aprova pode publicar" });
  if (!["aprovada", "publicada"].includes(peca.status)) return rep.code(409).send({ erro: "Aprove o vídeo antes de publicar" });
  const { rede } = z.object({ rede: z.enum(["instagram", "facebook"]) }).parse(req.body);
  const final = arquivoDoVideo(peca, "final.mp4");
  if (!existsSync(final)) return rep.code(409).send({ erro: "O vídeo não está montado" });
  if (await db.publicacao.findFirst({ where: { pecaId: peca.id, rede, OR: [{ status: "publicada" }, { status: "publicando", criadoEm: { gt: new Date(Date.now() - 15 * 60_000) } }] } }))
    return rep.code(409).send({ erro: `Este vídeo já foi publicado (ou está sendo publicado) no ${rede === "instagram" ? "Instagram" : "Facebook"}` });
  const legenda = await db.peca.findFirst({ where: { producaoId: peca.producaoId, tipo: "legenda", rede: "instagram" } });
  if (legenda && !["aprovada", "publicada"].includes(legenda.status)) return rep.code(409).send({ erro: "Aprove a legenda do Instagram antes de publicar" });
  const lc = legenda?.conteudo as { texto?: string; hashtags?: string[] } | null;
  // Descrição com a lista de fontes e, no vídeo com o apresentador digital, o aviso de transparência (transparencia.ts).
  const cv = peca.conteudo as { modo?: string; roteiro?: Partial<RoteiroVideo> } | null;
  const apresentador = usaApresentador(cv?.modo);
  const texto = descricaoDoVideo({ rede, texto: lc?.texto ?? "", hashtags: lc?.hashtags, resumo: cv?.roteiro?.resumo, fontes: fontesDoVideo(cv?.roteiro, peca.producao.fonte as FonteProducao), apresentador });

  const pasta = randomUUID();
  await mkdir(path.join(PASTA_PUBLICA, pasta), { recursive: true });
  await copyFile(final, path.join(PASTA_PUBLICA, pasta, "video.mp4"));
  const temCapa = existsSync(arquivoDoVideo(peca, "capa.jpg"));
  if (temCapa) await copyFile(arquivoDoVideo(peca, "capa.jpg"), path.join(PASTA_PUBLICA, pasta, "capa.jpg"));
  const base = `${(process.env.URL_PUBLICA ?? "https://content.vitimarketing.com.br").replace(/\/$/, "")}/publico/${pasta}`;
  const pub = await db.publicacao.create({ data: { producaoId: peca.producaoId, pecaId: peca.id, rede, status: "publicando", imagens: [`${base}/video.mp4`], usuarioId: req.user.id } });
  try {
    const pg = await credencialMeta(peca.producao.empresaId, rede);
    const r = rede === "instagram"
      ? await publicarReelInstagram(pg.igId!, pg.token, `${base}/video.mp4`, texto, temCapa ? `${base}/capa.jpg` : undefined, pg.via, apresentador)
      : { ...(await publicarVideoFacebook(pg.id, pg.token, `${base}/video.mp4`, texto)), rotulo: apresentador ? "manual" as const : null };
    await db.publicacao.update({ where: { id: pub.id }, data: { status: "publicada", externoId: r.id, link: r.link, ...(r.rotulo ? { etapas: { rotuloIA: r.rotulo } } : {}) } });
    await db.peca.update({ where: { id: peca.id }, data: { status: "publicada" } });
    if (legenda && rede === "instagram") await db.peca.update({ where: { id: legenda.id }, data: { status: "publicada" } });
    await atualizarStatusProducao(peca.producaoId);
    req.log.info({ pecaId: peca.id, rede, externoId: r.id, rotulo: r.rotulo }, "vídeo publicado");
    // rótulo de IA que a rede não aceitou pela API: a equipe marca no app (o cliente não vê este aviso)
    return { ok: true, link: r.link, ...(r.rotulo === "manual" ? { aviso: `Rótulo de IA pendente: ${ROTULO_MANUAL[rede]}` } : {}) };
  } catch (e) {
    const erro = (e as Error).message;
    await db.publicacao.update({ where: { id: pub.id }, data: { status: "erro", erro } });
    req.log.error({ pecaId: peca.id, rede, erro }, "falha ao publicar vídeo");
    return rep.code(502).send({ erro });
  }
});

// --- Clone e voz do HeyGen por cliente ---
const HOSTS_FOTO = /(^|\.)(heygen\.ai|heygen\.com|cloudfront\.net)$/i;
app.get("/api/heygen-foto", { preHandler: exigeLogin }, async (req, rep) => {
  if (!ehRoot(req.user)) return rep.code(404).send({ erro: "Não encontrado" });
  let url: URL;
  try { url = new URL(String((req.query as { u?: string }).u ?? "")); } catch { return rep.code(400).send({ erro: "Endereço inválido" }); }
  if (url.protocol !== "https:" || !HOSTS_FOTO.test(url.hostname)) return rep.code(400).send({ erro: "Endereço inválido" });
  const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const tipo = r?.headers.get("content-type") ?? "";
  if (!r?.ok || !tipo.startsWith("image/")) return rep.code(502).send({ erro: "Foto indisponível" });
  const dados = Buffer.from(await r.arrayBuffer());
  if (dados.length > 10 * 1024 * 1024) return rep.code(502).send({ erro: "Foto indisponível" });
  return rep.header("Content-Type", tipo).header("Cache-Control", "private, max-age=3600").send(dados);
});
// Só o root da Viti vê e altera (os outros recebem 404, como se a rota não existisse).
// Isolamento: cada empresa usa só a própria conexão (credencial.ts). A resposta nunca traz a chave,
// e a tela de um cliente sem conexão mostra "não configurado", sem citar a conta da Viti.
async function empresaDoClone(req: FastifyRequest, rep: any) {
  if (!ehRoot(req.user)) { rep.code(404).send({ erro: "Não encontrado" }); return null; }
  const { empresaId } = req.params as { empresaId: string };
  const empresa = await coreDb.empresa.findUnique({ where: { id: empresaId }, select: { id: true } });
  if (!empresa) { rep.code(404).send({ erro: "Não encontrado" }); return null; }
  return empresa.id;
}
const escolhaDe = (c: { heygenAvatarId?: string | null; heygenAvatarNome?: string | null; heygenVozId?: string | null; heygenVozNome?: string | null } | null) =>
  ({ avatarId: c?.heygenAvatarId ?? null, avatarNome: c?.heygenAvatarNome ?? null, vozId: c?.heygenVozId ?? null, vozNome: c?.heygenVozNome ?? null });

app.get("/api/heygen/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const empresaId = await empresaDoClone(req, rep);
  if (!empresaId) return;
  let c = await db.configIA.findUnique({ where: { empresaId } });
  const cred = await credencialDaEmpresa(empresaId, c);
  // Sem conexão própria, uma escolha antiga (de outra conta) não vale: limpa.
  if (!cred.chave && (c?.heygenAvatarId || c?.heygenVozId)) c = await db.configIA.update({ where: { empresaId }, data: SEM_ESCOLHA });
  const conexao = { estado: cred.chave ? "conectada" : "nao_configurada", origem: cred.origem, conta: cred.origem === "propria" ? c?.heygenConta ?? null : null };
  const base = { podeEditar: true, escolha: escolhaDe(c), conexao };
  if (!cred.chave) return { ...base, pronto: false, avatares: [], vozes: [] };
  try {
    const [avatares, vozes] = await Promise.all([listarAvatares(cred.chave), listarVozes(cred.chave)]);
    // Fotos dos avatares passam pelo servidor (a página não carrega nada do fornecedor).
    return { ...base, pronto: true, avatares: avatares.map((a) => ({ ...a, foto: a.foto ? `/api/heygen-foto?u=${encodeURIComponent(a.foto)}` : null })), vozes };
  } catch (e) {
    return { ...base, pronto: true, avatares: [], vozes: [], erro: (e as Error).message };
  }
});
// Escolha do clone e da voz: só vale o que existe na conta conectada desta empresa.
app.put("/api/heygen/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const empresaId = await empresaDoClone(req, rep);
  if (!empresaId) return;
  const d = z.object({ avatarId: z.string().max(120).nullable(), avatarNome: z.string().max(200).nullable(), vozId: z.string().max(120).nullable(), vozNome: z.string().max(200).nullable() }).parse(req.body);
  const { chave } = await credencialDaEmpresa(empresaId);
  if (!chave && (d.avatarId || d.vozId)) return rep.code(409).send({ erro: "Esta conta ainda não tem a conexão de vídeo própria. Conecte a chave primeiro." });
  if (chave && (d.avatarId || d.vozId)) {
    let avatares: Awaited<ReturnType<typeof listarAvatares>> = [], vozes: Awaited<ReturnType<typeof listarVozes>> = [];
    try { [avatares, vozes] = await Promise.all([d.avatarId ? listarAvatares(chave) : [], d.vozId ? listarVozes(chave) : []]); }
    catch (e) { return rep.code(502).send({ erro: `Não foi possível conferir a conta conectada: ${(e as Error).message}` }); }
    const a = d.avatarId ? avatares.find((x) => x.id === d.avatarId) : null;
    const v = d.vozId ? vozes.find((x) => x.id === d.vozId) : null;
    // A voz padrão de um clone pode não aparecer na lista de vozes privadas; vale se for a do clone escolhido.
    const vozDoClone = !!d.vozId && avatares.some((x) => x.vozPadrao === d.vozId);
    if (d.avatarId && !a) return rep.code(400).send({ erro: "Este clone não pertence à conta conectada desta empresa." });
    if (d.vozId && !v && !vozDoClone) return rep.code(400).send({ erro: "Esta voz não pertence à conta conectada desta empresa." });
    d.avatarNome = a?.nome ?? null;
    d.vozNome = v?.nome ?? (d.vozId ? d.vozNome ?? "voz padrão do clone" : null);
  }
  const data = { heygenAvatarId: d.avatarId, heygenAvatarNome: d.avatarNome, heygenVozId: d.vozId, heygenVozNome: d.vozNome };
  await db.configIA.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  return { ok: true, escolha: escolhaDe(data) };
});
// Chave da API da própria empresa: testada na hora, guardada cifrada e nunca devolvida.
// null desconecta: o cliente volta a "não configurado" (não passa a usar nenhuma outra conta).
app.put("/api/heygen/:empresaId/chave", { preHandler: exigeLogin }, async (req, rep) => {
  const empresaId = await empresaDoClone(req, rep);
  if (!empresaId) return;
  const { chave } = z.object({ chave: z.string().trim().min(10).max(400).nullable() }).parse(req.body);
  if (!chave) {
    // Troca de conta: os ids de clone e voz da conta anterior deixam de valer.
    const data = { heygenChave: null, heygenConta: null, ...SEM_ESCOLHA };
    await db.configIA.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
    return { ok: true };
  }
  let nome: string | null = null;
  try {
    const eu: any = await contaHeygen(chave);
    nome = String(eu?.email ?? eu?.username ?? eu?.name ?? "").slice(0, 180) || null;
  } catch (e) {
    return rep.code(400).send({ erro: `A chave não foi aceita: ${(e as Error).message}` });
  }
  const data = { heygenChave: cifrar(chave), heygenConta: nome, ...SEM_ESCOLHA };
  await db.configIA.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  req.log.info({ empresaId }, "conexão de vídeo própria conectada");
  return { ok: true, conta: nome };
});

const LIMITE_INSIGHTS = 15;
const LIMITE_VIDEO_CURTO = 100 * 1024 * 1024;

app.get("/api/pecas/:id/anexos", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  const lista = await db.anexoProducao.findMany({ where: { pecaId: peca.id, papel: "insight" }, orderBy: { criadoEm: "asc" } });
  return { limite: LIMITE_INSIGHTS, anexos: lista.map(({ caminho, texto, ...a }) => ({ ...a, arquivo: caminho ? `/api/anexos/${a.id}/arquivo` : null, trecho: texto?.slice(0, 160) ?? null })) };
});

app.post("/api/pecas/:id/anexos", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  const base = { producaoId: peca.producaoId, pecaId: peca.id };
  const usados = await db.anexoProducao.count({ where: { pecaId: peca.id, papel: "insight" } });
  const pasta = pastaProducao(peca.producaoId);
  await mkdir(pasta, { recursive: true });
  // Texto colado (JSON) ou arquivos (multipart). Quadros de vídeo chegam com o campo "quadroDe" e não contam no limite.
  if (!req.isMultipart()) {
    if (usados >= LIMITE_INSIGHTS) return rep.code(400).send({ erro: `Limite de ${LIMITE_INSIGHTS} materiais nesta peça.` });
    const { nome, texto } = z.object({ nome: z.string().trim().min(1).max(180).default("Texto"), texto: z.string().trim().min(3).max(50_000) }).parse(req.body);
    return db.anexoProducao.create({ data: { ...base, papel: "insight", nome, tamanho: texto.length, texto } });
  }
  let novos = 0;
  let quadroDe: string | null = null;
  for await (const parte of req.parts()) {
    if (parte.type === "field") { if (parte.fieldname === "quadroDe") quadroDe = String(parte.value).slice(0, 180); continue; }
    const ext = path.extname(parte.filename).toLowerCase();
    const nome = parte.filename.slice(0, 180);
    if (!quadroDe && usados + novos >= LIMITE_INSIGHTS) { parte.file.resume(); return rep.code(400).send({ erro: `Limite de ${LIMITE_INSIGHTS} materiais nesta peça. Remova algum para enviar outro.` }); }
    const video = VIDEOS[ext];
    if (video) {
      const caminho = `${randomUUID()}${ext}`;
      await pipeline(parte.file, createWriteStream(path.join(pasta, caminho)));
      if (parte.file.truncated || parte.file.bytesRead > LIMITE_VIDEO_CURTO) { await unlink(path.join(pasta, caminho)).catch(() => {}); return rep.code(400).send({ erro: `${parte.filename} passa de 100 MB. Envie um vídeo curto.` }); }
      await db.anexoProducao.create({ data: { ...base, papel: "insight", nome, mime: video, tamanho: parte.file.bytesRead, caminho } });
      novos++; continue;
    }
    const mime = TIPOS_ACEITOS[ext];
    if (!mime || ext === ".gif") return rep.code(400).send({ erro: `Formato não aceito: ${parte.filename}. Use imagem, vídeo curto (MP4, MOV), PDF, Word ou texto.` });
    const dados = await parte.toBuffer();
    if (dados.length > LIMITE_ARQUIVO) return rep.code(400).send({ erro: `${parte.filename} passa de 25 MB.` });
    if (IMAGENS.includes(mime) && dados.length > LIMITE_IMAGEM) return rep.code(400).send({ erro: `${parte.filename} passa de 5 MB. Reduza a imagem e envie de novo.` });
    const papel = quadroDe ? "quadro" : "insight";
    const nomeFinal = quadroDe ? `${quadroDe} · ${nome}` : nome;
    if (mime.startsWith("text/") || ext === ".docx") {
      const texto = ext === ".docx" ? (await mammoth.extractRawText({ buffer: dados })).value : dados.toString("utf8");
      await db.anexoProducao.create({ data: { ...base, papel, nome: nomeFinal, mime, tamanho: dados.length, texto } });
    } else {
      const caminho = `${randomUUID()}${ext}`;
      await writeFile(path.join(pasta, caminho), dados);
      await db.anexoProducao.create({ data: { ...base, papel, nome: nomeFinal, mime, tamanho: dados.length, caminho } });
    }
    if (!quadroDe) novos++;
  }
  return { enviados: novos };
});

// --- Modelo da IA por cliente (Configurações) ---
// Só o root da Viti vê e altera. Cliente (mesmo dono), editor e admin da equipe recebem 404.
app.get("/api/ia/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!ehRoot(req.user)) return rep.code(404).send({ erro: "Não encontrado" });
  const c = await db.configIA.findUnique({ where: { empresaId } });
  return {
    modelos: MODELOS, padrao: MODELO, podeEditar: true,
    texto: c?.modeloTexto ?? null, marca: c?.modeloMarca ?? null, video: c?.modeloVideo ?? null,
  };
});

app.put("/api/ia/:empresaId", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!ehRoot(req.user)) return rep.code(404).send({ erro: "Não encontrado" });
  const m = z.enum(IDS_MODELOS).nullable();
  const d = z.object({ texto: m, marca: m, video: m }).parse(req.body);
  const data = { modeloTexto: d.texto, modeloMarca: d.marca, modeloVideo: d.video };
  await db.configIA.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  return { ok: true };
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
// A versão atual fica guardada (Peca.anterior) até a nova ficar pronta, para dar para interromper e voltar a ela.
async function novaVersao(peca: Parameters<typeof retrato>[0], pedido: string, modo: Ajuste["modo"], slides?: number[]) {
  const { id: pecaId, versao } = peca;
  const ajustes = [...((peca.ajustes as Ajuste[] | null) ?? []), { versao: versao + 1, pedido, modo, em: new Date().toISOString(), ...(slides?.length ? { slides } : {}) }];
  const anterior = retrato(peca);
  const tarefa = novaTarefa();
  const nova = await db.peca.update({
    where: { id: pecaId },
    data: { status: "na_fila", pedidoAjuste: pedido || null, versao: versao + 1, refazer: modo === "refazer", ajustes, tarefa, anterior: (anterior ?? Prisma.DbNull) as Prisma.InputJsonValue },
  });
  await atualizarStatusProducao(nova.producaoId);
  await enfileirarPeca(pecaId, tarefa);
  return nova;
}

// Interrompe a peça em produção (ex.: refazer pedido sem querer) e volta para a versão anterior.
app.post("/api/pecas/:id/interromper", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (!EM_ANDAMENTO.includes(peca.status)) return rep.code(409).send({ erro: "Esta peça não está em produção" });
  const r = await interromperPeca(peca);
  if (!r.interrompida) return rep.code(409).send({ erro: "A peça acabou de ficar pronta" });
  return { ok: true, voltou: r.voltou };
});

// Slides escolhidos no carrossel (1 em diante). Todos ou nenhum = peça inteira.
const SlidesEscolhidos = z.array(z.number().int().min(1).max(20)).max(20).optional();
function slidesValidos(peca: { tipo: string; conteudo: unknown }, slides?: number[]) {
  const total = (peca.conteudo as { slides?: unknown[] } | null)?.slides?.length ?? 0;
  if (peca.tipo !== "carrossel" || !slides?.length || !total) return undefined;
  const ok = [...new Set(slides)].filter((n) => n <= total).sort((a, b) => a - b);
  return ok.length && ok.length < total ? ok : undefined;
}

app.post("/api/pecas/:id/ajuste", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (peca.status === "aprovada" || peca.status === "publicada") return rep.code(409).send({ erro: "Reabra a peça antes de pedir ajuste" });
  const { pedido, slides } = z.object({ pedido: z.string().trim().min(3), slides: SlidesEscolhidos }).parse(req.body);
  return novaVersao(peca, pedido, "ajuste", slidesValidos(peca, slides));
});

// Descarta a peça atual e gera outra do zero, seguindo os comandos (opcionais).
app.post("/api/pecas/:id/refazer", { preHandler: exigeLogin }, async (req, rep) => {
  const peca = await pecaDoPedido(req, (req.params as { id: string }).id);
  if (!peca) return rep.code(404).send({ erro: "Peça não encontrada" });
  if (peca.status === "publicada") return rep.code(409).send({ erro: "Peça já publicada" });
  if (peca.status === "aprovada" && !podeAprovar(req.user, peca.producao.empresaId))
    return rep.code(403).send({ erro: "Só quem aprova pode refazer uma peça aprovada" });
  const { comandos, slides } = z.object({ comandos: z.string().trim().default(""), slides: SlidesEscolhidos }).parse(req.body ?? {});
  return novaVersao(peca, comandos, "refazer", slidesValidos(peca, slides));
});

// --- Identidade da marca do cliente ---
// Vê: quem acessa o cliente. Altera: equipe Viti ou dono do cliente.
const podeEditarMarca = (s: Sessao, empresaId: string) =>
  ehEquipe(s) || (s.papel === "cliente" && s.papelEmpresa === "dono" && s.empresaId === empresaId);

async function marcaVisual(empresaId: string) {
  const [guia, logo, empresa, fotos] = await Promise.all([
    db.guiaMarca.findUnique({ where: { empresaId } }),
    db.materialMarca.findFirst({ where: { empresaId, papel: "logo" }, orderBy: { criadoEm: "desc" } }),
    coreDb.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, linhaEditorial: true } }),
    db.materialMarca.findMany({ where: { empresaId, papel: "foto" }, orderBy: { criadoEm: "asc" }, take: 12, select: { id: true } }),
  ]);
  const g = guia?.status === "pronto" ? (guia.guia as GuiaMarca) : null;
  const cor = g && /^#[0-9a-f]{6}$/i.test(g.corDestaque) ? g.corDestaque : null;
  // Fundos dos formatos a partir da paleta da marca: a cor mais clara e a mais escura que ela usa.
  const paleta = (g?.cores ?? []).map((x) => x.hex).filter((h) => /^#[0-9a-f]{6}$/i.test(h));
  const luz = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
  const ordem = [...paleta].sort((a, b) => luz(a) - luz(b));
  const escuro = ordem[0] && luz(ordem[0]) < 60 ? ordem[0] : null;
  const claro = ordem.length && luz(ordem[ordem.length - 1]) > 215 ? ordem[ordem.length - 1] : null;
  const logoUrl = logo ? `/api/marca/materiais/${logo.id}/arquivo` : null;
  // Cabeçalho de perfil do modelo "estilo tweet": nome, @, selo e foto escolhida no banco do cliente.
  const c = (empresa?.linhaEditorial as { carrossel?: { modelo?: string; nome?: string; arroba?: string; verificado?: boolean; fotoPerfil?: string } } | null)?.carrossel;
  const perfil = {
    modelo: c?.modelo ?? "automatico", nome: c?.nome || empresa?.nome || "", arroba: (c?.arroba ?? "").replace(/^@/, ""), verificado: !!c?.verificado,
    foto: c?.fotoPerfil ? `/api/marca/materiais/${c.fotoPerfil}/arquivo` : logoUrl,
  };
  // Fotos do banco do cliente (capa do artigo usa uma delas).
  return { cor, claro, escuro, logo: logoUrl, perfil, fotos: fotos.map((f) => `/api/marca/materiais/${f.id}/arquivo`) };
}

const TIPOS_ACEITOS: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain", ".md": "text/markdown",
};

app.get("/api/marca/:empresaId/visual", { preHandler: exigeLogin }, async (req, rep) => {
  const { empresaId } = req.params as { empresaId: string };
  if (!podeAcessarEmpresa(req.user, empresaId)) return rep.code(404).send({ erro: "Cliente não encontrado" });
  return marcaVisual(empresaId);
});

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

registrarSite(app, { pecaDoPedido, podeEditarMarca, marcaVisual });
registrarIntegracoes(app, { podeEditarMarca });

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

// Escolhas de clone/voz de clientes sem conexão própria (de antes do isolamento) deixam de valer.
const limpas = await limparEscolhasSemConexao().catch((e) => { app.log.error(e, "falha ao limpar escolhas de vídeo"); return 0; });
if (limpas < 0) app.log.warn({ slug: process.env.VITI_EMPRESA_SLUG || "vitimarketing" }, "empresa Viti não encontrada: limpeza de escolhas de vídeo não feita");
else app.log.info({ limpas }, "escolhas de vídeo sem conexão própria limpas");

await app.listen({ port: Number(process.env.PORT ?? 3000), host: "0.0.0.0" });
