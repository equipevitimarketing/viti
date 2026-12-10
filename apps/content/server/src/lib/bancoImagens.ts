import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Pessoa da capa do carrossel, escolhida pelo contexto da produção:
// - foto do cliente (fotos que ele subiu e autorizou), preferida quando é a voz da marca;
// - pessoa pública, só quando o assunto é ela, com foto de licença livre (Wikimedia Commons) e crédito no slide;
// - banco de imagens com licença comercial (Pexels ou Pixabay, o que tiver chave), para os demais casos.

export type OrigemCapa = "foto_do_cliente" | "pessoa_publica" | "banco_de_imagens" | "sem_pessoa";
export type PedidoCapa = { origem: OrigemCapa; pessoaPublica: string; busca: string };
export type FotoEncontrada = {
  url: string; fonte: "pexels" | "pixabay" | "wikimedia"; autor: string; licenca: string; pagina: string;
  // Crédito que aparece no slide (licenças CC BY e CC BY-SA exigem). Vazio quando a licença não pede.
  credito: string;
};
type Buscador = typeof fetch;

// Wikimedia pede um User-Agent que identifique o serviço.
const UA = "VitiCONTENT/1.0 (https://content.vitimarketing.com.br)";
const TEMPO = 15_000;
const LIMITE_FOTO = 12 * 1024 * 1024;

const json = async (f: Buscador, url: string, headers: Record<string, string> = {}) => {
  const r = await f(url, { headers: { "User-Agent": UA, ...headers }, signal: AbortSignal.timeout(TEMPO) });
  if (!r.ok) throw new Error(`banco de imagens respondeu ${r.status}`);
  return r.json() as Promise<any>;
};

const semHtml = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

// Só licenças que permitem uso comercial e adaptação (recorte). Nada de NC (não comercial), ND (sem derivação) ou "uso justo".
export function licencaLivre(nome: string) {
  const l = nome.toLowerCase().replace(/[\s_-]+/g, " ").trim();
  if (!l || /\bnc\b|\bnd\b|non ?commercial|no ?deriv|fair use|copyright|all rights/.test(l)) return false;
  return /^(cc0|public domain|pd\b|domínio público|cc by( sa)?( \d(\.\d)?)?( [a-z]{2,3})?$)/.test(l);
}
export const exigeCredito = (licenca: string) => /^cc by/i.test(licenca.replace(/[-_]/g, " "));

// Pessoa pública: item do Wikidata que é humano (P31 = Q5) e tem imagem (P18), com a licença conferida no Commons.
export async function buscarPessoaPublica(nome: string, f: Buscador = fetch): Promise<FotoEncontrada | null> {
  const q = nome.trim();
  if (!q) return null;
  const busca = await json(f, `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=5&language=pt&uselang=pt&search=${encodeURIComponent(q)}`);
  const ids: string[] = (busca.search ?? []).map((x: { id: string }) => x.id).filter(Boolean);
  if (!ids.length) return null;
  const ents = await json(f, `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=${ids.join("|")}`);
  for (const id of ids) {
    const claims = ents.entities?.[id]?.claims ?? {};
    const humano = (claims.P31 ?? []).some((c: any) => c.mainsnak?.datavalue?.value?.id === "Q5");
    const arquivo: string | undefined = claims.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!humano || !arquivo) continue;
    const info = await json(f, `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1400&titles=${encodeURIComponent(`File:${arquivo}`)}`);
    const pagina = Object.values(info.query?.pages ?? {})[0] as any;
    const ii = pagina?.imageinfo?.[0];
    if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime ?? "")) continue;
    const meta = ii.extmetadata ?? {};
    const licenca = semHtml(meta.LicenseShortName?.value ?? "");
    if (!licencaLivre(licenca)) continue;
    const autor = semHtml(meta.Artist?.value ?? "") || "autor desconhecido";
    return {
      url: ii.thumburl ?? ii.url, fonte: "wikimedia", autor: autor.slice(0, 80), licenca, pagina: ii.descriptionurl ?? "",
      credito: exigeCredito(licenca) ? `Foto: ${autor.slice(0, 60)} · ${licenca} · Wikimedia Commons` : "",
    };
  }
  return null;
}

