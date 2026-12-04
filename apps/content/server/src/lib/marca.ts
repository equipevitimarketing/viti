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

// Monta a mensagem para o Claude com todos os materiais: textos, PDFs e imagens.
export async function blocosDosMateriais(empresaId: string, pedido: string) {
  const materiais = await db.materialMarca.findMany({ where: { empresaId }, orderBy: { criadoEm: "asc" } });
  const blocos: Anthropic.Beta.BetaContentBlockParam[] = [];
  const deixados: string[] = [];
  let bytes = 0, imagens = 0;

  for (const m of materiais) {
    const rotulo = `[${m.papel}] ${m.nome}`;
    if (m.texto) {
      blocos.push({ type: "text", text: `${rotulo}\n${m.texto.slice(0, 60_000)}` });
      continue;
    }
    if (!m.caminho) continue;
    const ehImagem = IMAGENS.includes(m.mime);
    if ((ehImagem && imagens >= MAX_IMAGENS) || bytes + m.tamanho > LIMITE_ENVIO) { deixados.push(m.nome); continue; }
    const dados = (await readFile(path.join(pastaMarca(empresaId), m.caminho))).toString("base64");
    bytes += m.tamanho;
    blocos.push({ type: "text", text: rotulo });
    if (ehImagem) {
      imagens++;
      blocos.push({ type: "image", source: { type: "base64", media_type: m.mime as "image/png", data: dados } });
    } else if (m.mime === "application/pdf") {
      blocos.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: dados }, title: m.nome });
    }
  }
  if (!blocos.length) throw new Error("Envie pelo menos um material antes de pedir o aprendizado.");
  const aviso = deixados.length ? `\n\n(Ficaram de fora por tamanho: ${deixados.join(", ")}.)` : "";
  blocos.push({ type: "text", text: pedido + aviso });
  return blocos;
}
