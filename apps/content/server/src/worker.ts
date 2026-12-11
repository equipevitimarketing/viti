import "dotenv/config";
import { Worker } from "bullmq";
import { db } from "./lib/db.js";
import { blocoRetratoParaPedido, type Consulta, type Retrato } from "./lib/retrato.js";
import { coreDb } from "@viti/core";
import { atualizarStatusProducao } from "./lib/status.js";
import { conexao, filaGeracao, type TarefaGeracao } from "./lib/fila.js";
import { gerarEstruturado, modoDemo } from "./gerar/claude.js";
import { Artigo, Carrossel, CarrosselComCapa, Estrategia, GuiaMarca, Legenda, RoteiroVideo } from "./gerar/esquemas.js";
import { FORMATOS_CARROSSEL, PEDIDO_GUIA, capaComPessoa, fotosDoCliente, modeloCarrossel, modeloFixo, pedidoEstrategia, pedidoPeca, pedidoVideo, type Ajuste, type Cliente, type FonteOpiniao, type ModeloCarrossel } from "./gerar/pedidos.js";
import { filaVideo } from "./lib/fila.js";
import { Prisma } from "./generated/prisma/client.js";
import { condicaoTarefa, enfileirarPeca, novaTarefa, tarefaValida } from "./lib/interromper.js";
import { lerFonte } from "./video/lerFonte.js";
import { conferirRoteiro, erroPolitico, erroSemRespaldo, pedidoCorrecao, usaApresentador } from "./video/transparencia.js";
import { IMAGENS } from "./lib/marca.js";
import { anexosParaGeracao, blocosDosMateriais, marcaParaGeracao, pastaProducao } from "./lib/marca.js";
import { baixarFoto, chaveCapa, encontrarFotoCapa, planoCapa, type PedidoCapa } from "./lib/bancoImagens.js";
import { modeloPara } from "./lib/modelos.js";
import type Anthropic from "@anthropic-ai/sdk";

// Junta os anexos da produção (se houver) com o texto do pedido.
const comAnexos = (blocos: Anthropic.Beta.BetaContentBlockParam[], pedido: string) =>
  blocos.length ? [...blocos, { type: "text" as const, text: pedido }] : pedido;
import { artigoDemo, carrosselDemo, estrategiaDemo, legendasDemo } from "./gerar/demo.js";

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function carregarCliente(empresaId: string) {
  const empresa = await coreDb.empresa.findUniqueOrThrow({ where: { id: empresaId } });
  const marca = await marcaParaGeracao(empresaId);
  return { ...empresa, ...marca } as unknown as Cliente & { aprovacao: string };
}

// Retrato mais recente do site do cliente, em texto para o pedido. Sem retrato, nada muda.
async function blocoDoSite(empresaId: string, c: Consulta) {
  const r = await db.retratoSite.findFirst({ where: { empresaId }, orderBy: { geradoEm: "desc" } }).catch(() => null);
  return r ? `\n${blocoRetratoParaPedido(r.dados as unknown as Retrato, c)}` : "";
}

async function rodarEstrategia(producaoId: string) {
  const p = await db.producao.findUniqueOrThrow({ where: { id: producaoId }, include: { pecas: true } });
  // Reagendada para mais tarde depois que esta tarefa saiu da espera: a tarefa nova cuida dela.
  if (p.status === "agendada" && p.agendadaPara && p.agendadaPara.getTime() - Date.now() > 30_000) return;
  const cliente = await carregarCliente(p.empresaId);
  await db.producao.update({ where: { id: p.id }, data: { status: "gerando" } });
  let estrategia: Estrategia;
  if (modoDemo()) {
    await pausa(1500);
    estrategia = estrategiaDemo;
  } else {
    const anexos = await anexosParaGeracao(p.id, p.instrucoes);
    // Com artigo: a estratégia já nasce sabendo o que o site do cliente tem (não repete tema nem slug).
    const site = p.pecas.some((x) => x.tipo === "artigo") ? await blocoDoSite(p.empresaId, { titulo: p.tema }) : "";
    estrategia = await gerarEstruturado(Estrategia, comAnexos(anexos.blocos, pedidoEstrategia(cliente, p) + site), await modeloPara(p.empresaId, "texto"));
  }
  await db.producao.update({ where: { id: p.id }, data: { estrategia, titulo: estrategia.titulo } });
  const temArtigo = p.pecas.some((x) => x.tipo === "artigo");
  // Lê de novo: peça interrompida enquanto a estratégia era escrita fica parada.
  const pecas = await db.peca.findMany({ where: { producaoId: p.id, status: "na_fila", tarefa: null } });
  for (const peca of pecas) {
    if (peca.tipo === "video") {
      // sem modo = vídeo gravado pelo cliente (envio do bruto). Com artigo, o vídeo espera o artigo ficar pronto.
      if (!p.videoModo || temArtigo) continue;
    }
    await enfileirarPeca(peca.id);
  }
}

