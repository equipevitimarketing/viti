import { PDFDocument } from "pdf-lib";

// LinkedIn (Community Management API): Páginas que a pessoa administra e post na Página.
// Cada versão vale cerca de 1 ano; 202511 já saiu do ar. Trocar pelo .env (LINKEDIN_VERSION) sem novo deploy.
export const VERSAO = () => process.env.LINKEDIN_VERSION?.trim() || "202605";
const cab = (token: string, extra: Record<string, string> = {}) => ({
  Authorization: `Bearer ${token}`, "LinkedIn-Version": VERSAO(), "X-Restli-Protocol-Version": "2.0.0", ...extra,
});

async function li<T = any>(caminho: string, token: string, init: RequestInit = {}): Promise<{ dados: T; resp: Response }> {
  let r: Response;
  try { r = await fetch(`https://api.linkedin.com/rest/${caminho}`, { ...init, headers: { ...cab(token), ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as object) } }); }
  catch { throw new Error("Não deu para falar com o LinkedIn agora. Tente de novo em alguns minutos."); }
  const texto = await r.text();
  const dados = (texto ? JSON.parse(texto) : {}) as any;
  if (!r.ok) throw new Error(`LinkedIn: ${dados.message ?? `erro ${r.status}`}`);
  return { dados, resp: r };
}

// Renova o token (60 dias) com o refresh token (1 ano), quando o LinkedIn entrega um ao app.
export async function renovarLinkedin(renovar: string) {
  const corpo = new URLSearchParams({ grant_type: "refresh_token", refresh_token: renovar, client_id: process.env.LINKEDIN_CLIENT_ID ?? "", client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? "" });
  const r = await fetch("https://www.linkedin.com/oauth/v2/accessToken", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo }).catch(() => null);
  const d = (await r?.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; refresh_token?: string } | undefined;
  if (!r?.ok || !d?.access_token) return null;
  return { token: d.access_token, renovar: d.refresh_token ?? renovar, expiraEm: d.expires_in ? new Date(Date.now() + d.expires_in * 1000) : null };
}

export type PaginaLinkedin = { id: string; nome: string; foto: string | null };

export async function paginasLinkedin(token: string): Promise<PaginaLinkedin[]> {
  const { dados } = await li<{ elements?: { organization: string }[] }>("organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED", token);
  const paginas: PaginaLinkedin[] = [];
  for (const el of dados.elements ?? []) {
    const id = el.organization.split(":").pop()!;
    const nome = await li<{ localizedName?: string }>(`organizations/${id}`, token).then((x) => x.dados.localizedName ?? `Página ${id}`).catch(() => `Página ${id}`);
    paginas.push({ id, nome, foto: null });
  }
  return paginas;
}

// "Little text format" do LinkedIn: escapa os caracteres reservados; hashtags viram links de hashtag.
export function textoLinkedin(texto: string, hashtags: string[] = []) {
  const esc = (t: string) => t.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => `\\${c}`);
  const tags = hashtags.map((h) => `{hashtag|\\#|${h.replace(/[^\p{L}\p{N}_]/gu, "")}}`).join(" ");
  return [esc(texto), tags].filter(Boolean).join("\n\n");
}

// Junta os slides (JPEG 1080x1350) num PDF: no LinkedIn, documento vira carrossel deslizável.
export async function pdfDosSlides(jpegs: Buffer[]) {
  const pdf = await PDFDocument.create();
  for (const j of jpegs) {
    const img = await pdf.embedJpg(j);
    const pg = pdf.addPage([img.width, img.height]);
    pg.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  // Sigilo: o PDF publicado não leva nome de biblioteca nem de ferramenta nos metadados.
  pdf.setProducer(""); pdf.setCreator("");
  return Buffer.from(await pdf.save());
}

export async function publicarLinkedin(orgId: string, token: string, pdf: Buffer, titulo: string, texto: string) {
  const owner = `urn:li:organization:${orgId}`;
  const { dados: ini } = await li<{ value: { uploadUrl: string; document: string } }>("documents?action=initializeUpload", token, {
    method: "POST", body: JSON.stringify({ initializeUploadRequest: { owner } }),
  });
  const up = await fetch(ini.value.uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" }, body: new Uint8Array(pdf) }).catch(() => null);
  if (!up || !up.ok) throw new Error(`LinkedIn recusou o envio do documento${up ? ` (${up.status})` : ""}.`);
  const { resp } = await li("posts", token, {
    method: "POST",
    body: JSON.stringify({
      author: owner, commentary: texto, visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: titulo.slice(0, 200), id: ini.value.document } },
      lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
    }),
  });
  const id = resp.headers.get("x-restli-id") ?? "";
  return { id, link: id ? `https://www.linkedin.com/feed/update/${id}` : null };
}
