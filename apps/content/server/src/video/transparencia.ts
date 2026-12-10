// Publicação segura de vídeos com o apresentador digital (modo "clone") em Reels, TikTok e Shorts.
// Regras do usuário (2026-12-10):
// 1. Roteiro e transparência: fatos e fontes primárias conferidos antes de gravar, print das fontes no vídeo
//    e o aviso de transparência na descrição.
// 2. Rótulo nas plataformas: Instagram "Informações de IA" (pela API, quando aceita), YouTube "conteúdo alterado
//    ou sintético" e TikTok "conteúdo gerado por IA"; tema eleitoral ou político restrito não vai com o apresentador.
// 3. SEO e GEO: legenda SRT e transcrição do texto exato, descrição com resumo em 2 linhas e lista de fontes,
//    e o autor real no VideoObject quando o vídeo entrar num site.
import type { RoteiroVideo } from "../gerar/esquemas.js";

// Texto pedido pelo usuário: vai em toda legenda de vídeo feito com o apresentador digital.
export const AVISO_AVATAR = "Apresentado por meu avatar digital oficial, com roteiro e curadoria 100% próprios";

export const usaApresentador = (modo: string | null | undefined) => modo === "clone";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Coloca o aviso no fim do texto (uma vez só), antes das hashtags se elas vierem juntas.
export function comAvisoAvatar(texto: string) {
  const t = (texto ?? "").trim();
  if (semAcento(t).includes(semAcento(AVISO_AVATAR))) return t;
  return t ? `${t}\n\n${AVISO_AVATAR}.` : `${AVISO_AVATAR}.`;
}

// Temas eleitorais: as redes restringem ou desmonetizam apresentador sintético nesses contextos.
// Só termos claramente eleitorais ou partidários. "Voto do relator", "Senado aprova lei" e decisões de tribunal
// não entram aqui; a leitura do contexto fica com o roteiro (temaPolitico).
const ELEITORAL = [
  /\beleicao\b/, /\beleicoes\b/, /\beleitora(l|is)\b/, /\bcandidaturas?\b/, /\bpre-?candidat/,
  /\bcandidat(o|a|os|as) a (prefeit|vereador|deputad|senador|governador|president)/,
  /\bpartido politico\b/, /\bpartidos politicos\b/, /\bcampanha (eleitoral|politica)\b/, /\bpropaganda eleitoral\b/, /\btse\b/,
  /\burna(s)? eletronica/, /\bvote em\b/, /\bvotar em\b/, /\bvote no\b/, /\bvote na\b/, /\bsegundo turno\b/, /\bprimeiro turno\b/,
  /\bplebiscito\b/, /\breferendo\b/, /\bfiliacao partidaria\b/,
];
export function termosEleitorais(...textos: (string | null | undefined)[]) {
  const t = semAcento(textos.filter(Boolean).join(" \n "));
  const achados = new Set<string>();
  for (const r of ELEITORAL) { const m = t.match(r); if (m) achados.add(m[0].trim()); }
  return [...achados];
}

export type FonteRoteiro = RoteiroVideo["fontes"][number];
export type Conferencia = {
  // Afirmações da fala que não têm respaldo no material ou ficaram sem fonte.
  semRespaldo: FonteRoteiro[];
  // Fontes citadas que não são primárias (blog, rede social, "especialistas dizem").
  secundarias: FonteRoteiro[];
  // Motivo do bloqueio por tema eleitoral ou político; vazio se pode seguir.
  politico: string | null;
  // O vídeo tem fonte, mas nenhuma cena mostra o print dela.
  semProvaVisual: boolean;
};

// Confere o roteiro antes de gravar o apresentador.
export function conferirRoteiro(r: RoteiroVideo, o: { tema?: string; fonteUrl?: string | null; fonteTitulo?: string | null }): Conferencia {
  const fontes = r.fontes ?? [];
  const semRespaldo = fontes.filter((f) => !f.noMaterial || !f.fonte?.trim());
  const secundarias = fontes.filter((f) => f.noMaterial && f.fonte?.trim() && !f.primaria);
  const termos = termosEleitorais(o.tema, r.fala, r.titulo, o.fonteTitulo);
  const politico = r.temaPolitico?.restrito
    ? (r.temaPolitico.motivo || "tema eleitoral ou político")
    : termos.length ? `termos eleitorais: ${termos.join(", ")}` : null;
  const temFonte = !!o.fonteUrl || fontes.some((f) => f.url);
  const mostra = (r.cenas ?? []).some((c) => c.tipo === "destaque_fonte" || c.tipo === "prova_fonte" || c.tipo === "fonte");
  return { semRespaldo, secundarias, politico, semProvaVisual: temFonte && !mostra };
}