// Próximo formato da fila: o seguinte ao do último carrossel gerado para este cliente.
async function proximoFormato(empresaId: string, pecaId: string): Promise<ModeloCarrossel> {
  const ultimos = await db.peca.findMany({
    where: { tipo: "carrossel", id: { not: pecaId }, producao: { empresaId } },
    orderBy: { criadoEm: "desc" }, take: 10, select: { conteudo: true },
  });
  const ultimo = ultimos.map((x) => (x.conteudo as { modelo?: ModeloCarrossel } | null)?.modelo).find(Boolean);
  const i = ultimo ? FORMATOS_CARROSSEL.indexOf(ultimo) : -1;
  return FORMATOS_CARROSSEL[(i + 1) % FORMATOS_CARROSSEL.length];
}

async function rodarPeca(pecaId: string, tarefa?: string) {
  const antes = await db.peca.findUniqueOrThrow({ where: { id: pecaId } });
  if (antes.tipo === "video") return rodarRoteiroVideo(pecaId, tarefa);
  // interrompida antes de começar: não faz nada
  if (!(await db.peca.updateMany({ where: condicaoTarefa(pecaId, tarefa), data: { status: "gerando", erro: null } })).count) return;
  const peca = await db.peca.findUniqueOrThrow({ where: { id: pecaId } });
  const p = await db.producao.findUniqueOrThrow({ where: { id: peca.producaoId } });
  const estrategia = p.estrategia as Estrategia;
  const cliente = await carregarCliente(p.empresaId);
  let conteudo: unknown;

  if (modoDemo()) {
    await pausa(1000 + Math.random() * 2500);
    conteudo =
      peca.tipo === "artigo" ? artigoDemo()
      : peca.tipo === "carrossel" ? carrosselDemo
      : legendasDemo[peca.rede ?? "instagram"];
  } else {
    const ajustes = (peca.ajustes as Ajuste[] | null) ?? [];
    const anexos = await anexosParaGeracao(p.id, p.instrucoes, peca.id);
    const comFotos = { ...cliente, fotos: [...(cliente.fotos ?? []), ...anexos.fotos] };
    // Mexer só em alguns slides mantém o modelo com que o carrossel foi feito.
    const parcial = !!ajustes[ajustes.length - 1]?.slides?.length;
    // Formato escolhido na própria produção vale acima do padrão do cliente.
    if (peca.tipo === "carrossel" && !parcial && p.formatoCarrossel) {
      comFotos.linhaEditorial = { ...(comFotos.linhaEditorial ?? {}), carrossel: { ...(comFotos.linhaEditorial?.carrossel ?? {}), modelo: p.formatoCarrossel as ModeloCarrossel } };
    }
    if (peca.tipo === "carrossel" && !parcial && !modeloFixo(comFotos)) {
      // Automático: alterna os formatos a cada carrossel do cliente. Refazer o mesmo carrossel mantém o formato dele.
      const atual = (peca.conteudo as { modelo?: ModeloCarrossel } | null)?.modelo;
      const modelo = peca.versao > 1 && atual ? atual : await proximoFormato(p.empresaId, peca.id);
      comFotos.linhaEditorial = { ...(comFotos.linhaEditorial ?? {}), carrossel: { ...(comFotos.linhaEditorial?.carrossel ?? {}), modelo } };
    }
    if (peca.tipo === "carrossel" && parcial) {
      const modelo = ((peca.conteudo as { modelo?: ModeloCarrossel } | null)?.modelo) ?? "editorial";
      comFotos.linhaEditorial = { ...(comFotos.linhaEditorial ?? {}), carrossel: { ...(comFotos.linhaEditorial?.carrossel ?? {}), modelo } };
    }
    const pedido = pedidoPeca(peca.tipo, peca.rede, comFotos, p, estrategia, peca.conteudo, ajustes, peca.refazer)
      + (peca.tipo === "artigo" ? await blocoDoSite(p.empresaId, { titulo: estrategia.titulo, palavraChave: estrategia.palavraChave, slug: estrategia.slug }) : "");
    const comCapa = peca.tipo === "carrossel" && capaComPessoa(modeloCarrossel(comFotos));
    const esquema = peca.tipo === "artigo" ? Artigo : peca.tipo === "carrossel" ? (comCapa ? CarrosselComCapa : Carrossel) : Legenda;
    conteudo = await gerarEstruturado(esquema, comAnexos(anexos.blocos, pedido), await modeloPara(p.empresaId, "texto"));
    // O carrossel guarda o modelo com que foi feito, para o painel desenhar igual mesmo se o padrão do cliente mudar.
    if (peca.tipo === "carrossel") conteudo = { ...(conteudo as object), modelo: modeloCarrossel(comFotos) };
    // Ajuste só em alguns slides: os outros ficam exatamente como estavam, mesmo que a IA tenha mexido.
    const escolhidos = ajustes[ajustes.length - 1]?.slides;
    const antes = (peca.conteudo as Carrossel | null)?.slides;
    if (peca.tipo === "carrossel" && escolhidos?.length && antes?.length) {
      const novos = (conteudo as Carrossel).slides;
      conteudo = { ...(conteudo as object), slides: antes.map((s, i) => (escolhidos.includes(i + 1) && novos[i] ? novos[i] : s)) };
    }
    // Pessoa da capa: busca a foto escolhida pelo contexto (só quando a capa foi gerada agora).
    if (comCapa && (!escolhidos?.length || escolhidos.includes(1))) {
      conteudo = await resolverCapa(peca, conteudo as Carrossel & { capa?: PedidoCapa }, fotosDoCliente(comFotos).map((f) => f.id), comFotos.linhaEditorial?.carrossel?.pessoasPublicas !== false);
    }
  }

  // Cliente em "publicar direto" não revisa: a peça já sai aprovada.
  const status = cliente.aprovacao === "direto" ? "aprovada" : "pronta";
  // Só grava se ninguém interrompeu enquanto gerava. Pronta: a versão guardada para interromper não é mais necessária.
  const gravou = await db.peca.updateMany({ where: condicaoTarefa(peca.id, tarefa), data: { conteudo: conteudo as object, status, tarefa: null, anterior: Prisma.DbNull } });
  if (!gravou.count) { console.log(`peça ${peca.id} interrompida: resultado descartado`); return; }
  await atualizarStatusProducao(p.id);
  // artigo pronto: o vídeo de opinião parte dele
  if (peca.tipo === "artigo" && p.videoModo) {
    const video = await db.peca.findFirst({ where: { producaoId: p.id, tipo: "video", status: "na_fila", versao: 1, tarefa: null } });
    if (video) await enfileirarPeca(video.id);
  }
  console.log(`peça ${peca.id} (${peca.tipo}${peca.rede ? `/${peca.rede}` : ""}) v${peca.versao}${peca.refazer ? " refeita" : ""} pronta`);
}

