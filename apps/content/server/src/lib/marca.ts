import path from "node:path";
import { readFile } from "node:fs/promises";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "./db.js";
import type { GuiaMarca } from "../gerar/esquemas.js";
import type { FotoMarca } from "../gerar/pedidos.js";

// Arquivos de marca ficam em <DADOS_DIR>/marca/<empresaId>/ (volume "dados" no compose).
export const DADOS_DIR = process.env.DADOS_DIR ?? path.resolve("dados");
export const pastaMarca = (empresaId: string) => path.join(DADOS_DIR, "marca", empresaId);

export const PAPEIS = ["logo", "foto", "referencia", "documento", "texto"] as const;
export type Papel = (typeof PAPEIS)[number];

export const IMAGENS = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const LIMITE_IMAGEM = 5 * 1024 * 1024; // limite da API do Claude por imagem
export const LIMITE_ARQUIVO = 25 * 1024 * 1024;
const LIMITE_ENVIO = 22 * 1024 * 1024; // soma dos arquivos mandados ao Claude de uma vez
const MAX_IMAGENS = 20;

// O que o Claude aprendeu (só quando pronto) e as fotos que o cliente subiu, para a geração.
export async function marcaParaGeracao(empresaId: string): Promise<{ guia: GuiaMarca | null; fotos: FotoMarca[] }> {
  const [guia, fotos] = await Promise.all([
    db.guiaMarca.findUnique({ where: { empresaId } }),
    db.materialMarca.findMany({ where: { empresaId, papel: "foto" }, orderBy: { criadoEm: "asc" }, take: 40 }),
  ]);
  return {
    guia: guia?.status === "pronto" ? (guia.guia as GuiaMarca) : null,
    fotos: fotos.map((f) => ({ id: `m-${f.id}`, nome: f.nome })),
  };
}

type Item = { papel: string; nome: string; mime: string; tamanho: number; caminho: string | null; texto: string | null };

// Transforma materiais (textos, PDFs, imagens) em blocos de mensagem para o Claude. Vídeo não vai (o Claude não lê vídeo).
export async function blocosDeArquivos(itens: Item[], pasta: string) {
  const blocos: Anthropic.Beta.BetaContentBlockParam[] = [];
  const deixados: string[] = [];
  let bytes = 0, imagens = 0;
  for (const m of itens) {
    const rotulo = `[${m.papel}] ${m.nome}`;
    if (m.texto) { blocos.push({ type: "text", text: `${rotulo}\n${m.texto.slice(0, 60_000)}` }); continue; }
    if (!m.caminho) continue;
    const ehImagem = IMAGENS.includes(m.mime);
    if (!ehImagem && m.mime !== "application/pdf") { blocos.push({ type: "text", text: `${rotulo} (arquivo de ${m.mime}, guardado para a edição; a IA não lê o conteúdo)` }); continue; }
    if ((ehImagem && (imagens >= MAX_IMAGENS || m.tamanho > LIMITE_IMAGEM)) || bytes + m.tamanho > LIMITE_ENVIO) { deixados.push(m.nome); continue; }
    const dados = (await readFile(path.join(pasta, m.caminho))).toString("base64");
    bytes += m.tamanho;
    blocos.push({ type: "text", text: rotulo });
    if (ehImagem) { imagens++; blocos.push({ type: "image", source: { type: "base64", media_type: m.mime as "image/png", data: dados } }); }
    else blocos.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: dados }, title: m.nome });
  }
  if (deixados.length) blocos.push({ type: "text", text: `(Ficaram de fora por tamanho: ${deixados.join(", ")}.)` });
  return blocos;
}

// Monta a mensagem para o Claude com todos os materiais de marca.
export async function blocosDosMateriais(empresaId: string, pedido: string) {
  const materiais = await db.materialMarca.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" } });
  const blocos = await blocosDeArquivos(materiais, pastaMarca(empresaId));
  if (!blocos.length) throw new Error("Envie pelo menos um material antes de pedir o aprendizado.");
  blocos.push({ type: "text", text: pedido });
  return blocos;
}

// --- Anexos de uma produção ---
export const pastaProducao = (producaoId: string) => path.join(DADOS_DIR, "producoes", producaoId);

// Blocos dos anexos da produção (vão antes do pedido) e as fotos dela que podem entrar nos slides.
export async function anexosParaGeracao(producaoId: string, instrucoes: string | null, pecaId?: string) {
  const todos = await db.anexoProducao.findMany({ where: { producaoId, OR: [{ pecaId: null }, ...(pecaId ? [{ pecaId }] : [])] }, orderBy: { criadoEm: "asc" } });
  const anexos = todos.filter((a) => !a.pecaId);
  const daPeca = todos.filter((a) => a.pecaId);
  const fotos = anexos.filter((a) => a.papel === "midia" && IMAGENS.includes(a.mime)).map((a) => ({ id: `a-${a.id}`, nome: `${a.nome} (enviada nesta produção)` }));
  fotos.push(...daPeca.filter((a) => a.papel === "insight" && IMAGENS.includes(a.mime)).map((a) => ({ id: `a-${a.id}`, nome: `${a.nome} (enviada para esta peça)` })));
  const blocos: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (anexos.length || instrucoes) {
    blocos.push({
      type: "text",
      text: `MATERIAL DESTA PRODUÇÃO. Foi enviado para esta produção especificamente e vale acima do padrão do cliente quando os dois divergirem.${instrucoes ? `\n\nInstruções desta produção:\n${instrucoes}` : ""}`,
    });
    blocos.push(...(await blocosDeArquivos(anexos, pastaProducao(producaoId))));
  }
  if (daPeca.length) {
    blocos.push({ type: "text", text: "MATERIAL DE APRENDIZADO PARA ESTA PEÇA. O cliente enviou estes insights ao pedir para refazer esta peça. Use-os como referência principal do que ele quer: estilo, conteúdo, composição. Quadros de vídeo mostram trechos de um vídeo curto enviado." });
    blocos.push(...(await blocosDeArquivos(daPeca, pastaProducao(producaoId))));
  }
  return { blocos, fotos };
}
