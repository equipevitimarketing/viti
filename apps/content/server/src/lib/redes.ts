import { VERSAO as versaoLinkedin } from "./linkedin.js";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Redes que o cliente pode marcar na configuração.
export const REDES = {
  site: { nome: "Site / blog", conexao: null, campo: "Endereço do site ou do blog" },
  instagram: { nome: "Instagram", conexao: "meta", campo: "@ do perfil (conta Comercial ou Criador de conteúdo)" },
  facebook: { nome: "Facebook", conexao: "meta", campo: "Link da página do Facebook" },
  linkedin: { nome: "LinkedIn", conexao: "linkedin", campo: "Link da página da empresa no LinkedIn" },
  youtube: { nome: "YouTube", conexao: "google", campo: "Link do canal" },
  tiktok: { nome: "TikTok", conexao: "tiktok", campo: "@ do perfil" },
} as const;
export type Rede = keyof typeof REDES;
export const IDS_REDES = Object.keys(REDES) as [Rede, ...Rede[]];

// Login oficial de cada provedor. Fica disponível quando as credenciais do app estão no .env.
const V = () => process.env.META_GRAPH_VERSION ?? "v21.0";
export const PROVEDORES = {
  meta: {
    nome: "Facebook",
    id: () => process.env.META_APP_ID, segredo: () => process.env.META_APP_SECRET,
    autorizar: () => `https://www.facebook.com/${V()}/dialog/oauth`,
    token: () => `https://graph.facebook.com/${V()}/oauth/access_token`,
    // Só o que a publicação usa: cada permissão a mais é mais uma a justificar na revisão da Meta.
    escopos: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"],
    separador: ",", chaveId: "client_id",
  },
  // Login direto pelo Instagram (conta Comercial ou Criador sem Página). Usa o ID e o segredo do app do Instagram,
  // que ficam no painel da Meta em Instagram > Configuração da API com login do Instagram (são outros, não os do app Meta).
  instagram: {
    nome: "Instagram",
    id: () => process.env.INSTAGRAM_APP_ID, segredo: () => process.env.INSTAGRAM_APP_SECRET,
    autorizar: () => "https://www.instagram.com/oauth/authorize",
    token: () => "https://api.instagram.com/oauth/access_token",
    escopos: ["instagram_business_basic", "instagram_business_content_publish"],
    separador: ",", chaveId: "client_id",
  },
  linkedin: {
    nome: "LinkedIn",
    id: () => process.env.LINKEDIN_CLIENT_ID, segredo: () => process.env.LINKEDIN_CLIENT_SECRET,
    autorizar: () => "https://www.linkedin.com/oauth/v2/authorization",
    token: () => "https://www.linkedin.com/oauth/v2/accessToken",
    // Community Management API (não convive com o OpenID no mesmo app): só escopos de Página.
    escopos: ["w_organization_social", "r_organization_social", "rw_organization_admin"],
    separador: " ", chaveId: "client_id",
  },
  google: {
    nome: "Google",
    id: () => process.env.GOOGLE_CLIENT_ID, segredo: () => process.env.GOOGLE_CLIENT_SECRET,
    autorizar: () => "https://accounts.google.com/o/oauth2/v2/auth",
    token: () => "https://oauth2.googleapis.com/token",
    escopos: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
    separador: " ", chaveId: "client_id", extras: { access_type: "offline", prompt: "consent" },
  },
  tiktok: {
    nome: "TikTok",
    id: () => process.env.TIKTOK_CLIENT_KEY, segredo: () => process.env.TIKTOK_CLIENT_SECRET,
    autorizar: () => "https://www.tiktok.com/v2/auth/authorize/",
    token: () => "https://open.tiktokapis.com/v2/oauth/token/",
    escopos: ["user.info.basic", "video.upload", "video.publish"],
    separador: ",", chaveId: "client_key",
  },
} as const;
export type Provedor = keyof typeof PROVEDORES;
export const provedorPronto = (p: Provedor) => !!(PROVEDORES[p].id() && PROVEDORES[p].segredo());
export const urlRetorno = (p: Provedor) => `${(process.env.URL_PUBLICA ?? "https://content.vitimarketing.com.br").replace(/\/$/, "")}/api/redes/retorno/${p}`;

