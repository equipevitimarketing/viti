// Isolamento da conexão de vídeo: cada empresa usa só a própria chave; a do servidor é só da empresa Viti.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.CONTENT_DATABASE_URL ??= "mysql://x:x@localhost:3306/x";
process.env.CORE_DATABASE_URL ??= "mysql://x:x@localhost:3306/x";
process.env.REDES_CHAVE ??= "teste-credencial";
const { resolverCredencial } = await import("../src/video/credencial.js");
const { cifrar } = await import("../src/lib/redes.js");
const { heygenPronto } = await import("../src/video/heygen.js");

const SERVIDOR = "chave-do-servidor";

test("cliente sem chave própria fica sem conexão, mesmo com a chave do servidor instalada", () => {
  assert.deepEqual(resolverCredencial(null, false, SERVIDOR), { chave: null, origem: null });
  assert.deepEqual(resolverCredencial({ heygenChave: null }, false, SERVIDOR), { chave: null, origem: null });
});

test("cliente com chave própria usa só a dele", () => {
  assert.deepEqual(resolverCredencial({ heygenChave: cifrar("chave-do-cliente") }, false, SERVIDOR), { chave: "chave-do-cliente", origem: "propria" });
});

test("chave própria corrompida não cai na do servidor", () => {
  assert.deepEqual(resolverCredencial({ heygenChave: "lixo" }, false, SERVIDOR), { chave: null, origem: null });
});

test("a empresa Viti usa a do servidor; com chave própria, a própria vale primeiro", () => {
  assert.deepEqual(resolverCredencial(null, true, SERVIDOR), { chave: SERVIDOR, origem: "viti" });
  assert.deepEqual(resolverCredencial({ heygenChave: cifrar("outra") }, true, SERVIDOR), { chave: "outra", origem: "propria" });
  assert.deepEqual(resolverCredencial(null, true, null), { chave: null, origem: null });
});

test("sem chave, as chamadas ao fornecedor não têm reserva", () => {
  const antes = process.env.HEYGEN_API_KEY;
  process.env.HEYGEN_API_KEY = SERVIDOR;
  try { assert.equal(heygenPronto(null), false); assert.equal(heygenPronto(undefined), false); }
  finally { if (antes === undefined) delete process.env.HEYGEN_API_KEY; else process.env.HEYGEN_API_KEY = antes; }
});
