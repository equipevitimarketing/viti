// Print da matéria/decisão que o vídeo comenta: a página original, em tela de celular, com crédito no vídeo.
// Não baixa a foto da matéria separada: o fato aparece como print da fonte original (com o nome do veículo).
import { chromium } from "playwright";

export type Print = { arquivo: string; w: number; h: number; foco: [number, number, number, number] | null; titulo: string; veiculo: string };

const BOTOES_ACEITE = /^(aceitar|aceito|aceitar todos|aceitar e fechar|concordo|entendi|ok|fechar|continuar|accept|accept all|i agree|got it)$/i;

export async function printDaFonte(url: string, arquivo: string): Promise<Print | null> {
  if (!/^https?:\/\//i.test(url)) return null;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({
      viewport: { width: 432, height: 960 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true, locale: "pt-BR",
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
    });
    const page = await ctx.newPage();
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => null);
    if (!resp || resp.status() >= 400) return null;
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    // aviso de cookies e janelas por cima: tenta aceitar, depois remove o que cobre a tela
    for (const b of await page.locator("button, a[role=button], [role=button]").all().catch(() => [])) {
      const t = ((await b.innerText().catch(() => "")) || "").trim();
      if (BOTOES_ACEITE.test(t) && (await b.isVisible().catch(() => false))) { await b.click({ timeout: 1500 }).catch(() => {}); break; }
    }
    await page.waitForTimeout(600);
    // código da página em texto: o tsx renomeia funções e quebra o evaluate com funções internas
    const dados = (await page.evaluate(`(() => {
      const vw = innerWidth, vh = innerHeight;
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const st = getComputedStyle(el);
        if (st.position !== "fixed" && st.position !== "sticky") continue;
        const r = el.getBoundingClientRect();
        const area = (Math.min(r.right, vw) - Math.max(r.left, 0)) * (Math.min(r.bottom, vh) - Math.max(r.top, 0));
        if (area > vw * vh * 0.12 || (st.position === "fixed" && r.bottom > vh - 5 && r.height > 50)) el.remove();
      }
      document.documentElement.style.overflow = "auto"; document.body.style.overflow = "auto";
      const h1 = Array.from(document.querySelectorAll("h1")).find((h) => h.offsetHeight > 0 && h.innerText.trim().length > 15);
      if (h1) { h1.scrollIntoView({ block: "start" }); scrollBy(0, -Math.min(140, h1.getBoundingClientRect().top + scrollY)); }
      const meta = (n) => (document.querySelector('meta[property="' + n + '"],meta[name="' + n + '"]') || {}).content || "";
      return { titulo: ((h1 && h1.innerText) || meta("og:title") || document.title).trim().slice(0, 240), veiculo: meta("og:site_name") || location.hostname.replace(/^www\\./, ""), texto: document.body.innerText.slice(0, 400) };
    })()`)) as { titulo: string; veiculo: string; texto: string };
    if (/just a moment|verify you are human|access denied|captcha/i.test(dados.texto)) return null;
    await page.waitForTimeout(400);
    // foco medido depois da rolagem
    const foco = (await page.evaluate(`(() => {
      const h1 = Array.from(document.querySelectorAll("h1")).find((h) => h.offsetHeight > 0 && h.innerText.trim().length > 15);
      if (!h1) return null; const r = h1.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight ? [r.left, r.top, r.width, r.height] : null;
    })()`)) as number[] | null;
    await page.screenshot({ path: arquivo, type: "jpeg", quality: 88 });
    const k = 2.5;
    return {
      arquivo, w: Math.round(432 * k), h: Math.round(960 * k),
      foco: foco ? (foco.map((v) => Math.round(v * k)) as [number, number, number, number]) : null,
      titulo: dados.titulo, veiculo: dados.veiculo,
    };
  } finally { await browser.close(); }
}
