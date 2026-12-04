// Formatos que o painel oferece por rede. "ativo: false" aparece desligado na tela.
export const FORMATOS = {
  blog: { nome: "Blog", formatos: { artigo: "Artigo SEO/GEO" }, ativo: true },
  instagram: { nome: "Instagram", formatos: { carrossel: "Carrossel", reels: "Reels" }, ativo: true },
  linkedin: { nome: "LinkedIn (página da Viti)", formatos: { imagem: "Imagem + texto", pdf: "Carrossel em PDF" }, ativo: true },
  youtube: { nome: "YouTube Shorts", formatos: { shorts: "Shorts" }, ativo: true },
  tiktok: { nome: "TikTok", formatos: { video: "Vídeo" }, ativo: false, motivo: "Entra quando o app de desenvolvedor do TikTok estiver aprovado" },
} as const;

export type Rede = keyof typeof FORMATOS;
export type Formatos = Partial<Record<Rede, string[]>>;

// Converte a escolha de formatos na lista de peças a gerar.
export function pecasParaFormatos(formatos: Formatos) {
  const pecas: { tipo: string; rede: string | null }[] = [];
  const quer = (rede: Rede, f: string) => formatos[rede]?.includes(f) ?? false;

  if (quer("blog", "artigo")) pecas.push({ tipo: "artigo", rede: "blog" });
  const precisaCarrossel = quer("instagram", "carrossel") || quer("linkedin", "pdf") || quer("linkedin", "imagem");
  if (precisaCarrossel) pecas.push({ tipo: "carrossel", rede: null });
  const precisaVideo = quer("instagram", "reels") || quer("youtube", "shorts") || quer("tiktok", "video");
  if (precisaVideo) pecas.push({ tipo: "video", rede: null });

  for (const rede of ["instagram", "linkedin", "youtube", "tiktok"] as const) {
    if ((formatos[rede]?.length ?? 0) > 0 && FORMATOS[rede].ativo) pecas.push({ tipo: "legenda", rede });
  }
  return pecas;
}
