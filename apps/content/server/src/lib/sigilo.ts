// Sigilo da operação: o cliente vê só os resultados, nunca a tecnologia por trás (fornecedores, modelos, ferramentas).
// A equipe Viti continua vendo as mensagens completas para operar.

// Termos que não podem chegar ao cliente em mensagens de erro, andamento e avisos.
export const TERMOS_TECNICOS = /claude|anthropic|heygen|\bIA\b|\bA\.?I\.?\b|intelig[eê]ncia artificial|\bclone|avatar|opus|sonnet|fable|haiku|whisper|\bLLM|prompt|\bGPT|openai|\bmodelo d[ao] (?:ia|claude)/i;

export const ERRO_CLIENTE = "Não foi possível concluir esta etapa. Tente refazer em alguns minutos; se continuar, fale com a equipe Viti.";
const ETAPA_CLIENTE = "Em produção";

// Campos que levam texto de operação (não conteúdo da peça) e o que o cliente vê no lugar.
const TEXTO_OPERACAO: Record<string, string> = { erro: ERRO_CLIENTE, etapa: ETAPA_CLIENTE, aviso: "", mensagem: ERRO_CLIENTE };
// Campos que só a equipe vê.
const SO_EQUIPE = new Set(["avisos", "heygenId", "modeloTexto", "modeloMarca", "modeloVideo", "heygenAvatarId", "heygenAvatarNome", "heygenVozId", "heygenVozNome", "heygenChave", "heygenConta"]);

const ehObjetoSimples = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

// Percorre a resposta e limpa só os campos de operação. O conteúdo das peças (que pode falar de IA quando é o assunto do cliente) não é tocado.
export function limparParaCliente<T>(dado: T, profundidade = 0): T {
  if (profundidade > 12) return dado;
  if (Array.isArray(dado)) return dado.map((x) => limparParaCliente(x, profundidade + 1)) as T;
  if (!ehObjetoSimples(dado)) return dado;
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(dado)) {
    if (SO_EQUIPE.has(k)) continue;
    if (k in TEXTO_OPERACAO && typeof v === "string") { saida[k] = TERMOS_TECNICOS.test(v) ? TEXTO_OPERACAO[k] : v; continue; }
    saida[k] = limparParaCliente(v, profundidade + 1);
  }
  return saida as T;
}

// Equipe Viti = root, admin ou editor com sessão válida. Sem sessão conta como cliente.
export const sessaoDaEquipe = (u: { papel?: string } | undefined | null) => !!u && ["root", "admin", "editor"].includes(u.papel ?? "");
// Configuração de IA e de vídeo (modelos, clone, voz): só o root da Viti.
export const ehRoot = (u: { papel?: string } | undefined | null) => u?.papel === "root";