export function urlAutorizacao(p: Provedor, state: string) {
  const c = PROVEDORES[p];
  const q = new URLSearchParams({
    [c.chaveId]: c.id()!, redirect_uri: urlRetorno(p), response_type: "code", state,
    scope: c.escopos.join(c.separador), ...("extras" in c ? c.extras : {}),
  });
  // LinkedIn: escopos ajustáveis pelo .env (LINKEDIN_ESCOPOS, separados por espaço) conforme o que o app tem liberado.
  if (p === "linkedin" && process.env.LINKEDIN_ESCOPOS) q.set("scope", process.env.LINKEDIN_ESCOPOS.trim().split(/[\s,]+/).join(" "));
  // Login do Facebook para Empresas pode usar uma configuração (config_id) no lugar dos escopos.
  if (p === "meta" && process.env.META_ESCOPOS) q.set("scope", process.env.META_ESCOPOS.trim().split(/[\s,]+/).join(","));
  if (p === "meta" && process.env.META_CONFIG_ID) { q.delete("scope"); q.set("config_id", process.env.META_CONFIG_ID); }
  // Instagram: sempre pede o login de novo, para a pessoa escolher a conta certa (e não a que estiver aberta no navegador).
  if (p === "instagram") q.set("force_reauth", "true");
  return `${c.autorizar()}?${q}`;
}

export async function trocarCodigo(p: Provedor, code: string) {
  const c = PROVEDORES[p];
  const corpo = new URLSearchParams({
    [c.chaveId]: c.id()!, client_secret: c.segredo()!, code, redirect_uri: urlRetorno(p), grant_type: "authorization_code",
  });
  const r = await fetch(c.token(), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo });
  const bruto = (await r.json().catch(() => ({}))) as Record<string, any>;
  // O Instagram responde { data: [{ access_token, user_id, permissions }] } (ou plano, nas versões antigas).
  const d = Array.isArray(bruto.data) ? { ...bruto, ...bruto.data[0] } : bruto;
  if (!r.ok || !d.access_token) throw new Error(d.error_description ?? d.error_message ?? d.error?.message ?? d.error ?? `A rede recusou a conexão (${r.status})`);
  return { token: d.access_token as string, usuarioId: d.user_id != null ? String(d.user_id) : null, renovar: (d.refresh_token as string | undefined) ?? null, expiraEm: d.expires_in ? new Date(Date.now() + Number(d.expires_in) * 1000) : null };
}

// Dados públicos da conta conectada (nome, páginas), para mostrar na tela.
export async function dadosDaConta(p: Provedor, token: string): Promise<Record<string, unknown>> {
  try {
    if (p === "meta") {
      const r = await fetch(`https://graph.facebook.com/${V()}/me/accounts?fields=name,id,instagram_business_account{username}&access_token=${encodeURIComponent(token)}`);
      const d = (await r.json()) as { data?: { name: string; id: string; instagram_business_account?: { username: string } }[] };
      return { paginas: (d.data ?? []).map((x) => ({ id: x.id, nome: x.name, instagram: x.instagram_business_account?.username ?? null })) };
    }
    if (p === "linkedin") {
      // Páginas que a pessoa administra (o post sai como a Página, urn:li:organization:<id>).
      const h = { Authorization: `Bearer ${token}`, "LinkedIn-Version": versaoLinkedin(), "X-Restli-Protocol-Version": "2.0.0" };
      const r = await fetch("https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED", { headers: h });
      const d = (await r.json()) as { elements?: { organization: string }[] };
      const orgs = (d.elements ?? []).map((x) => x.organization);
      return { organizacoes: orgs, conta: orgs.length ? `${orgs.length} Página(s) da empresa` : null };
    }
    if (p === "google") {
      const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${token}` } });
      const d = (await r.json()) as { items?: { snippet: { title: string } }[] };
      return { conta: d.items?.[0]?.snippet.title ?? null };
    }
    if (p === "tiktok") {
      const r = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=display_name", { headers: { Authorization: `Bearer ${token}` } });
      const d = (await r.json()) as { data?: { user?: { display_name?: string } } };
      return { conta: d.data?.user?.display_name ?? null };
    }
  } catch { /* os dados são só para exibir; a conexão vale mesmo sem eles */ }
  return {};
}

// Tokens cifrados com AES-256-GCM. A chave vem de REDES_CHAVE (ou, na falta, do JWT_SECRET).
const chave = () => createHash("sha256").update(process.env.REDES_CHAVE ?? process.env.JWT_SECRET ?? "").digest();
export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), dados].map((b) => b.toString("base64")).join(".");
}
export function decifrar(cifrado: string) {
  const [iv, tag, dados] = cifrado.split(".").map((x) => Buffer.from(x, "base64"));
  const d = createDecipheriv("aes-256-gcm", chave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(dados), d.final()]).toString("utf8");
}
