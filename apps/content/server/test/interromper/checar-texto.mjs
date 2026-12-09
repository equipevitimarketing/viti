// Interromper peças de texto (modo demonstração). Banco de teste com tsx test/isolamento/preparar.ts; painel e worker rodando na 3999.
const BASE = "http://localhost:3999";
let falhas = 0;
const ok = (c, n) => { if (!c) falhas++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(email) {
  const r = await fetch(BASE + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, senha: "senha-teste-123" }) });
  const ck = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (m, c, corpo) => { const r = await fetch(BASE + c, { method: m, headers: { cookie: ck, ...(corpo !== undefined ? { "content-type": "application/json" } : {}) }, body: corpo !== undefined ? JSON.stringify(corpo) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, json: j }; };
}
const u = await login("dono@a.local");
const outro = await login("dono@b.local");
const cria = await u("POST", "/api/producoes", { tema: "Teste de interromper", publico: "advogados", cta: "fale conosco", formatos: { instagram: ["carrossel"], blog: ["artigo"] } });
ok(cria.status < 300, "produção criada " + cria.status);
const pid = cria.json.id;
const prod = async () => (await u("GET", `/api/producoes/${pid}`)).json;
const peca = async (tipo) => (await prod()).pecas.find((x) => x.tipo === tipo);
for (let i = 0; i < 60; i++) { const p = await prod(); if (p.pecas.every((x) => x.status === "pronta")) break; await pausa(500); }
const c1 = await peca("carrossel");
ok(c1.status === "pronta" && c1.versao === 1, "carrossel v1 pronto");
const conteudo1 = JSON.stringify(c1.conteudo);

// 1. não interrompe peça que não está em produção
ok((await u("POST", `/api/pecas/${c1.id}/interromper`)).status === 409, "peça pronta não é interrompida (409)");

// 2. refazer e interromper na hora (ainda na fila)
await u("POST", `/api/pecas/${c1.id}/refazer`, { comandos: "sem querer" });
let x = await peca("carrossel");
ok(x.versao === 2 && ["na_fila", "gerando"].includes(x.status) && x.anterior?.versao === 1, "refazer: v2 em produção com a v1 guardada");
ok((await outro("POST", `/api/pecas/${c1.id}/interromper`)).status === 404, "outra empresa não interrompe (404)");
const r1 = await u("POST", `/api/pecas/${c1.id}/interromper`);
ok(r1.status === 200 && r1.json.voltou === true, "interromper responde voltou=true");
x = await peca("carrossel");
ok(x.versao === 1 && x.status === "pronta" && JSON.stringify(x.conteudo) === conteudo1 && !x.anterior && !x.tarefa, "voltou para a v1 pronta, igual");
await pausa(5000);
x = await peca("carrossel");
ok(x.versao === 1 && x.status === "pronta" && JSON.stringify(x.conteudo) === conteudo1, "5 s depois continua a v1 (nada gravou por cima)");
ok((await prod()).status === "revisao", "produção volta para revisão");

// 3. refazer e interromper enquanto gera (tarefa já rodando)
await u("POST", `/api/pecas/${c1.id}/refazer`, { comandos: "de novo sem querer" });
for (let i = 0; i < 100; i++) { x = await peca("carrossel"); if (x.status === "gerando") break; await pausa(50); }
ok(x.status === "gerando", "peça chegou a gerando");
ok((await u("POST", `/api/pecas/${c1.id}/interromper`)).status === 200, "interrompe durante a geração");
await pausa(5000);
x = await peca("carrossel");
ok(x.versao === 1 && x.status === "pronta" && JSON.stringify(x.conteudo) === conteudo1, "resultado da geração interrompida foi descartado");

// 4. interromper e pedir de novo logo depois: a tarefa antiga não grava na nova
await u("POST", `/api/pecas/${c1.id}/refazer`, { comandos: "a" });
for (let i = 0; i < 100; i++) { x = await peca("carrossel"); if (x.status === "gerando") break; await pausa(50); }
await u("POST", `/api/pecas/${c1.id}/interromper`);
await u("POST", `/api/pecas/${c1.id}/ajuste`, { pedido: "agora sim, ajuste de verdade" });
for (let i = 0; i < 60; i++) { x = await peca("carrossel"); if (x.status === "pronta") break; await pausa(250); }
ok(x.versao === 2 && x.status === "pronta" && x.pedidoAjuste === "agora sim, ajuste de verdade" && !x.anterior && !x.tarefa, "pedido seguinte termina normal como v2, sem versão guardada");

// 5. ajuste segue normal sem interromper e não deixa nada pendurado
await u("POST", `/api/pecas/${c1.id}/ajuste`, { pedido: "mais um" });
for (let i = 0; i < 60; i++) { x = await peca("carrossel"); if (x.status === "pronta") break; await pausa(250); }
ok(x.versao === 3 && x.status === "pronta", "ajuste sem interromper vira v3");

// 6. primeira geração (sem versão anterior): fica parada com aviso
const cria2 = await u("POST", `/api/producoes`, { tema: "Teste 2", publico: "advogados", cta: "fale", formatos: { blog: ["artigo"] } });
let a; for (let i = 0; i < 100; i++) { a = (await (await u("GET", `/api/producoes/${cria2.json.id}`)).json)?.pecas?.[0]; if (a && ["na_fila", "gerando"].includes(a.status)) break; await pausa(30); }
const r6 = await u("POST", `/api/pecas/${a.id}/interromper`);
ok(r6.status === 200 && r6.json.voltou === false, "primeira geração interrompida (voltou=false)");
await pausa(5000);
a = (await u("GET", `/api/producoes/${cria2.json.id}`)).json.pecas[0];
ok(a.status === "erro" && /interrompida/i.test(a.erro) && !/IA|Claude|AI\b/.test(a.erro), "fica parada com aviso, sem citar a tecnologia");
const r7 = await u("POST", `/api/pecas/${a.id}/ajuste`, { pedido: "Tente de novo." });
for (let i = 0; i < 60; i++) { a = (await u("GET", `/api/producoes/${cria2.json.id}`)).json.pecas[0]; if (a.status === "pronta") break; await pausa(250); }
ok(a.status === "pronta", "Tentar de novo depois de interromper funciona");

console.log(falhas ? `${falhas} FALHA(S)` : "tudo certo");
process.exit(falhas ? 1 : 0);
