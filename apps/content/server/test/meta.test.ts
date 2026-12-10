// Meta: login direto pelo Instagram, publicação pelo host certo e avisos assinados (remoção do app / exclusão de dados).
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { contaInstagram, lerSignedRequest, publicarInstagram, renovarInstagram } from "../src/lib/meta.js";
import { trocarCodigo, urlAutorizacao } from "../src/lib/redes.js";

const fetchOriginal = globalThis.fetch;
let chamadas: { url: URL; corpo: URLSearchParams | null }[];
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  chamadas = [];
  process.env.INSTAGRAM_APP_ID = "IGAPP";
  process.env.INSTAGRAM_APP_SECRET = "IGSEGREDO";
  globalThis.fetch = (async (entrada: string | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const corpo = init?.body ? new URLSearchParams(String(init.body)) : null;
    chamadas.push({ url, corpo });
    if (url.host === "api.instagram.com") return json({ data: [{ access_token: "CURTO", user_id: "9001", permissions: "instagram_business_basic,instagram_business_content_publish" }] });
    if (url.host !== "graph.instagram.com") return json({ error: { message: `host inesperado ${url.host}` } }, 500);
    const p = url.pathname.replace(/^\/v[\d.]+\//, "");
    if (p === "access_token") return json({ access_token: "LONGO", token_type: "bearer", expires_in: 5183944 });
    if (p === "refresh_access_token") return json({ access_token: "RENOVADO", expires_in: 5183944 });
    if (p === "me") return json({ user_id: "1784", id: "9001", username: "cliente.oficial", name: "Cliente", profile_picture_url: "https://x.cdninstagram.com/f.jpg" });
    if (p === "1784/media" && corpo?.get("is_carousel_item")) return json({ id: `filho${chamadas.length}` });
    if (p === "1784/media") return json({ id: "carrossel" });
    if (p === "carrossel") return json({ status_code: "FINISHED" });
    if (p === "1784/media_publish") return json({ id: "post1" });
    if (p === "post1") return json({ permalink: "https://www.instagram.com/p/abc/" });
    return json({ error: { message: `caminho inesperado ${p}` } }, 404);
  }) as typeof fetch;
});
afterEach(() => { globalThis.fetch = fetchOriginal; });

test("login direto pelo Instagram: URL, código, token longo e conta", async () => {
  const u = new URL(urlAutorizacao("instagram", "ESTADO"));
  assert.equal(u.origin + u.pathname, "https://www.instagram.com/oauth/authorize");
  assert.equal(u.searchParams.get("client_id"), "IGAPP");
  assert.equal(u.searchParams.get("scope"), "instagram_business_basic,instagram_business_content_publish");
  assert.equal(u.searchParams.get("force_reauth"), "true");

  const t = await trocarCodigo("instagram", "COD");
  assert.equal(t.token, "CURTO");
  assert.equal(t.usuarioId, "9001");
  assert.equal(chamadas[0].corpo?.get("grant_type"), "authorization_code");

  const c = await contaInstagram(t.token);
  assert.equal(c.token, "LONGO");
  assert.equal(c.igId, "1784");
  assert.equal(c.igUser, "cliente.oficial");
  assert.ok(c.expiraEm && c.expiraEm.getTime() > Date.now() + 50 * 864e5);
  const troca = chamadas.find((x) => x.url.host === "graph.instagram.com" && x.url.pathname.endsWith("/access_token"))!;
  assert.equal(troca.url.searchParams.get("grant_type"), "ig_exchange_token");
  assert.equal(troca.url.searchParams.get("client_secret"), "IGSEGREDO");

  assert.equal((await renovarInstagram("LONGO")).token, "RENOVADO");
});

test("carrossel do login direto vai para graph.instagram.com", async () => {
  const r = await publicarInstagram("1784", "LONGO", ["https://a/1.jpg", "https://a/2.jpg"], "Legenda", "instagram");
  assert.equal(r.id, "post1");
  assert.equal(r.link, "https://www.instagram.com/p/abc/");
  assert.ok(chamadas.every((x) => x.url.host === "graph.instagram.com"));
});

test("signed_request: aceita só com a assinatura do segredo do app", () => {
  const b64 = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const carga = b64(Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", user_id: "123", issued_at: 1 })));
  const sig = b64(createHmac("sha256", "SEGREDO").update(carga).digest());
  assert.equal(lerSignedRequest(`${sig}.${carga}`, "SEGREDO")?.user_id, "123");
  assert.equal(lerSignedRequest(`${sig}.${carga}`, "OUTRO"), null);
  assert.equal(lerSignedRequest("lixo", "SEGREDO"), null);
  assert.equal(lerSignedRequest(`${sig}.${carga}`, ""), null);
});

test("carrossel: 'mídia não está pronta' na publicação espera e tenta de novo", async () => {
  let recusas = 1;
  const anterior = globalThis.fetch;
  globalThis.fetch = (async (entrada: string | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    if (url.pathname.endsWith("/1784/media_publish") && recusas-- > 0)
      return json({ error: { message: "A mídia não está pronta para ser publicada.", code: 9007, error_subcode: 2207027 } }, 400);
    return anterior(entrada, init);
  }) as typeof fetch;
  const r = await publicarInstagram("1784", "LONGO", ["https://a/1.jpg", "https://a/2.jpg"], "Legenda", "instagram");
  assert.equal(r.id, "post1");
  assert.equal(recusas, -1);
});