// Banco de imagens: Pexels ou Pixabay, licença livre para uso comercial, sem crédito obrigatório.
// Usa o que tiver chave no servidor (PEXELS_API_KEY ou PIXABAY_API_KEY); com as duas, tenta o Pexels primeiro.
// pular = quantas fotos desta mesma busca já foram usadas (Refazer traz outra pessoa).
export async function buscarBanco(busca: string, pular = 0, f: Buscador = fetch, pexels = process.env.PEXELS_API_KEY, pixabay = process.env.PIXABAY_API_KEY): Promise<FotoEncontrada | null> {
  const q = busca.trim();
  if (!q) return null;
  if (pexels) {
    const achou = await buscarPexels(q, pular, f, pexels).catch(() => null);
    if (achou) return achou;
  }
  return pixabay ? buscarPixabay(q, pular, f, pixabay) : null;
}

async function buscarPexels(q: string, pular: number, f: Buscador, chave: string): Promise<FotoEncontrada | null> {
  const d = await json(f, `https://api.pexels.com/v1/search?per_page=15&orientation=portrait&query=${encodeURIComponent(q)}`, { Authorization: chave });
  const fotos: any[] = (d.photos ?? []).filter((p: any) => p?.src?.original);
  if (!fotos.length) return null;
  const p = fotos[pular % fotos.length];
  return { url: `${p.src.original}?auto=compress&cs=tinysrgb&w=1400`, fonte: "pexels", autor: String(p.photographer ?? ""), licenca: "Pexels", pagina: String(p.url ?? ""), credito: "" };
}

// Pixabay: a chave sai na hora ao criar a conta. Pede para baixar a imagem (não usar o link direto), o que já fazemos.
async function buscarPixabay(q: string, pular: number, f: Buscador, chave: string): Promise<FotoEncontrada | null> {
  const d = await json(f, `https://pixabay.com/api/?key=${encodeURIComponent(chave)}&image_type=photo&orientation=vertical&safesearch=true&per_page=20&q=${encodeURIComponent(q.slice(0, 100))}`);
  const fotos: any[] = (d.hits ?? []).filter((p: any) => p?.largeImageURL);
  if (!fotos.length) return null;
  const p = fotos[pular % fotos.length];
  return { url: String(p.largeImageURL), fonte: "pixabay", autor: String(p.user ?? ""), licenca: "Pixabay", pagina: String(p.pageURL ?? ""), credito: "" };
}

export const bancoConfigurado = () => !!(process.env.PEXELS_API_KEY || process.env.PIXABAY_API_KEY);

// B-roll do vídeo narrado: vídeo curto do banco (Pixabay primeiro, depois Pexels), licença livre para uso comercial.
// Escolhe o arquivo de até ~1920 px, com 3 s ou mais; pular traz o próximo resultado da mesma busca.
export type VideoEncontrado = { url: string; fonte: "pixabay" | "pexels"; autor: string; pagina: string; largura: number; altura: number; duracao: number };
export async function buscarVideoBanco(busca: string, pular = 0, f: Buscador = fetch, pixabay = process.env.PIXABAY_API_KEY, pexels = process.env.PEXELS_API_KEY): Promise<VideoEncontrado | null> {
  const q = busca.trim().slice(0, 100);
  if (!q) return null;
  if (pixabay) {
    const d = await json(f, `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabay)}&safesearch=true&per_page=20&q=${encodeURIComponent(q)}`).catch(() => null);
    const hits: any[] = (d?.hits ?? []).filter((h: any) => (h?.duration ?? 0) >= 3);
    const opcoes = hits.map((h) => {
      const v = h.videos ?? {};
      const arq = [v.medium, v.large, v.small].find((x: any) => x?.url && x.width && x.width <= 1920);
      return arq ? { url: String(arq.url), fonte: "pixabay" as const, autor: String(h.user ?? ""), pagina: String(h.pageURL ?? ""), largura: Number(arq.width), altura: Number(arq.height), duracao: Number(h.duration) } : null;
    }).filter((x): x is VideoEncontrado => !!x);
    if (opcoes.length) return opcoes[pular % opcoes.length];
  }
  if (pexels) {
    const d = await json(f, `https://api.pexels.com/videos/search?per_page=15&query=${encodeURIComponent(q)}`, { Authorization: pexels }).catch(() => null);
    const opcoes = ((d?.videos ?? []) as any[]).filter((v) => (v?.duration ?? 0) >= 3).map((v) => {
      const arq = ((v.video_files ?? []) as any[]).filter((x) => x?.link && x.width && Math.max(x.width, x.height) <= 1920).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return arq ? { url: String(arq.link), fonte: "pexels" as const, autor: String(v.user?.name ?? ""), pagina: String(v.url ?? ""), largura: Number(arq.width), altura: Number(arq.height), duracao: Number(v.duration) } : null;
    }).filter((x): x is VideoEncontrado => !!x);
    if (opcoes.length) return opcoes[pular % opcoes.length];
  }
  return null;
}