// Capa com pessoa: foto do cliente quando foi a escolha; senão pessoa pública (licença livre, com crédito) ou banco de imagens.
// A foto baixada vira anexo da peça (papel "banco"), servido como as outras fotos. Falha aqui nunca derruba a peça.
type SlideCapa = Carrossel["slides"][number] & { credito?: string };
async function resolverCapa(peca: { id: string; producaoId: string; refazer: boolean }, c: Carrossel & { capa?: PedidoCapa }, validas: string[], pessoasPublicas: boolean) {
  const slides = c.slides.map((s) => ({ ...s })) as SlideCapa[];
  const s1 = slides[0];
  if (!s1) return c;
  delete s1.credito;
  const plano = planoCapa(c.capa, s1.foto, validas);
  const reserva = () => { s1.foto = validas[0] ?? "nenhuma"; };
  try {
    if (plano === "reserva") reserva();
    if (plano === "nada" && !validas.includes(s1.foto)) s1.foto = "nenhuma";
    if (plano === "buscar" && c.capa) {
      const capa = c.capa.origem === "foto_do_cliente" ? { ...c.capa, origem: "banco_de_imagens" as const } : c.capa;
      const chave = chaveCapa(capa);
      const usadas = (await db.anexoProducao.findMany({ where: { pecaId: peca.id, papel: "banco" }, orderBy: { criadoEm: "asc" } }))
        .filter((a) => { try { return JSON.parse(a.texto ?? "{}").chave === chave; } catch { return false; } });
      // Refazer traz outra pessoa; ajuste mantém a que já estava.
      const ultima = usadas[usadas.length - 1];
      if (ultima && !peca.refazer) {
        s1.foto = `a-${ultima.id}`;
        const credito = JSON.parse(ultima.texto ?? "{}").credito;
        if (credito) s1.credito = credito;
      } else {
        const foto = await encontrarFotoCapa(capa, { pessoasPublicas, pular: usadas.length });
        if (foto) {
          const arq = await baixarFoto(foto.url, pastaProducao(peca.producaoId));
          const a = await db.anexoProducao.create({ data: {
            producaoId: peca.producaoId, pecaId: peca.id, papel: "banco", ...arq,
            nome: `Capa · ${({ wikimedia: "Wikimedia Commons", pexels: "Pexels", pixabay: "Pixabay" })[foto.fonte]} · ${foto.autor}`.slice(0, 190),
            texto: JSON.stringify({ chave, ...foto }),
          } });
          s1.foto = `a-${a.id}`;
          if (foto.credito) s1.credito = foto.credito;
        } else {
          console.warn(`peça ${peca.id}: nenhuma foto encontrada para a capa (${chave}); usando reserva`);
          reserva();
        }
      }
    }
  } catch (e) {
    console.warn(`peça ${peca.id}: falha ao buscar a foto da capa: ${(e as Error).message}`);
    reserva();
  }
  return { ...c, slides };
}

