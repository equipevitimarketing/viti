// Gera o retrato do site: lê o sitemap, visita cada página como um visitante e (com o cPanel) lê o .htaccess
// para saber qual arquivo serve cada endereço. Só leitura: nada no site do cliente é alterado.
import { consultar } from "./cpanel.js";
import { analisarPagina, caminhoDe, montarRetrato, type PaginaRetrato, type Retrato } from "./retrato.js";
import { urlsDoSitemap } from "./site.js";

export type Buscar = (url: string) => Promise<{ status: number; texto: string; final: string }>;

export async function gerarRetrato(opcoes: {
  dominio: string;
  sitemapXml?: string | null;   // já lido pelo cPanel; sem ele, busca <dominio>/sitemap.xml
  htaccess?: string | null;     // já lido pelo cPanel; sem ele, os arquivos ficam "?"
  buscar?: Buscar;
  limite?: number;
  paralelo?: number;
  extras?: string[];            // endereços que não estão no sitemap mas devem entrar (ex. o blog)
}): Promise<Retrato> {
  const dominio = opcoes.dominio.replace(/\/+$/, "");
  const buscar: Buscar = opcoes.buscar ?? (async (u) => {
    const r = await consultar(u);
    return r;
  });
  const avisos: string[] = [];
  let xml = opcoes.sitemapXml ?? null;
  if (xml === null) {
    const r = await buscar(`${dominio}/sitemap.xml`).catch(() => null);
    xml = r && r.status === 200 && r.texto.includes("<urlset") ? r.texto : null;
    if (!xml) avisos.push("Não consegui ler o sitemap.xml: o retrato tem só as páginas linkadas pela home.");
  }
  let urls = xml ? urlsDoSitemap(xml) : [];
  if (!urls.length) {
    const home = await buscar(`${dominio}/`).catch(() => null);
    if (home?.status === 200) urls = [`${dominio}/`, ...analisarPagina(`${dominio}/`, home.texto, 200, dominio).linksInternos.map((c) => dominio + c)];
  }
  urls = [...new Set([...urls, ...(opcoes.extras ?? [])].map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u)))];
  const limite = opcoes.limite ?? 300;
  if (urls.length > limite) { avisos.push(`O sitemap tem ${urls.length} endereços; o retrato leu os ${limite} primeiros.`); urls = urls.slice(0, limite); }

  const paginas: PaginaRetrato[] = [];
  let i = 0;
  const trabalhador = async () => {
    while (i < urls.length) {
      const url = urls[i++];
      const r = await buscar(url).catch((e) => ({ status: 0, texto: String(e), final: url }));
      if (r.status === 200 && r.texto) {
        const p = analisarPagina(url, r.texto, 200, dominio);
        if (caminhoDe(r.final) !== p.caminho) avisos.push(`${p.caminho} redireciona para ${caminhoDe(r.final)}.`);
        paginas.push(p);
      } else {
        avisos.push(`${caminhoDe(url)} respondeu ${r.status || "sem resposta"}.`);
        paginas.push({ ...analisarPagina(url, "", r.status, dominio), status: r.status });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(opcoes.paralelo ?? 4, urls.length || 1) }, trabalhador));
  paginas.sort((a, b) => urls.indexOf(a.url) - urls.indexOf(b.url));
  return montarRetrato({ dominio, paginas, htaccess: opcoes.htaccess ?? null, sitemapXml: xml, avisos });
}