// Chave da escolha, para reaproveitar a foto ou trazer a próxima no Refazer.
export const chaveCapa = (p: PedidoCapa) => `${p.origem}:${(p.origem === "pessoa_publica" ? p.pessoaPublica : p.busca).trim().toLowerCase()}`;

// Procura a foto conforme a escolha. Pessoa pública sem foto livre cai no banco (se houver busca).
export async function encontrarFotoCapa(p: PedidoCapa, opcoes: { pessoasPublicas: boolean; pular?: number; f?: Buscador }): Promise<FotoEncontrada | null> {
  const f = opcoes.f ?? fetch;
  if (p.origem === "pessoa_publica" && opcoes.pessoasPublicas) {
    const achou = await buscarPessoaPublica(p.pessoaPublica, f).catch(() => null);
    if (achou) return achou;
  }
  if (p.origem === "banco_de_imagens" || p.origem === "pessoa_publica") return buscarBanco(p.busca, opcoes.pular ?? 0, f).catch(() => null);
  return null;
}

// Baixa a foto para a pasta da produção. Devolve o nome do arquivo salvo, o tipo e o tamanho.
export async function baixarFoto(url: string, pasta: string, f: Buscador = fetch) {
  const r = await f(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30_000) });
  const mime = (r.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error(`foto indisponível (${r.status} ${mime})`);
  const dados = Buffer.from(await r.arrayBuffer());
  if (dados.length > LIMITE_FOTO) throw new Error("foto grande demais");
  const nome = `capa-${createHash("sha1").update(url).digest("hex").slice(0, 12)}.${mime.split("/")[1].replace("jpeg", "jpg")}`;
  await mkdir(pasta, { recursive: true });
  await writeFile(path.join(pasta, nome), dados);
  return { caminho: nome, mime, tamanho: dados.length };
}

// Decide o que fazer com a capa depois da geração:
// "manter" = a foto do cliente escolhida é válida; "buscar" = procurar no banco ou pessoa pública; "reserva" = usar uma foto do cliente.
export function planoCapa(capa: PedidoCapa | undefined, fotoSlide1: string, validas: string[]): "manter" | "buscar" | "reserva" | "nada" {
  const ok = fotoSlide1 !== "nenhuma" && validas.includes(fotoSlide1);
  if (!capa) return ok ? "manter" : validas.length ? "reserva" : "nada";
  if (capa.origem === "pessoa_publica" || capa.origem === "banco_de_imagens") return "buscar";
  if (ok) return "manter";
  if (capa.origem === "sem_pessoa") return "nada";
  // Pediu foto do cliente mas o id não existe: busca pelo banco se houver descrição, senão usa uma foto do cliente.
  return capa.busca.trim() ? "buscar" : validas.length ? "reserva" : "nada";
}
