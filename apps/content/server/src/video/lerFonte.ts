// Lê o texto da página do fato comentado (para o Claude escrever o roteiro fiel à fonte).
export async function lerFonte(url: string) {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "user-agent": "Mozilla/5.0 (compatible; VitiCONTENT/1.0)", accept: "text/html" } });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 2_000_000);
    const meta = (n: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)`, "i"))?.[1] ?? "";
    const ent = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const corpo = (html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html)
      .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ");
    const texto = ent(corpo).replace(/\s+/g, " ").trim().slice(0, 9000);
    const h1 = ent(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, "") ?? "").trim();
    return {
      titulo: ent(meta("og:title")) || h1,
      veiculo: ent(meta("og:site_name")) || new URL(url).hostname.replace(/^www\./, ""),
      data: (meta("article:published_time") || "").slice(0, 10).split("-").reverse().join("/"),
      resumo: texto,
    };
  } catch { return null; }
}
