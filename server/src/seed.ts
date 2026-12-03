// Cria (ou atualiza a senha de) um usuário da equipe: npm run seed -- email@viti "Nome" senha
import bcrypt from "bcryptjs";
import { db } from "./lib/db.js";

const [email, nome, senha] = process.argv.slice(2);
if (!email || !nome || !senha) {
  console.error('Uso: npm run seed -- email "Nome" senha');
  process.exit(1);
}
const senhaHash = await bcrypt.hash(senha, 12);
await db.usuario.upsert({ where: { email: email.toLowerCase() }, update: { senhaHash, nome }, create: { email: email.toLowerCase(), nome, senhaHash } });
console.log("Usuário pronto:", email);
process.exit(0);
