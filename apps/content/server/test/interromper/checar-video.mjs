// Como rodar (banco de teste, nunca o de produção): tsx test/isolamento/preparar.ts; suba o painel e o render com
// HEYGEN_API_KEY=chave-servidor-viti-0001 node --import tsx --import ./test/interromper/fake-video.mjs src/index.ts (e src/render.ts > $LOG_RENDER)
// e rode node test/interromper/checar-video.mjs. Precisa do mysql na linha de comando (root local).
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from "node:fs";
const BASE = "http://localhost:3999";
const { VITI } = JSON.parse(readFileSync("./test/isolamento/.saida/ids.json", "utf8"));
const DADOS = process.env.DADOS_DIR ?? "/tmp/dados";
const LOG = process.env.LOG_RENDER ?? "/tmp/rnd.log";
let falhas = 0;
const ok = (c, n) => { if (!c) falhas++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) => execSync(`mysql -uroot viti_content -N -e ${JSON.stringify(q)}`).toString();
const r0 = await fetch(BASE + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "root@teste.local", senha: "senha-teste-123" }) });
const ck = r0.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const u = async (m, c, corpo) => { const r = await fetch(BASE + c, { method: m, headers: { cookie: ck, ...(corpo !== undefined ? { "content-type": "application/json" } : {}) }, body: corpo !== undefined ? JSON.stringify(corpo) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, json: j }; };

const cria = await u("POST", "/api/producoes", { empresaId: VITI, tema: "Vídeo interromper", publico: "advogados", cta: "siga", formatos: { instagram: ["reels"] }, videoModo: "clone" });
const pid = cria.json.id;
await pausa(4000);
const prod = async () => (await u("GET", `/api/producoes/${pid}`)).json;
let v = (await prod()).pecas.find((x) => x.tipo === "video");
const fala = "o anúncio funciona para advocacia quando é tratado como projeto e medido até o contrato";
const roteiro = { titulo: "t", fala, kicker: "TESTE", palavrasChave: ["projeto"], fraseFinal: "Siga a Viti", destaqueFinal: "Viti",
  cenas: [{ tipo: "manchete", inicio: "o anúncio funciona", fim: "para advocacia quando", linhas: [{ texto: "Funciona", entra: "anúncio" }], destaque: "", rotulo: "", numero: "", barras: [], tema: "escuro", imagem: -1 }] };
const render = { status: "pronto", etapa: "Pronto", progresso: 1, video: `/api/pecas/${v.id}/video?v=1`, duracao: 9 };
const antigo = (modo) => JSON.stringify({ modo, roteiro, render });
const pasta = `${DADOS}/producoes/${pid}/video`;
const preparar = (modo) => {
  sql(`update Peca set status='pronta', versao=1, erro=null, tarefa=null, anterior=null, conteudo='${antigo(modo).replace(/'/g, "''")}' where id='${v.id}'`);
  mkdirSync(`${pasta}/${v.id}-v1`, { recursive: true });
  writeFileSync(`${pasta}/${v.id}-v1/final.mp4`, "ANTIGO");
};
const peca = async () => (await prod()).pecas.find((x) => x.tipo === "video");
const conferir = async (nome) => {
  const x = await peca();
    ok(x.status === "pronta" && x.versao === 1 && x.conteudo.render.status === "pronto" && x.conteudo.roteiro.kicker === "TESTE", `${nome}: voltou para o vídeo pronto com os botões`);
  ok(readFileSync(`${pasta}/${v.id}-v1/final.mp4`, "utf8") === "ANTIGO", `${nome}: o MP4 de antes continua lá`);
  if (!/logo depois/.test(nome)) ok(!readdirSync(pasta).some((d) => d.includes("montando")), `${nome}: pasta temporária apagada`);
};

// A. Clone: interromper enquanto grava o apresentador
preparar("clone");
ok((await u("POST", `/api/pecas/${v.id}/remontar`)).status === 200, "A: montar de novo");
let x;
for (let i = 0; i < 80; i++) { x = await peca(); if (/Gravando o apresentador/.test(x.conteudo?.render?.etapa ?? "")) break; await pausa(250); }
ok(/Gravando/.test(x.conteudo.render.etapa) && x.status === "gerando" && x.anterior?.versao === 1, "A: chegou em Gravando o apresentador");
ok((await u("POST", `/api/pecas/${v.id}/interromper`)).status === 200, "A: interrompeu");
await conferir("A (logo depois)");
await pausa(18000); // o próximo aviso do andamento acontece a cada 15 s
await conferir("A (20 s depois)");
ok(/vídeo interrompido/.test(readFileSync(LOG, "utf8")), "A: a montagem parou sozinha");

// B. Narrado: interromper durante a montagem dos quadros
preparar("narrado");
await u("POST", `/api/pecas/${v.id}/remontar`);
for (let i = 0; i < 400; i++) { x = await peca(); if (/Montando o vídeo \(/.test(x.conteudo?.render?.etapa ?? "") || x.status !== "gerando") break; await pausa(250); }
ok(/Montando o vídeo \(/.test(x.conteudo.render.etapa), "B: chegou em Montando o vídeo (" + x.conteudo.render.etapa + " / " + x.status + " " + (x.erro ?? "") + ")");
const t0 = Date.now();
await u("POST", `/api/pecas/${v.id}/interromper`);
await pausa(8000);
await conferir("B");
const log = readFileSync(LOG, "utf8");
ok((log.match(/vídeo interrompido/g) ?? []).length >= 2, "B: a montagem parou no meio");

// C. Narrado sem interromper: termina e troca o vídeo
preparar("narrado");
await u("POST", `/api/pecas/${v.id}/remontar`);
for (let i = 0; i < 600; i++) { x = await peca(); if (x.status !== "gerando") break; await pausa(500); }
ok(x.status === "pronta" && x.conteudo.render.status === "pronto" && !x.anterior && !x.tarefa, "C: sem interromper, monta normal (" + x.status + " " + (x.erro ?? "") + ")");
ok(readFileSync(`${pasta}/${v.id}-v1/final.mp4`).length > 10000, "C: MP4 novo no lugar");
ok(!readdirSync(pasta).some((d) => d.includes("montando")), "C: pasta temporária apagada");
console.log(falhas ? `${falhas} FALHA(S)` : "tudo certo");
process.exit(falhas ? 1 : 0);
