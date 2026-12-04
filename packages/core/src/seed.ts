// Cria a empresa Vitimarketing e um usuário root: npm run seed -w @viti/core -- email "Nome" senha
import bcrypt from "bcryptjs";
import { coreDb } from "./db.js";

const [email, nome, senha] = process.argv.slice(2);
if (!email || !nome || !senha) { console.error('Uso: npm run seed -- email "Nome" senha'); process.exit(1); }
await coreDb.empresa.upsert({ where: { slug: "vitimarketing" }, update: {}, create: { nome: "Vitimarketing", slug: "vitimarketing", site: "https://www.vitimarketing.com.br", plano: "interno" } });
const senhaHash = await bcrypt.hash(senha, 12);
await coreDb.usuario.upsert({ where: { email: email.toLowerCase() }, update: { senhaHash, nome, papel: "root", ativo: true }, create: { email: email.toLowerCase(), nome, senhaHash, papel: "root" } });
console.log("Root pronto:", email);
process.exit(0);
