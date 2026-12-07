// Cliente da API do cPanel (UAPI) com token de API. O token é criado pelo cliente no próprio cPanel
// (Segurança > Gerenciar tokens de API) e fica guardado cifrado; a senha do cPanel nunca passa pela plataforma.

export type CredCpanel = { host: string; porta: number; usuario: string; token: string };

const TEMPO = 30_000;

export class ErroCpanel extends Error {}

// Traduz as falhas mais comuns para uma frase que o cliente entende.
function erroDeRede(e: unknown, host: string): ErroCpanel {
  const causa = (e as { cause?: { code?: string } })?.cause?.code ?? (e as Error)?.name;
  if (causa === "ENOTFOUND") return new ErroCpanel(`Servidor do cPanel não encontrado (${host}). Confira o endereço.`);
  if (causa === "ECONNREFUSED" || causa === "ECONNRESET") return new ErroCpanel(`O servidor ${host} recusou a conexão na porta do cPanel.`);
  if (causa === "TimeoutError" || causa === "AbortError" || causa === "UND_ERR_CONNECT_TIMEOUT") return new ErroCpanel(`O cPanel em ${host} não respondeu a tempo.`);
  if (String(causa).includes("CERT") || causa === "DEPTH_ZERO_SELF_SIGNED_CERT") return new ErroCpanel(`O certificado do cPanel em ${host} não é válido para este endereço. Use o nome do servidor (ex. srv123.prodns.com.br) em vez do domínio do site.`);
  return new ErroCpanel(`Falha ao falar com o cPanel: ${(e as Error)?.message ?? e}`);
}

export class Cpanel {
  constructor(private c: CredCpanel) {
    if (!/^[a-z0-9.-]+$/i.test(c.host)) throw new ErroCpanel("Endereço do servidor do cPanel inválido.");
  }
  private get base() { return `https://${this.c.host}:${this.c.porta}`; }
  private get auth() { return { Authorization: `cpanel ${this.c.usuario}:${this.c.token}` }; }

  // Chamada UAPI. GET para leitura; POST (form) para gravação.
  async uapi<T = any>(modulo: string, funcao: string, params: Record<string, string> = {}, corpo?: URLSearchParams | FormData): Promise<T> {
    const url = `${this.base}/execute/${modulo}/${funcao}${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ""}`;
    let r: Response;
    try {
      r = await fetch(url, { method: corpo ? "POST" : "GET", headers: this.auth, body: corpo, signal: AbortSignal.timeout(TEMPO), redirect: "manual" });
    } catch (e) { throw erroDeRede(e, this.c.host); }
    if (r.status === 401 || r.status === 403) throw new ErroCpanel("O cPanel recusou o usuário ou a chave de API. Confira o usuário e gere uma chave nova se preciso.");
    if (r.status >= 300 && r.status < 400) throw new ErroCpanel("O cPanel pediu login de novo (redirecionou). Confira o usuário e a chave de API.");
    const texto = await r.text();
    let d: { status?: number; errors?: string[] | null; data?: T };
    try { d = JSON.parse(texto); } catch { throw new ErroCpanel(`Resposta inesperada do cPanel (${r.status}). Confira o servidor e a porta.`); }
    if (d.status !== 1) throw new ErroCpanel((d.errors ?? []).join(" ") || `O cPanel recusou ${modulo}/${funcao}`);
    return d.data as T;
  }

  // API 2: lixeira e criação de pasta, que a UAPI não tem.
  private async api2(funcao: string, params: Record<string, string>) {
    const q = new URLSearchParams({ cpanel_jsonapi_user: this.c.usuario, cpanel_jsonapi_apiversion: "2", cpanel_jsonapi_module: "Fileman", cpanel_jsonapi_func: funcao, ...params });
    let r: Response;
    try { r = await fetch(`${this.base}/json-api/cpanel?${q}`, { headers: this.auth, signal: AbortSignal.timeout(TEMPO) }); } catch (e) { throw erroDeRede(e, this.c.host); }
    const d = (await r.json().catch(() => ({}))) as { cpanelresult?: { error?: string; event?: { result?: number }; data?: { result?: number; reason?: string }[] } };
    const ok = d.cpanelresult?.event?.result === 1 && !d.cpanelresult?.error && d.cpanelresult?.data?.[0]?.result !== 0;
    return { ok, erro: d.cpanelresult?.error ?? d.cpanelresult?.data?.[0]?.reason ?? "" };
  }

