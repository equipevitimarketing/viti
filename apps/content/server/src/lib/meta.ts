// Meta (Facebook e Instagram): token de longa duração, tokens de Página e publicação de carrossel.
import { createHmac, timingSafeEqual } from "node:crypto";
const V = () => process.env.META_GRAPH_VERSION ?? "v21.0";
// "facebook": conta profissional ligada a uma Página (Login do Facebook). "instagram": login direto pelo Instagram, sem Página.
export type Via = "facebook" | "instagram";
const G = (caminho: string, via: Via = "facebook") =>
  `https://graph.${via === "instagram" ? "instagram" : "facebook"}.com/${V()}/${caminho.replace(/^\//, "")}`;

async function graph<T = any>(caminho: string, params: Record<string, string> = {}, metodo: "GET" | "POST" = "GET", via: Via = "facebook"): Promise<T> {
  const corpo = new URLSearchParams(params);
  let r: Response;
  try {
    r = metodo === "GET"
      ? await fetch(`${G(caminho, via)}?${corpo}`)
      : await fetch(G(caminho, via), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo });
  } catch { throw new Error("Não deu para falar com a Meta agora. Tente de novo em alguns minutos."); }
  const d = (await r.json().catch(() => ({}))) as any;
  if (!r.ok || d.error) {
    const e = d.error ?? {};
    throw new Error(`Meta: ${e.error_user_msg ?? e.message ?? `erro ${r.status}`}${e.code ? ` (código ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""})` : ""}`);
  }
  return d as T;
}

export type PaginaMeta = { id: string; nome: string; token: string; foto: string | null; igId: string | null; igUser: string | null; igFoto: string | null };

// Troca o token curto (1 a 2 h) por um de ~60 dias e pega o token de cada Página.
// Token de Página obtido a partir de um token de usuário longo não expira.
export async function contasMeta(tokenCurto: string) {
  const longo = await graph<{ access_token: string; expires_in?: number }>("oauth/access_token", {
    grant_type: "fb_exchange_token", client_id: process.env.META_APP_ID!, client_secret: process.env.META_APP_SECRET!, fb_exchange_token: tokenCurto,
  });
  const [paginas, eu] = await Promise.all([paginasMeta(longo.access_token), graph<{ id: string }>("me", { fields: "id", access_token: longo.access_token })]);
  return { tokenUsuario: longo.access_token, usuarioMetaId: eu.id, expiraEm: longo.expires_in ? new Date(Date.now() + longo.expires_in * 1000) : null, paginas };
}

// Relê nome, foto e Instagram de uma Página só, com o token da própria Página (sem token de usuário).
export async function paginaMeta(paginaId: string, tokenPagina: string): Promise<PaginaMeta> {
  const p = await graph<any>(paginaId, { fields: "id,name,picture.type(square){url},instagram_business_account{id,username,profile_picture_url}", access_token: tokenPagina });
  const ig = p.instagram_business_account;
  return { id: p.id, nome: p.name, token: tokenPagina, foto: p.picture?.data?.url ?? null, igId: ig?.id ?? null, igUser: ig?.username ?? null, igFoto: ig?.profile_picture_url ?? null };
}

// --- Login direto pelo Instagram (conta Comercial ou Criador, sem Página do Facebook) ---
// O código vira token curto em api.instagram.com; aqui ele vira um de ~60 dias, renovável.
export async function contaInstagram(tokenCurto: string) {
  const longo = await graph<{ access_token: string; expires_in?: number }>("access_token", {
    grant_type: "ig_exchange_token", client_secret: process.env.INSTAGRAM_APP_SECRET!, access_token: tokenCurto,
  }, "GET", "instagram");
  const eu = await graph<{ user_id: string; id: string; username: string; name?: string; profile_picture_url?: string; account_type?: string }>("me", {
    fields: "user_id,username,name,profile_picture_url,account_type", access_token: longo.access_token,
  }, "GET", "instagram");
  return {
    token: longo.access_token, expiraEm: longo.expires_in ? new Date(Date.now() + longo.expires_in * 1000) : null,
    igId: eu.user_id ?? eu.id, igUser: eu.username, nome: eu.name ?? eu.username, igFoto: eu.profile_picture_url ?? null,
  };
}

