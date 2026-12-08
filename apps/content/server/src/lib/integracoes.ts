// Central de integrações (Configurações, passo 2): o que cada cliente tem ligado e o que isso libera na produção.
// Tudo é montado a partir das conexões da própria empresa. Nunca mistura empresas nem mostra a conta da Viti.

export type EstadoIntegracao = "conectada" | "nao_conectada" | "expirada" | "em_breve";
export type Integracao = {
  id: string;
  nome: string;
  categoria: "social" | "site" | "video";
  descricao: string;
  recursos: string[];
  estado: EstadoIntegracao;
  // a produção já consegue publicar ou gerar por esta integração
  publica: boolean;
  conta: string | null;
  foto: string | null;
  conectadoEm: string | null;
  // só para a equipe root: nome do fornecedor e detalhes de operação
  fornecedor?: string;
  detalhe?: string | null;
};

type Pagina = { id: string; nome: string; foto?: string | null; igId?: string | null; igUser?: string | null; instagram?: string | null; igFoto?: string | null };
export type ContaRede = { rede: string; status: string | null; dados: unknown; conectadoEm: Date | null; expiraEm: Date | null; perfil: string | null; temToken: boolean };
export type ConfigVideo = { avatarId: string | null; avatarNome: string | null; vozId: string | null; vozNome: string | null; contaPronta: boolean };

// Catálogo. "publicacaoPronta" diz se a plataforma já publica pelo painel; as outras conectam mas ainda não publicam.
const CATALOGO = [
  { id: "instagram", nome: "Instagram", categoria: "social", provedor: "meta", publicacaoPronta: true, descricao: "Publica carrossel e Reels no perfil profissional.", recursos: ["Carrossel", "Reels"] },
  { id: "facebook", nome: "Facebook", categoria: "social", provedor: "meta", publicacaoPronta: true, descricao: "Publica carrossel e vídeo na Página da empresa.", recursos: ["Carrossel", "Vídeo"] },
  { id: "linkedin", nome: "LinkedIn", categoria: "social", provedor: "linkedin", publicacaoPronta: true, descricao: "Publica o carrossel como documento na Página da empresa.", recursos: ["Documento deslizável"] },
  { id: "youtube", nome: "YouTube", categoria: "social", provedor: "google", publicacaoPronta: false, descricao: "Shorts no canal da empresa.", recursos: ["Shorts"] },
  { id: "tiktok", nome: "TikTok", categoria: "social", provedor: "tiktok", publicacaoPronta: false, descricao: "Vídeos no perfil da empresa.", recursos: ["Vídeo"] },
  { id: "site", nome: "Site / blog", categoria: "site", provedor: null, publicacaoPronta: true, descricao: "Publica o artigo com capa, entra no blog e no sitemap.", recursos: ["Artigo", "Blog", "Sitemap"] },
  { id: "wordpress", nome: "WordPress", categoria: "site", provedor: null, publicacaoPronta: false, descricao: "Artigos direto no painel do WordPress.", recursos: ["Artigo"] },
  { id: "video", nome: "Você em cena", categoria: "video", provedor: null, publicacaoPronta: true, descricao: "Reels com você em cena e narração com a sua voz.", recursos: ["Você em cena", "Sua voz"] },
] as const;

export const IDS_INTEGRACOES = CATALOGO.map((x) => x.id);

function contaMeta(rede: string, dados: unknown) {
  const d = dados as { paginaId?: string; paginas?: Pagina[]; confirmada?: boolean } | null;
  // Várias Páginas ainda sem a desta empresa confirmada: não mostra nome nem foto (podem ser de outra empresa) e não publica.
  if (d?.paginas && (d.confirmada === false || (d.confirmada === undefined && d.paginas.length > 1)))
    return { conta: "Falta confirmar a Página", foto: null, valida: true, pendente: true };
  const pg = d?.paginas?.find((x) => x.id === d.paginaId) ?? (rede === "instagram" ? d?.paginas?.find((x) => x.igId) : d?.paginas?.[0]);
  if (!pg) return { conta: null, foto: null, valida: false };
  if (rede === "instagram") {
    const u = pg.igUser ?? pg.instagram;
    return { conta: u ? `@${u}` : null, foto: pg.igFoto ?? null, valida: !!pg.igId || !!u };
  }
  return { conta: pg.nome, foto: pg.foto ?? null, valida: true };
}

