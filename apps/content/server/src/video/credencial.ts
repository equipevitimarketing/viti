// Credencial de vídeo (voz e clone) de cada empresa, isolada.
// Regra: cada empresa usa só a própria conexão. A chave da Viti no .env (HEYGEN_API_KEY) vale apenas
// para a própria empresa da Viti (slug VITI_EMPRESA_SLUG, padrão "vitimarketing"). Nenhum cliente cai
// nela em silêncio: sem chave própria, o cliente fica "não configurado".
import { coreDb } from "@viti/core";
import { db } from "../lib/db.js";
import { chaveDoCliente } from "./heygen.js";

export type Origem = "propria" | "viti";
export type Credencial = { chave: string | null; origem: Origem | null };

export const slugDaViti = () => (process.env.VITI_EMPRESA_SLUG || "vitimarketing").trim();
const chaveServidor = () => process.env.HEYGEN_API_KEY?.trim() || null;

// Regra pura (testada sem banco).
export function resolverCredencial(cfg: { heygenChave?: string | null } | null | undefined, ehEmpresaViti: boolean, servidor: string | null = chaveServidor()): Credencial {
  const propria = chaveDoCliente(cfg);
  if (propria) return { chave: propria, origem: "propria" };
  if (ehEmpresaViti && servidor) return { chave: servidor, origem: "viti" };
  return { chave: null, origem: null };
}

export async function ehEmpresaDaViti(empresaId: string) {
  const e = await coreDb.empresa.findUnique({ where: { id: empresaId }, select: { slug: true } });
  return !!e && e.slug === slugDaViti();
}

export async function credencialDaEmpresa(empresaId: string, cfg?: { heygenChave?: string | null } | null): Promise<Credencial> {
  const c = cfg === undefined ? await db.configIA.findUnique({ where: { empresaId }, select: { heygenChave: true } }) : cfg;
  return resolverCredencial(c, await ehEmpresaDaViti(empresaId));
}

const SEM_ESCOLHA = { heygenAvatarId: null, heygenAvatarNome: null, heygenVozId: null, heygenVozNome: null };

// Clone e voz escolhidos antes desta regra podem ter vindo da conta da Viti. Em cliente sem chave própria
// eles não valem: limpa uma vez na subida (idempotente). Devolve quantas empresas foram limpas.
export async function limparEscolhasSemConexao(): Promise<number> {
  const viti = await coreDb.empresa.findUnique({ where: { slug: slugDaViti() }, select: { id: true } });
  // Sem achar a empresa da Viti, não limpa nada (não dá para saber de quem é a escolha).
  if (!viti) return -1;
  const r = await db.configIA.updateMany({
    where: {
      heygenChave: null,
      empresaId: { not: viti.id },
      OR: [{ heygenAvatarId: { not: null } }, { heygenVozId: { not: null } }],
    },
    data: SEM_ESCOLHA,
  });
  return r.count;
}
export { SEM_ESCOLHA };