// Vídeo de opinião (clone) ou narrado: o Claude escreve a fala e o plano de cenas; a montagem vai para a fila de vídeo.
async function rodarRoteiroVideo(pecaId: string, tarefa?: string) {
  if (!(await db.peca.updateMany({ where: condicaoTarefa(pecaId, tarefa), data: { status: "gerando", erro: null } })).count) return;
  const peca = await db.peca.findUniqueOrThrow({ where: { id: pecaId } });
  const p = await db.producao.findUniqueOrThrow({ where: { id: peca.producaoId }, include: { pecas: true } });
  const modo = p.videoModo === "clone" ? "clone" : "narrado";
  if (modoDemo()) throw new Error("O vídeo precisa da chave do Claude no servidor.");
  const cliente = await carregarCliente(p.empresaId);
  let fonte = (p.fonte as FonteOpiniao | null) ?? null;
  if (fonte?.url && !fonte.resumo) {
    const lida = await lerFonte(fonte.url);
    if (lida) {
      fonte = { ...lida, ...Object.fromEntries(Object.entries(fonte).filter(([, v]) => v)), resumo: lida.resumo };
      const { resumo: _, ...guardar } = fonte;
      await db.producao.update({ where: { id: p.id }, data: { fonte: guardar } });
    }
  }
  const artigo = p.pecas.find((x) => x.tipo === "artigo")?.conteudo as { titulo?: string; resumo?: string; html?: string } | undefined;
  const textoArtigo = artigo?.html ? `${artigo.titulo}\n${artigo.resumo}\n${artigo.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")}` : null;
  const imagens = (await db.anexoProducao.findMany({ where: { producaoId: p.id, pecaId: null, papel: "midia" }, orderBy: { criadoEm: "asc" } }))
    .filter((a) => IMAGENS.includes(a.mime)).map((a) => a.nome);
  const anterior = (peca.conteudo as { roteiro?: unknown } | null)?.roteiro;
  const anexos = await anexosParaGeracao(p.id, p.instrucoes, peca.id);
  const pedido = pedidoVideo(modo, cliente, p, p.estrategia as Estrategia, fonte, imagens, textoArtigo, anterior, (peca.ajustes as Ajuste[] | null) ?? [], peca.refazer);
  const modelo = await modeloPara(p.empresaId, "video");
  let roteiro = await gerarEstruturado(RoteiroVideo, comAnexos(anexos.blocos, pedido), modelo);
  // Com o apresentador digital: fatos conferidos e tema político barrado ANTES de gravar (transparencia.ts).
  if (usaApresentador(modo)) {
    const opcoes = { tema: p.tema, fonteUrl: fonte?.url ?? null, fonteTitulo: fonte?.titulo ?? null };
    let conf = conferirRoteiro(roteiro, opcoes);
    if (conf.politico) throw new Error(erroPolitico(conf.politico));
    if (conf.semRespaldo.length) {
      // uma nova tentativa, tirando o que não tem respaldo; se continuar, para antes de gravar
      if (!(await tarefaValida(peca.id, tarefa))) return;
      roteiro = await gerarEstruturado(RoteiroVideo, comAnexos(anexos.blocos, pedido + pedidoCorrecao(conf)), modelo);
      conf = conferirRoteiro(roteiro, opcoes);
      if (conf.politico) throw new Error(erroPolitico(conf.politico));
      if (conf.semRespaldo.length) throw new Error(erroSemRespaldo(conf));
    }
  }
  // A montagem segue com o mesmo código: interromper agora também para a montagem.
  const codigo = tarefa ?? novaTarefa();
  const gravou = await db.peca.updateMany({ where: condicaoTarefa(peca.id, tarefa), data: { tarefa: codigo, conteudo: { modo, roteiro, render: { status: "na_fila", etapa: "Na fila da montagem" } } } });
  if (!gravou.count) { console.log(`vídeo ${peca.id} interrompido: roteiro descartado`); return; }
  await filaVideo.add("montar", { pecaId: peca.id, versao: peca.versao, tarefa: codigo }, { jobId: `video-${peca.id}-${codigo}`, attempts: 1, removeOnComplete: true, removeOnFail: true });
  console.log(`roteiro do vídeo ${peca.id} v${peca.versao} (${modo}) pronto; montagem na fila`);
}

