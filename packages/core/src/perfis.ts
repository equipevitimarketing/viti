export type Papel = "root" | "admin" | "editor" | "cliente";
export type PapelEmpresa = "dono" | "membro";

export type Sessao = {
  id: string;
  nome: string;
  papel: Papel;
  empresaId: string | null;
  papelEmpresa: PapelEmpresa | null;
};

const NIVEL: Record<Papel, number> = { cliente: 0, editor: 1, admin: 2, root: 3 };

export const ehEquipe = (s: Sessao) => s.papel !== "cliente";
export const temNivel = (s: Sessao, minimo: Papel) => NIVEL[s.papel] >= NIVEL[minimo];

// Filtro de empresa para qualquer consulta de dado de cliente.
// Equipe Viti vê todas (ou a pedida); cliente só a própria, sempre.
export function escopoEmpresa(s: Sessao, pedida?: string | null): { empresaId?: string } {
  if (ehEquipe(s)) return pedida ? { empresaId: pedida } : {};
  return { empresaId: s.empresaId ?? "__nenhuma__" };
}

export function podeAcessarEmpresa(s: Sessao, empresaId: string) {
  return ehEquipe(s) || s.empresaId === empresaId;
}

// Quem aprova peças: equipe admin+ ou o dono do cliente.
export const podeAprovar = (s: Sessao, empresaId: string) =>
  temNivel(s, "admin") || (s.papel === "cliente" && s.empresaId === empresaId && s.papelEmpresa === "dono");
