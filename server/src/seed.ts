// Cria (ou atualiza a senha de) um usuário da equipe: npm run seed -- email@viti "Nome" senha
import bcrypt from "bcryptjs";
import { db } from "./lib/db.js";

const [email, nome, senha, papel = "root"] = process.argv.slice(2);
if (!email || !nome || !senha) {
  console.error('Uso: npm run seed -- email "Nome" senha [root|admin|editor]');
  process.exit(1);
}
if (!["root", "admin", "editor"].includes(papel)) { console.error("Papel inválido"); process.exit(1); }
const senhaHash = await bcrypt.hash(senha, 12);
await db.usuario.upsert({ where: { email: email.toLowerCase() }, update: { senhaHash, nome, papel, ativo: true }, create: { email: email.toLowerCase(), nome, senhaHash, papel } });
console.log("Usuário pronto:", email, papel);
process.exit(0);