// Lê todos os materiais de marca do cliente e salva o guia aprendido.
async function rodarMarca(empresaId: string) {
  await db.guiaMarca.upsert({ where: { empresaId }, create: { empresaId, status: "aprendendo" }, update: { status: "aprendendo", erro: null } });
  if (modoDemo()) throw new Error("O aprendizado precisa da chave do Claude no servidor.");
  const guia = await gerarEstruturado(GuiaMarca, await blocosDosMateriais(empresaId, PEDIDO_GUIA), await modeloPara(empresaId, "marca"));
  await db.guiaMarca.update({ where: { empresaId }, data: { status: "pronto", guia } });
  console.log(`guia de marca de ${empresaId} pronto`);
}

const worker = new Worker<TarefaGeracao>(
  "geracao",
  async (job) => {
    console.log(`tarefa ${job.data.etapa} ${JSON.stringify(job.data)}`);
    if (job.data.etapa === "estrategia") return rodarEstrategia(job.data.producaoId);
    if (job.data.etapa === "marca") return rodarMarca(job.data.empresaId);
    return rodarPeca(job.data.pecaId, job.data.tarefa);
  },
  { connection: conexao, concurrency: Number(process.env.GERACAO_CONCORRENCIA ?? 4) },
);

worker.on("failed", async (job, err) => {
  console.error("falhou", job?.data, err.message);
  if (!job) return;
  if (job.data.etapa === "peca") {
    // interrompida enquanto gerava: a peça já voltou para a versão anterior
    if (!(await tarefaValida(job.data.pecaId, job.data.tarefa))) return;
    const peca = await db.peca.update({ where: { id: job.data.pecaId }, data: { status: "erro", erro: err.message, tarefa: null } });
    await atualizarStatusProducao(peca.producaoId);
    // artigo falhou: o vídeo de opinião não fica esperando por ele
    if (peca.tipo === "artigo") {
      const video = await db.peca.findFirst({ where: { producaoId: peca.producaoId, tipo: "video", status: "na_fila", versao: 1, tarefa: null } });
      const p = await db.producao.findUnique({ where: { id: peca.producaoId } });
      if (video && p?.videoModo) await enfileirarPeca(video.id);
    }
  } else if (job.data.etapa === "marca") {
    await db.guiaMarca.update({ where: { empresaId: job.data.empresaId }, data: { status: "erro", erro: err.message } }).catch(() => {});
  } else {
    await db.producao.update({ where: { id: job.data.producaoId }, data: { status: "erro" } });
  }
});

console.log(`Worker de geração no ar (${modoDemo() ? "modo demonstração" : "Claude"})`);
