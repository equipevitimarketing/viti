// Cria Viti, A, B e usuários de teste; grava escolhas legadas (clone da Viti em A, sem chave própria).
import bcrypt from "bcryptjs";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("./test/isolamento/.saida", { recursive: true });
import { coreDb } from "@viti/core";
import { db } from "../../src/lib/db.js";
const h = await bcrypt.hash("senha-teste-123", 4);
const emp = async (nome: string, slug: string) => coreDb.empresa.upsert({ where: { slug }, update: {}, create: { nome, slug } });
const viti = await emp("Vitimarketing", "vitimarketing"), a = await emp("Cliente A", "cliente-a"), b = await emp("Cliente B", "cliente-b");
const u = (email: string, papel: string, empresaId: string | null = null, papelEmpresa: string | null = null) =>
  coreDb.usuario.upsert({ where: { email }, update: {}, create: { email, nome: email, senhaHash: h, papel, empresaId, papelEmpresa } as any });
await u("root@teste.local", "root"); await u("admin@teste.local", "admin"); await u("editor@teste.local", "editor");
await u("dono@a.local", "cliente", a.id, "dono"); await u("membro@a.local", "cliente", a.id, "membro"); await u("dono@b.local", "cliente", b.id, "dono");
const legado = { heygenAvatarId: "av_viti", heygenAvatarNome: "Clone av_viti", heygenVozId: "vz_viti", heygenVozNome: "Voz" };
for (const e of [viti, a]) await db.configIA.upsert({ where: { empresaId: e.id }, create: { empresaId: e.id, ...legado }, update: { ...legado, heygenChave: null } });
await db.configIA.deleteMany({ where: { empresaId: b.id } });
writeFileSync("./test/isolamento/.saida/ids.json", JSON.stringify({ VITI: viti.id, A: a.id, B: b.id }));
console.log("pronto");
process.exit(0);
