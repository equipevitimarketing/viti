// Central de integrações: estado por plataforma, sigilo do fornecedor e o que libera na produção.
import { test } from "node:test";
import assert from "node:assert/strict";
import { liberacoes, montarIntegracoes, type ContaRede } from "../src/lib/integracoes.js";

const pronto = (p: string) => p === "meta" || p === "linkedin";
const meta = (rede: string): ContaRede => ({
  rede, status: "conectada", perfil: null, temToken: true, conectadoEm: new Date("2026-12-07T12:00:00Z"), expiraEm: null,
  dados: { paginaId: "p1", paginas: [{ id: "p1", nome: "Viti", foto: "f.jpg", igId: "ig1", igUser: "vitimarketing", igFoto: "ig.jpg" }] },
});
const TERMOS = /heygen|clone|avatar|\bIA\b|claude|anthropic|cpanel/i;

test("sem nada conectado: tudo fica não conectado ou em breve e nada publica", () => {
  const l = montarIntegracoes({ contas: [], video: null, provedorPronto: pronto, root: false });
  const por = Object.fromEntries(l.map((x) => [x.id, x]));
  assert.equal(por.instagram.estado, "nao_conectada");
  assert.equal(por.tiktok.estado, "em_breve");
  assert.equal(por.wordpress.estado, "em_breve");
  assert.equal(por.video.estado, "nao_conectada");
  const lib = liberacoes(l);
  assert.ok(Object.values(lib.publicar).every((x) => !x));
  assert.deepEqual(lib.video, { emCena: false, narrado: false });
});

test("Meta conectada mostra a conta escolhida e libera a publicação", () => {
  const l = montarIntegracoes({ contas: [meta("instagram"), meta("facebook")], video: null, provedorPronto: pronto, root: false });
  const ig = l.find((x) => x.id === "instagram")!, fb = l.find((x) => x.id === "facebook")!;
  assert.equal(ig.estado, "conectada"); assert.equal(ig.conta, "@vitimarketing"); assert.equal(ig.foto, "ig.jpg");
  assert.equal(fb.conta, "Viti");
  const lib = liberacoes(l);
  assert.equal(lib.publicar.instagram, true); assert.equal(lib.publicar.linkedin, false);
});

test("YouTube conectado ainda não publica (publicação não existe)", () => {
  const yt: ContaRede = { rede: "youtube", status: "conectada", perfil: null, temToken: true, conectadoEm: new Date(), expiraEm: new Date(Date.now() + 1e7), dados: { conta: "Canal" } };
  const l = montarIntegracoes({ contas: [yt], video: null, provedorPronto: () => true, root: false });
  const y = l.find((x) => x.id === "youtube")!;
  assert.equal(y.estado, "conectada"); assert.equal(y.publica, false);
});

test("site só conta como conectado com o acesso salvo", () => {
  const meio: ContaRede = { rede: "site", status: "conectada", perfil: "https://www.cliente.com.br/", temToken: false, conectadoEm: null, expiraEm: null, dados: { cpanel: {} } };
  assert.equal(montarIntegracoes({ contas: [meio], video: null, provedorPronto: pronto, root: false }).find((x) => x.id === "site")!.estado, "nao_conectada");
  const ok = { ...meio, temToken: true };
  const s = montarIntegracoes({ contas: [ok], video: null, provedorPronto: pronto, root: false }).find((x) => x.id === "site")!;
  assert.equal(s.estado, "conectada"); assert.equal(s.conta, "cliente.com.br");
});

test("vídeo: o cliente nunca vê fornecedor nem nomes internos; o root vê", () => {
  const video = { avatarId: "a1", avatarNome: "Gleisson Avatar 2", vozId: "v1", vozNome: "Gleisson voz", contaPronta: true };
  const cli = montarIntegracoes({ contas: [meta("instagram")], video, provedorPronto: pronto, root: false });
  assert.ok(!TERMOS.test(JSON.stringify(cli)), JSON.stringify(cli));
  assert.ok(cli.every((x) => x.fornecedor === undefined && x.detalhe === undefined));
  assert.deepEqual(liberacoes(cli).video, { emCena: true, narrado: true });
  const root = montarIntegracoes({ contas: [], video, provedorPronto: pronto, root: true }).find((x) => x.id === "video")!;
  assert.equal(root.fornecedor, "HeyGen"); assert.match(root.detalhe ?? "", /Gleisson Avatar 2/);
});

test("só voz, sem clone: libera o narrado e não o vídeo em cena", () => {
  const l = montarIntegracoes({ contas: [], video: { avatarId: null, avatarNome: null, vozId: "v1", vozNome: null, contaPronta: true }, provedorPronto: pronto, root: false });
  assert.deepEqual(liberacoes(l).video, { emCena: false, narrado: true });
  const sem = montarIntegracoes({ contas: [], video: { avatarId: "a", avatarNome: null, vozId: "v", vozNome: null, contaPronta: false }, provedorPronto: pronto, root: false });
  assert.deepEqual(liberacoes(sem).video, { emCena: false, narrado: false });
});
