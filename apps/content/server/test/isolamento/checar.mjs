// Como rodar (banco de teste vazio): tsx test/isolamento/preparar.ts; suba o servidor com
// HEYGEN_API_KEY=chave-servidor-viti-0001 PORT=3999 node --import tsx --import ./test/isolamento/fake-heygen.mjs src/index.ts
// e rode node test/isolamento/checar.mjs. Nunca aponte para o banco de produção.
// Checagens de isolamento do clone e voz, contra o servidor rodando em BASE.
import { readFileSync, writeFileSync } from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:3999";
const ids = JSON.parse(readFileSync("./test/isolamento/.saida/ids.json", "utf8"));
let falhas = 0, total = 0;
const ok = (cond, nome) => { total++; if (!cond) falhas++; console.log(`${cond ? "PASSOU" : "FALHOU"}  ${nome}`); };
async function login(email) {
  const r = await fetch(BASE + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, senha: "senha-teste-123" }) });
  const ck = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (!r.ok) throw new Error(`login ${email} ${r.status}`);
  return async (metodo, caminho, corpo) => {
    const r = await fetch(BASE + caminho, { method: metodo, headers: { cookie: ck, ...(corpo !== undefined ? { "content-type": "application/json" } : {}) }, body: corpo !== undefined ? JSON.stringify(corpo) : undefined });
    const texto = await r.text();
    let json = null; try { json = JSON.parse(texto); } catch {}
    return { status: r.status, json, texto };
  };
}
const chamadas = () => readFileSync("./test/isolamento/.saida/chamadas.log", "utf8").trim().split("\n").filter(Boolean).map((l) => l.split("\t")[0]);
const zerar = () => writeFileSync("./test/isolamento/.saida/chamadas.log", "");
const SEGREDOS = ["chave-servidor-viti-0001", "chave-cliente-a-0000001", "chave-cliente-b-0000001"];
const semSegredo = (t) => !SEGREDOS.some((s) => t.includes(s)) && !/heygenChave/.test(t);

const root = await login("root@teste.local");
const donoA = await login("dono@a.local"), membroA = await login("membro@a.local"), donoB = await login("dono@b.local");
const admin = await login("admin@teste.local"), editor = await login("editor@teste.local");
const { A, B, VITI } = ids;

// 1. Ninguém além do root alcança as rotas (404, como se não existissem)
for (const [nome, u] of [["dono A", donoA], ["membro A", membroA], ["dono B", donoB], ["admin da equipe", admin], ["editor da equipe", editor]]) {
  for (const alvo of [["própria/A", A], ["B", B], ["Viti", VITI]]) {
    ok((await u("GET", `/api/heygen/${alvo[1]}`)).status === 404, `${nome} não lê clone/voz de ${alvo[0]}`);
  }
  ok((await u("PUT", `/api/heygen/${A}`, { avatarId: "av_viti", avatarNome: null, vozId: "vz_viti", vozNome: null })).status === 404, `${nome} não grava clone/voz em A`);
  ok((await u("PUT", `/api/heygen/${A}/chave`, { chave: "chave-cliente-b-0000001" })).status === 404, `${nome} não troca a chave de A`);
  ok((await u("GET", `/api/heygen-foto?u=${encodeURIComponent("https://x.heygen.ai/a.jpg")}`)).status === 404, `${nome} não usa o proxy de fotos`);
  ok((await u("GET", `/api/ia/${A}`)).status === 404, `${nome} não vê a configuração de modelos`);
}

// 2. Cliente sem conexão própria: "não configurado", sem citar a Viti, escolha antiga (da Viti) limpa
zerar();
let r = await root("GET", `/api/heygen/${A}`);
ok(r.status === 200 && r.json.conexao.estado === "nao_configurada" && r.json.conexao.origem === null && r.json.conexao.conta === null, "A sem chave aparece como não configurado");
ok(r.json.avatares.length === 0 && r.json.vozes.length === 0 && r.json.pronto === false, "A sem chave não lista clones nem vozes de ninguém");
ok(r.json.escolha.avatarId === null && r.json.escolha.vozId === null, "escolha antiga de A (clone da Viti) foi limpa na subida");
ok(!/viti/i.test(JSON.stringify(r.json.conexao)), "resposta de A não menciona a conta da Viti");
ok(chamadas().length === 0, "nenhuma chamada ao fornecedor com chave de outra empresa para A");
ok((await root("PUT", `/api/heygen/${A}`, { avatarId: "av_viti", avatarNome: "x", vozId: "vz_viti", vozNome: "x" })).status === 409, "A sem chave não recebe o clone da Viti");