// Renova o token do login direto (precisa ter mais de 24 h e ainda valer). Devolve mais ~60 dias.
export async function renovarInstagram(token: string) {
  const d = await graph<{ access_token: string; expires_in?: number }>("refresh_access_token", { grant_type: "ig_refresh_token", access_token: token }, "GET", "instagram");
  return { token: d.access_token, expiraEm: d.expires_in ? new Date(Date.now() + d.expires_in * 1000) : null };
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Espera o contêiner ficar FINISHED. Passado o limite, para com uma mensagem clara (antes publicava mesmo assim e a Meta recusava).
async function esperarPronto(id: string, token: string, via: Via, limiteMs: number, oque: string) {
  const fim = Date.now() + limiteMs;
  for (let pausa = 2000; ; pausa = Math.min(pausa + 1000, 8000)) {
    const s = await graph<{ status_code: string; status?: string }>(id, { fields: "status_code,status", access_token: token }, "GET", via);
    if (s.status_code === "FINISHED") return;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram recusou ${oque}: ${s.status ?? s.status_code}`);
    if (Date.now() > fim) throw new Error(`O Instagram ainda está processando ${oque}. Tente publicar de novo em alguns minutos.`);
    await espera(pausa);
  }
}

// "Mídia não está pronta" (9007 / 2207027) mesmo com o contêiner FINISHED: espera e tenta de novo algumas vezes.
async function publicarQuandoPronto(igId: string, criacaoId: string, token: string, via: Via) {
  for (let i = 0; ; i++) {
    try {
      return await graph<{ id: string }>(`${igId}/media_publish`, { creation_id: criacaoId, access_token: token }, "POST", via);
    } catch (e) {
      if (i >= 5 || !/c[oó]digo 9007|2207027/.test((e as Error).message)) throw e;
      await espera(5000 * (i + 1));
    }
  }
}

// Instagram: um contêiner por imagem, o contêiner do carrossel e a publicação. Imagens em JPEG com URL pública.
export async function publicarInstagram(igId: string, token: string, imagens: string[], legenda: string, via: Via = "facebook") {
  if (imagens.length < 2 || imagens.length > 10) throw new Error("O carrossel do Instagram precisa ter de 2 a 10 imagens.");
  const filhos: string[] = [];
  for (const url of imagens) {
    const c = await graph<{ id: string }>(`${igId}/media`, { image_url: url, is_carousel_item: "true", access_token: token }, "POST", via);
    filhos.push(c.id);
  }
  const carrossel = await graph<{ id: string }>(`${igId}/media`, { media_type: "CAROUSEL", children: filhos.join(","), caption: legenda, access_token: token }, "POST", via);
  // O Instagram baixa as imagens antes de liberar a publicação.
  await esperarPronto(carrossel.id, token, via, 3 * 60_000, "as imagens");
  const pub = await publicarQuandoPronto(igId, carrossel.id, token, via);
  const info = await graph<{ permalink?: string }>(pub.id, { fields: "permalink", access_token: token }, "GET", via).catch(() => ({ permalink: undefined }));
  return { id: pub.id, link: info.permalink ?? null };
}

// Página do Facebook: fotos sem publicar e um post com todas elas.
export async function publicarFacebook(paginaId: string, token: string, imagens: string[], texto: string) {
  const fotos: string[] = [];
  for (const url of imagens) {
    const f = await graph<{ id: string }>(`${paginaId}/photos`, { url, published: "false", access_token: token }, "POST");
    fotos.push(f.id);
  }
  const post = await graph<{ id: string }>(`${paginaId}/feed`, {
    message: texto, attached_media: JSON.stringify(fotos.map((id) => ({ media_fbid: id }))), access_token: token,
  }, "POST");
  return { id: post.id, link: `https://www.facebook.com/${post.id}` };
}

// Páginas que o usuário autorizou, com o token de cada uma, a foto e o Instagram profissional ligado.
export async function paginasMeta(tokenUsuario: string) {
  const paginas: PaginaMeta[] = [];
  let depois: string | undefined;
  do {
    const d = await graph<{ data: any[]; paging?: { cursors?: { after?: string }; next?: string } }>("me/accounts", {
      fields: "id,name,access_token,picture.type(square){url},instagram_business_account{id,username,profile_picture_url}",
      limit: "100", access_token: tokenUsuario, ...(depois ? { after: depois } : {}),
    });
    for (const p of d.data ?? []) {
      const ig = p.instagram_business_account;
      paginas.push({ id: p.id, nome: p.name, token: p.access_token, foto: p.picture?.data?.url ?? null, igId: ig?.id ?? null, igUser: ig?.username ?? null, igFoto: ig?.profile_picture_url ?? null });
    }
    depois = d.paging?.next ? d.paging.cursors?.after : undefined;
  } while (depois);
  return paginas;
}

// Reels no Instagram: contêiner REELS com o MP4 público, espera o processamento e publica.
// rotuloIA: marca "Informações de IA" (is_ai_generated). Se a Meta recusar o parâmetro, publica sem ele
// e devolve rotulo "manual" para a equipe marcar no app.
export async function publicarReelInstagram(igId: string, token: string, videoUrl: string, legenda: string, capaUrl?: string, via: Via = "facebook", rotuloIA = false) {
  const params = {
    media_type: "REELS", video_url: videoUrl, caption: legenda, share_to_feed: "true", access_token: token,
    ...(capaUrl ? { cover_url: capaUrl } : {}),
  };
  let rotulo: "aplicado" | "manual" | null = null;
  let c: { id: string };
  if (rotuloIA) {
    try { c = await graph<{ id: string }>(`${igId}/media`, { ...params, is_ai_generated: "true" }, "POST", via); rotulo = "aplicado"; }
    catch (e) {
      if (!/is_ai_generated|param|parâmetro|\(código 100\b/i.test((e as Error).message)) throw e;
      c = await graph<{ id: string }>(`${igId}/media`, params, "POST", via);
      rotulo = "manual";
    }
  } else c = await graph<{ id: string }>(`${igId}/media`, params, "POST", via);
  for (let i = 0; ; i++) {
    const s = await graph<{ status_code: string; status?: string }>(c.id, { fields: "status_code,status", access_token: token }, "GET", via);
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram recusou o vídeo: ${s.status ?? s.status_code}`);
    if (i > 100) throw new Error("O Instagram demorou mais de 8 minutos para processar o vídeo. Tente publicar de novo.");
    await espera(5000);
  }
  const pub = await publicarQuandoPronto(igId, c.id, token, via);
  const info = await graph<{ permalink?: string }>(pub.id, { fields: "permalink", access_token: token }, "GET", via).catch(() => ({ permalink: undefined }));
  return { id: pub.id, link: info.permalink ?? null, rotulo };
}

// Vídeo na Página do Facebook (a Meta baixa o MP4 da URL pública).
export async function publicarVideoFacebook(paginaId: string, token: string, videoUrl: string, texto: string) {
  const v = await graph<{ id: string }>(`${paginaId}/videos`, { file_url: videoUrl, description: texto, access_token: token }, "POST");
  return { id: v.id, link: `https://www.facebook.com/${paginaId}/videos/${v.id}` };
}

// signed_request dos avisos da Meta (remoção do app e pedido de exclusão de dados): base64url(assinatura).base64url(json), HMAC-SHA256 com o segredo do app.

export function lerSignedRequest(signed: string, segredo: string): { user_id?: string; algorithm?: string } | null {
  const [sig, carga] = String(signed ?? "").split(".");
  if (!sig || !carga || !segredo) return null;
  const esperado = createHmac("sha256", segredo).update(carga).digest();
  const recebido = Buffer.from(sig.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return null;
  try {
    const d = JSON.parse(Buffer.from(carga.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return d?.algorithm && String(d.algorithm).toUpperCase() !== "HMAC-SHA256" ? null : d;
  } catch { return null; }
}