// Pedido de correção quando o roteiro trouxe afirmação sem respaldo (uma nova tentativa antes de bloquear).
export const pedidoCorrecao = (c: Conferencia) => `

CORREÇÃO OBRIGATÓRIA ANTES DE GRAVAR: estas afirmações da fala não têm respaldo no material ou ficaram sem fonte:
${c.semRespaldo.map((f) => `- "${f.afirmacao}"${f.fonte ? ` (fonte indicada: ${f.fonte})` : ""}`).join("\n")}
Reescreva a fala sem essas afirmações (ou troque pelo que o material comprova) e liste em "fontes" só o que tem respaldo.`;

// Mensagem de bloqueio (vai para a tela; sem nomes de tecnologia).
export const erroSemRespaldo = (c: Conferencia) =>
  `Roteiro parado antes da gravação: ${c.semRespaldo.length === 1 ? "uma afirmação ficou" : `${c.semRespaldo.length} afirmações ficaram`} sem fonte que comprove (${c.semRespaldo.slice(0, 3).map((f) => `"${f.afirmacao.slice(0, 80)}"`).join("; ")}). Envie o link da fonte primária no material ou peça um ajuste tirando esse trecho.`;
export const erroPolitico = (motivo: string) =>
  `Tema eleitoral ou político (${motivo.slice(0, 160)}): este formato de vídeo não é usado nesses assuntos, porque as redes restringem o alcance. Crie a produção com o vídeo narrado ou gravado.`;

// --- Legenda SRT e transcrição ---
const hms = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n: number, d = 2) => String(n).padStart(d, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export type PalavraTempo = { w: string; s: number; e: number };
// Blocos de até 7 palavras / 42 caracteres, quebrando no fim da frase. O texto é o do roteiro aprovado
// (a voz foi gerada dele), então nomes próprios e termos técnicos saem escritos certo.
export function gerarSrt(palavras: PalavraTempo[]) {
  const blocos: PalavraTempo[][] = [];
  let atual: PalavraTempo[] = [];
  for (const p of palavras) {
    if (!p.w?.trim()) continue;
    const texto = [...atual, p].map((x) => x.w).join(" ");
    if (atual.length && (atual.length >= 7 || texto.length > 42)) { blocos.push(atual); atual = []; }
    atual.push(p);
    if (/[.!?]$/.test(p.w)) { blocos.push(atual); atual = []; }
  }
  if (atual.length) blocos.push(atual);
  return blocos.map((b, i) => `${i + 1}\n${hms(b[0].s)} --> ${hms(Math.max(b[b.length - 1].e, b[0].s + 0.3))}\n${b.map((x) => x.w).join(" ")}\n`).join("\n");
}
export function gerarTranscricao(fala: string) {
  return (fala ?? "").replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).join("\n") + "\n";
}

// --- Descrição do post ---
export type FonteLista = { nome: string; url: string | null };
// Fontes do vídeo, sem repetir: a fonte da produção primeiro e depois as do roteiro.
export function fontesDoVideo(r: Partial<RoteiroVideo> | null | undefined, fonte?: { url?: string; veiculo?: string; titulo?: string } | null): FonteLista[] {
  const lista: FonteLista[] = [];
  const add = (nome: string, url: string | null) => {
    const n = nome.trim();
    if (!n && !url) return;
    const chave = (url || n).toLowerCase().replace(/\/$/, "");
    if (lista.some((x) => (x.url || x.nome).toLowerCase().replace(/\/$/, "") === chave)) return;
    lista.push({ nome: n || url!, url });
  };
  if (fonte?.url || fonte?.veiculo) add([fonte.veiculo, fonte.titulo].filter(Boolean).join(": "), fonte.url || null);
  for (const f of r?.fontes ?? []) if (f.noMaterial && f.fonte) add(f.fonte, f.url || null);
  return lista;
}