// Monta a lista que a tela mostra. "root" decide se aparecem fornecedor e nomes internos (clone, voz).
export function montarIntegracoes(opts: { contas: ContaRede[]; video: ConfigVideo | null; provedorPronto: (p: string) => boolean; root: boolean; agora?: Date }): Integracao[] {
  const agora = opts.agora ?? new Date();
  return CATALOGO.map((c): Integracao => {
    const base = { id: c.id as string, nome: c.nome as string, categoria: c.categoria, descricao: c.descricao as string, recursos: [...c.recursos] as string[] };
    const vazio = { conta: null, foto: null, conectadoEm: null };

    if (c.id === "wordpress") return { ...base, ...vazio, estado: "em_breve", publica: false };

    if (c.id === "video") {
      const v = opts.video;
      const temVoz = !!(v?.vozId && v.contaPronta);
      const temClone = !!(temVoz && v?.avatarId);
      const recursos = [temClone ? "Você em cena" : null, temVoz ? "Sua voz" : null].filter(Boolean) as string[];
      return {
        ...base, ...vazio,
        nome: opts.root ? "Clone e voz" : base.nome,
        estado: temVoz ? "conectada" : "nao_conectada",
        publica: temVoz,
        recursos: recursos.length ? recursos : [...base.recursos],
        conta: temClone ? "Em cena e com a sua voz" : temVoz ? "Narração com a sua voz" : null,
        ...(opts.root ? { fornecedor: "HeyGen", detalhe: [v?.avatarNome && `Clone: ${v.avatarNome}`, v?.vozNome && `Voz: ${v.vozNome}`].filter(Boolean).join(" · ") || null } : {}),
      };
    }

    const r = opts.contas.find((x) => x.rede === c.id);
    if (c.id === "site") {
      const cpanel = !!(r?.dados as { cpanel?: unknown } | null)?.cpanel;
      const ok = r?.status === "conectada" && r.temToken && cpanel;
      return {
        ...base, estado: ok ? "conectada" : "nao_conectada", publica: !!ok,
        conta: ok ? (r?.perfil ?? null)?.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") ?? null : null,
        foto: null, conectadoEm: ok ? r?.conectadoEm?.toISOString() ?? null : null,
        ...(opts.root ? { fornecedor: "cPanel" } : {}),
      };
    }

    // Instagram também entra pelo login direto (provedor "instagram"), que vence se ficar 60 dias sem renovar.
    const direto = (r?.dados as { modo?: string } | null)?.modo === "instagram";
    const disponivel = !!c.provedor && (opts.provedorPronto(c.provedor) || (c.id === "instagram" && opts.provedorPronto("instagram")));
    const expirada = r?.status === "expirada" || (r?.status === "conectada" && !!r.expiraEm && r.expiraEm < agora && (c.provedor !== "meta" || direto));
    let conectada = r?.status === "conectada" && !expirada;
    let conta: string | null = null, foto: string | null = null, pendente = false;
    if (conectada) {
      if (c.provedor === "meta" || c.provedor === "linkedin") {
        const m = contaMeta(c.id, r!.dados);
        conta = m.conta; foto = m.foto; pendente = !!(m as { pendente?: boolean }).pendente;
        if (!m.valida) conectada = false;
      } else conta = ((r!.dados as { conta?: string } | null)?.conta) ?? null;
    }
    const estado: EstadoIntegracao = conectada ? "conectada" : expirada ? "expirada" : !disponivel ? "em_breve" : "nao_conectada";
    return {
      ...base, estado, publica: conectada && !pendente && c.publicacaoPronta,
      conta, foto, conectadoEm: conectada ? r?.conectadoEm?.toISOString() ?? null : null,
      ...(opts.root ? { fornecedor: c.provedor === "meta" ? (direto ? "Instagram (login direto)" : "Meta") : c.provedor === "google" ? "Google" : c.nome } : {}),
    };
  });
}

// O que a produção pode oferecer: publicar em cada rede e os modos de vídeo.
export function liberacoes(lista: Integracao[]) {
  const pub = Object.fromEntries(lista.filter((x) => x.categoria !== "video").map((x) => [x.id, x.publica]));
  const v = lista.find((x) => x.id === "video");
  const emCena = !!v?.publica && v.recursos.includes("Você em cena");
  return { publicar: pub as Record<string, boolean>, video: { emCena, narrado: !!v?.publica } };
}
