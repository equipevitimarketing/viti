export class ErroApi extends Error {
  status: number
  constructor(status: number, msg: string) { super(msg); this.status = status }
}

export async function api<T = any>(url: string, opcoes: { metodo?: string; corpo?: unknown } = {}): Promise<T> {
  const r = await fetch(url, {
    method: opcoes.metodo ?? (opcoes.corpo ? 'POST' : 'GET'),
    headers: opcoes.corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
    credentials: 'same-origin',
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, dados.erro ?? dados.message ?? 'Algo deu errado');
  return dados as T;
}

export type Peca = {
  id: string; tipo: 'artigo' | 'carrossel' | 'legenda' | 'video'; rede: string | null;
  versao: number; status: string; conteudo: any; pedidoAjuste: string | null; erro: string | null; refazer?: boolean;
  // versão guardada enquanto a nova é feita (dá para interromper e voltar a ela)
  anterior?: { versao: number } | null;
};
export type Producao = {
  id: string; titulo: string; tema: string; publico: string; cta: string; material: string;
  formatos: Record<string, string[]>; estrategia: any; status: string; criadoEm: string; pecas: Peca[];
  agendadaPara: string | null; empresa?: { id: string; nome: string; aprovacao: string }; podeAprovar?: boolean;
  marca?: { cor: string | null; logo: string | null; claro?: string | null; escuro?: string | null; fotos?: string[]; perfil?: { modelo?: string; nome: string; arroba: string; verificado: boolean; foto: string | null } };
};

export const NOME_REDE: Record<string, string> = {
  blog: 'Blog', instagram: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube Shorts', tiktok: 'TikTok',
};
export const NOME_STATUS: Record<string, string> = {
  na_fila: 'Na fila', gerando: 'Gerando', pronta: 'Pronta para revisar', aprovada: 'Aprovada',
  erro: 'Erro', publicada: 'Publicada', aguardando_video: 'Aguardando vídeo', revisao: 'Em revisão', agendada: 'Agendada',
};

export type Eu = {
  id: string; nome: string; papel: 'root' | 'admin' | 'editor' | 'cliente'; empresaId: string | null
  papelEmpresa: 'dono' | 'membro' | null; empresa: { id: string; nome: string; logo?: string | null } | null; demo: boolean
  email: string; tema: 'escuro' | 'claro' | 'sistema'
}