// 3. Empresa da Viti continua usando a conta do servidor, e só ela
zerar();
r = await root("GET", `/api/heygen/${VITI}`);
ok(r.json.conexao.estado === "conectada" && r.json.conexao.origem === "viti", "empresa Viti usa a conta interna");
ok(r.json.avatares.map((a) => a.id).join() === "av_viti" && r.json.escolha.avatarId === "av_viti", "empresa Viti mantém o próprio clone");
ok(semSegredo(r.texto), "resposta da Viti não traz chave");
ok(chamadas().every((k) => k === "chave-servidor-viti-0001"), "Viti chama o fornecedor só com a chave dela");

// 4. A conecta a própria chave
r = await root("PUT", `/api/heygen/${A}/chave`, { chave: "chave-cliente-a-0000001" });
ok(r.status === 200 && semSegredo(r.texto), "A conecta a própria chave e a resposta não devolve a chave");
ok((await root("PUT", `/api/heygen/${A}/chave`, { chave: "chave-invalida-xxxxx" })).status === 400, "chave inválida é recusada");
zerar();
r = await root("GET", `/api/heygen/${A}`);
ok(r.json.conexao.origem === "propria" && r.json.conexao.conta === "a@cliente-a", "A aparece com conta própria");
ok(r.json.avatares.map((a) => a.id).join() === "av_a" && r.json.vozes.map((v) => v.id).join() === "vz_a", "A vê só os próprios clones e vozes");
ok(semSegredo(r.texto), "resposta de A não traz chave");
ok(chamadas().every((k) => k === "chave-cliente-a-0000001"), "A chama o fornecedor só com a chave de A");

// 5. A não pode escolher clone/voz de outra conta
ok((await root("PUT", `/api/heygen/${A}`, { avatarId: "av_viti", avatarNome: null, vozId: null, vozNome: null })).status === 400, "A não aceita clone da Viti");
ok((await root("PUT", `/api/heygen/${A}`, { avatarId: "av_b", avatarNome: null, vozId: null, vozNome: null })).status === 400, "A não aceita clone de B");
ok((await root("PUT", `/api/heygen/${A}`, { avatarId: null, avatarNome: null, vozId: "vz_viti", vozNome: null })).status === 400, "A não aceita voz da Viti");
r = await root("PUT", `/api/heygen/${A}`, { avatarId: "av_a", avatarNome: "nome forjado", vozId: "vz_a", vozNome: "forjado" });
ok(r.status === 200 && r.json.escolha.avatarNome === "Clone av_a", "A grava o próprio clone e voz (nome vem da conta, não do pedido)");

// 6. B não enxerga nada de A
r = await root("GET", `/api/heygen/${B}`);
ok(r.json.conexao.estado === "nao_configurada" && r.json.escolha.avatarId === null, "B continua não configurado depois de A conectar");
await root("PUT", `/api/heygen/${B}/chave`, { chave: "chave-cliente-b-0000001" });
r = await root("GET", `/api/heygen/${B}`);
ok(r.json.avatares.map((a) => a.id).join() === "av_b", "B vê só os clones de B");
r = await root("GET", `/api/heygen/${A}`);
ok(r.json.escolha.avatarId === "av_a" && r.json.conexao.conta === "a@cliente-a", "conectar B não mexe em A");

// 7. Respostas do cliente não carregam nenhum campo de vídeo
for (const [nome, u, id] of [["dono A", donoA, A], ["membro A", membroA, A]]) {
  for (const c of ["/api/eu", `/api/empresas/${id}`, "/api/empresas", `/api/producoes?empresaId=${id}`]) {
    const x = await u("GET", c);
    ok(semSegredo(x.texto) && !/heygen|avatar|a@cliente-a/i.test(x.texto), `${nome}: ${c} sem dados de vídeo`);
  }
  ok((await u("GET", `/api/empresas/${B}`)).status === 404, `${nome} não abre a empresa B`);
}

// 8. Desconectar A volta para "não configurado" (não cai em nenhuma outra conta)
r = await root("PUT", `/api/heygen/${A}/chave`, { chave: null });
r = await root("GET", `/api/heygen/${A}`);
ok(r.json.conexao.estado === "nao_configurada" && r.json.escolha.avatarId === null && r.json.avatares.length === 0, "A desconectado fica não configurado e sem escolha");

// 9. Empresa inexistente
ok((await root("GET", `/api/heygen/nao-existe`)).status === 404, "empresa inexistente dá 404");

console.log(`\n${total - falhas} de ${total} checagens passaram.`);
process.exit(falhas ? 1 : 0);