export type RedeVideo = "instagram" | "facebook" | "youtube" | "tiktok";
// Descrição final do vídeo na rede: resumo direto em 2 linhas (YouTube e TikTok), o texto aprovado,
// a lista de fontes, o aviso do apresentador digital e as hashtags.
export function descricaoDoVideo(o: {
  rede: RedeVideo; texto: string; hashtags?: string[]; resumo?: string | null; fontes: FonteLista[]; apresentador: boolean;
}) {
  const partes: string[] = [];
  const texto = (o.texto ?? "").trim();
  if ((o.rede === "youtube" || o.rede === "tiktok") && o.resumo?.trim() && !texto.startsWith(o.resumo.trim())) partes.push(o.resumo.trim());
  if (texto) partes.push(texto);
  if (o.fontes.length) {
    // Instagram e TikTok não deixam link clicável na legenda: vai o nome da fonte; YouTube e Facebook levam o link.
    const comLink = o.rede === "youtube" || o.rede === "facebook";
    partes.push(`Fontes:\n${o.fontes.map((f) => `- ${f.nome}${comLink && f.url ? ` ${f.url}` : ""}`).join("\n")}`);
  }
  let final = partes.join("\n\n");
  if (o.apresentador) final = comAvisoAvatar(final);
  const tags = (o.hashtags ?? []).filter(Boolean).map((h) => `#${h.replace(/^#/, "")}`).join(" ");
  return tags ? `${final}\n\n${tags}` : final;
}

// --- Rótulo de conteúdo sintético por rede (parâmetro da API de publicação de cada uma) ---
// Instagram: is_ai_generated=true no contêiner (changelog da Meta, 22/06/2026).
// YouTube Data API: status.containsSyntheticMedia=true em videos.insert/update.
// TikTok Content Posting API: post_info.is_aigc=true.
export const ROTULO_SINTETICO = {
  instagram: { is_ai_generated: "true" },
  youtube: { status: { containsSyntheticMedia: true } },
  tiktok: { post_info: { is_aigc: true } },
} as const;

// Onde marcar à mão quando a publicação não é feita pela plataforma (ou a rede não aceitou o rótulo pela API).
export const ROTULO_MANUAL: Record<RedeVideo, string> = {
  instagram: "Antes de compartilhar, toque em \"Adicionar rótulo de IA\" (Informações de IA).",
  facebook: "Na publicação, ative \"Rótulo de IA\" em Configurações avançadas.",
  youtube: "Em Detalhes do vídeo > Mostrar mais > Conteúdo alterado ou sintético, marque \"Sim\".",
  tiktok: "Em \"Mais opções\", ative a chave \"Conteúdo gerado por IA\".",
};

// --- VideoObject (schema.org) para quando o vídeo entra num artigo ou página do site ---
export function videoObject(o: {
  nome: string; descricao: string; capaUrl: string; videoUrl: string; duracao: number; publicadoEm: Date;
  autor: { nome: string; url?: string | null; cargo?: string | null } | null; empresa: { nome: string; site?: string | null };
  transcricao: string;
}) {
  const s = Math.max(1, Math.round(o.duracao));
  const criador = o.autor
    ? { "@type": "Person", name: o.autor.nome, ...(o.autor.cargo ? { jobTitle: o.autor.cargo } : {}), ...(o.autor.url ? { url: o.autor.url } : {}), worksFor: { "@type": "Organization", name: o.empresa.nome } }
    : { "@type": "Organization", name: o.empresa.nome, ...(o.empresa.site ? { url: o.empresa.site } : {}) };
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: o.nome,
    description: o.descricao,
    thumbnailUrl: [o.capaUrl],
    contentUrl: o.videoUrl,
    uploadDate: o.publicadoEm.toISOString(),
    duration: `PT${Math.floor(s / 60) ? `${Math.floor(s / 60)}M` : ""}${s % 60}S`,
    inLanguage: "pt-BR",
    creator: criador,
    author: criador,
    publisher: { "@type": "Organization", name: o.empresa.nome, ...(o.empresa.site ? { url: o.empresa.site } : {}) },
    transcript: o.transcricao.trim(),
  };
}