  // Manda para a Lixeira do cPanel (reversível pelo Gerenciador de Arquivos). Nunca apaga de vez.
  async paraLixeira(caminho: string) {
    try { return (await this.api2("fileop", { op: "trash", sourcefiles: caminho })).ok; } catch { return false; }
  }

  // Pasta raiz de cada domínio da conta (principal, addon, subdomínio).
  async dominios(): Promise<{ dominio: string; raiz: string }[]> {
    const d = await this.uapi<any>("DomainInfo", "domains_data", { format: "list" });
    const lista: any[] = Array.isArray(d) ? d : [d.main_domain, ...(d.addon_domains ?? []), ...(d.sub_domains ?? [])];
    return lista.filter(Boolean).map((x) => ({ dominio: String(x.domain), raiz: String(x.documentroot) }));
  }

  async ler(dir: string, arquivo: string): Promise<string | null> {
    try {
      const d = await this.uapi<{ content: string }>("Fileman", "get_file_content", { dir, file: arquivo, from_charset: "UTF-8", to_charset: "UTF-8" });
      return d.content ?? "";
    } catch (e) {
      if (/(no such file|não existe|does not exist|not exist|ENOENT|was not found|não foi encontrad)/i.test((e as Error).message)) return null;
      throw e;
    }
  }

  async salvar(dir: string, arquivo: string, conteudo: string) {
    const f = new URLSearchParams({ dir, file: arquivo, content: conteudo, from_charset: "UTF-8", to_charset: "UTF-8", fallback: "0" });
    await this.uapi("Fileman", "save_file_content", {}, f);
    // Lê de volta: o que está no servidor tem que ser exatamente o que mandamos.
    const volta = await this.ler(dir, arquivo);
    if (volta === null || volta.replace(/\r\n/g, "\n").trimEnd() !== conteudo.replace(/\r\n/g, "\n").trimEnd())
      throw new ErroCpanel(`O arquivo ${dir}/${arquivo} não ficou igual ao enviado.`);
  }

  async enviar(dir: string, arquivo: string, dados: Buffer, mime: string) {
    const f = new FormData();
    f.append("dir", dir);
    f.append("overwrite", "1");
    f.append("file-1", new Blob([new Uint8Array(dados)], { type: mime }), arquivo);
    const d = await this.uapi<{ succeeded?: number; failed?: number; uploads?: { reason?: string }[] }>("Fileman", "upload_files", {}, f);
    if (d?.failed) throw new ErroCpanel(`O envio de ${arquivo} falhou: ${d.uploads?.map((u) => u.reason).join(" ") ?? ""}`);
  }

  async listar(dir: string): Promise<{ nome: string; tipo: string }[]> {
    const d = await this.uapi<{ file: string; type: string }[]>("Fileman", "list_files", { dir, include_mime: "0", show_hidden: "1" });
    return (d ?? []).map((x) => ({ nome: x.file, tipo: x.type }));
  }

  async existe(dir: string, nome: string) {
    try { return (await this.listar(dir)).some((x) => x.nome === nome); } catch { return false; }
  }

  // Cria a pasta (e as do caminho) se não existir. `relativa` é relativa a `base`.
  async garantirPasta(base: string, relativa: string) {
    let atual = base;
    for (const parte of relativa.split("/").filter(Boolean)) {
      if (!(await this.existe(atual, parte))) {
        const r = await this.api2("mkdir", { path: atual, name: parte });
        if (!r.ok && !(await this.existe(atual, parte))) throw new ErroCpanel(`Não deu para criar a pasta ${atual}/${parte}: ${r.erro}`);
      }
      atual = `${atual}/${parte}`;
    }
    return atual;
  }
}

// Consulta pública (como um visitante) para conferir o site no ar. Sem cache, segue redirecionamentos.
export async function consultar(url: string): Promise<{ status: number; texto: string; final: string }> {
  const u = new URL(url);
  u.searchParams.set("viticontent", String(Date.now()));
  try {
    const r = await fetch(u, { headers: { "Cache-Control": "no-cache", "User-Agent": "VitiCONTENT-conferencia/1.0" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
    const texto = (r.headers.get("content-type") ?? "").includes("html") ? await r.text() : "";
    return { status: r.status, texto, final: r.url || u.href };
  } catch (e) {
    return { status: 0, texto: String((e as Error).message ?? e), final: url };
  }
}
