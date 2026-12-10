/* Monta o vídeo de opinião (clone) ou narrado a partir do plano gerado pelo Claude.
 * Entrada: window.PLANO e window.WORDS (plano.js). O render chama V.seek(t) quadro a quadro.
 * Toda peça entra na palavra falada: os trechos do plano são procurados na fala com tempo por palavra.
 */
(function () {
  const P = window.PLANO;
  const $ = (h) => { const d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstElementChild; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const destacar = (texto, destaque) => {
    const t = esc(texto);
    const d = (destaque || "").trim();
    if (!d) return t;
    const i = t.toLowerCase().indexOf(esc(d).toLowerCase());
    if (i < 0) return t;
    return `${t.slice(0, i)}<span class='red'>${t.slice(i, i + esc(d).length)}</span>${t.slice(i + esc(d).length)}`;
  };
  const avisos = (window.AVISOS = []);

  try { montar(); window.READY = true; } catch (e) { window.FAIL = String((e && e.stack) || e); }

  function montar() {
    const clone = P.modo === "clone";
    // No clone, a pessoa ocupa o canto inferior direito: peças sobem para o terço de cima e a legenda fica no meio.
    V.FORMATS.clone = { ...V.FORMATS["9x16"], lower: 0.19, cap: 0.445 };
    V.FORMATS.narrado = { ...V.FORMATS["9x16"], lower: 0.548, cap: 0.705 };
    V.setup({ words: window.WORDS, duration: P.duracao, format: clone ? "clone" : "narrado" });
    document.body.classList.add(clone ? "modo-clone" : "modo-narrado");
    // identidade do cliente: cor de destaque e fundos da paleta dele no lugar do vermelho e azul-marinho da Viti
    const cores = (P.marca && P.marca.cores) || {};
    const raiz = document.documentElement.style;
    const luz = (h) => { const n = parseInt(h.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
    if (cores.destaque) { raiz.setProperty("--red", cores.destaque); if (luz(cores.destaque) > 165) document.body.classList.add("acento-claro"); }
    if (cores.escuro) raiz.setProperty("--dark", cores.escuro);
    if (cores.claro) raiz.setProperty("--light", cores.claro);

    /* ---------- tempo: trecho da fala -> segundos ---------- */
    const N = V.words.length;
    const achar = (trecho, de = 0) => {
      if (!trecho) return -1;
      try { return V.idx(trecho, de); } catch (_) { /* tenta com menos palavras */ }
      const p = String(trecho).split(/\s+/).filter(Boolean);
      for (let n = Math.min(p.length - 1, 3); n >= 1; n--) {
        for (let k = 0; k + n <= p.length; k++) {
          try { return V.idx(p.slice(k, k + n).join(" "), de); } catch (_) { /* próxima janela */ }
        }
      }
      return -1;
    };
    const ini = (trecho, de = 0) => { const i = achar(trecho, de); return i < 0 ? null : V.w(i); };
    const fim = (trecho, de = 0) => {
      const i = achar(trecho, de);
      if (i < 0) return null;
      const n = String(trecho).split(/\s+/).filter(Boolean).length;
      return V.we(Math.min(N - 1, i + n - 1));
    };
    const fimFala = P.fimFala;

    /* ---------- fundo: o fato ---------- */
    const fundo = $(`<div class="fundo"><div class="grid"></div></div>`);
    V.stage.prepend(fundo);
    const janela = $(`<div class="janela ${clone ? "cheia" : "cartao"}"><div class="jn-kb"></div></div>`);
    fundo.appendChild(janela);
    const JW = clone ? V.W : 920, JH = clone ? V.H : 600;
    const kb = janela.querySelector(".jn-kb");
    // imagens do fato: 0 = print da matéria (ou cartão da manchete), depois as imagens enviadas
    const visoes = [];
    const novaVisao = (html) => { const v = $(`<div style="position:absolute;inset:0;opacity:0">${html}</div>`); kb.appendChild(v); visoes.push(v); return v; };

    let foco = null; // câmera do print
    if (P.print) {
      const { src, w: iw, h: ih } = P.print;
      const fit = JW / iw;
      const v = novaVisao(`<div class="jn-cam" style="width:${iw}px;height:${ih}px"><img src="${src}" style="width:${iw}px;height:${ih}px"><svg class="jn-svg" viewBox="0 0 ${iw} ${ih}" width="${iw}" height="${ih}"></svg></div>`);
      const cam = v.querySelector(".jn-cam"), svg = v.querySelector(".jn-svg");
      V.tl.set(cam, { x: 0, y: 0, scale: fit }, 0);
      let ultimo = null;
      foco = {
        em(t, [x, y, rw, rh], zoom = 1.7, d = 0.9) {
          // aproxima sem cortar o trecho marcado
          zoom = Math.max(1.06, Math.min(zoom, (JW * 0.9) / (rw * fit), (JH * 0.7) / (rh * fit)));
          const S = fit * zoom;
          let tx = JW / 2 - (x + rw / 2) * S, ty = JH * (clone ? 0.32 : 0.5) - (y + rh / 2) * S;
          tx = Math.min(0, Math.max(JW - iw * S, tx)); ty = Math.min(0, Math.max(JH - ih * S, ty));
          V.tl.to(cam, { x: tx, y: ty, scale: S, duration: d, ease: "power3.inOut" }, t);
          const p = 14 / zoom;
          const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          Object.entries({ x: x - p, y: y - p, width: rw + 2 * p, height: rh + 2 * p, rx: 10, fill: "none", stroke: getComputedStyle(document.documentElement).getPropertyValue("--red").trim() || "#E8112B", "stroke-width": 6 / S }).forEach(([k, val]) => r.setAttribute(k, val));
          svg.appendChild(r);
          const L = 2 * (rw + rh + 4 * p);
          V.tl.set(r, { opacity: 0 }, 0);
          V.tl.fromTo(r, { strokeDasharray: L, strokeDashoffset: L, opacity: 1 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, t + d * 0.6);
          if (ultimo) V.tl.to(ultimo, { opacity: 0, duration: 0.2 }, t);
          ultimo = r;
          V.sfx(t + d * 0.6, "swish");
        },
        volta(t, d = 0.8) {
          V.tl.to(cam, { x: 0, y: 0, scale: fit, duration: d, ease: "power3.inOut" }, t);
          if (ultimo) V.tl.to(ultimo, { opacity: 0, duration: 0.2 }, t);
        },
      };
    } else {
      const f = P.fonte || {};
      novaVisao(`<div class="manchete-card"><div class="mc-veic">${esc(f.veiculo || "Notícia")}</div><div class="mc-tit">${esc(f.titulo || P.titulo || "")}</div>${f.data ? `<div class="mc-data">${esc(f.data)}</div>` : ""}</div>`);
    }
    (P.imagens || []).forEach((im) => novaVisao(`<img class="jn-capa" src="${im.src}">`));
    // prova visual: print de outra fonte citada (cena prova_fonte), centrado no título da página
    const provas = {};
    (P.provas || []).forEach((pv) => {
      const y = pv.foco ? Math.max(0, Math.min(100, ((pv.foco[1] + pv.foco[3] / 2) / pv.h) * 100)) : 0;
      provas[pv.fonte] = { visao: visoes.length, credito: pv.credito };
      novaVisao(`<img class="jn-capa" src="${pv.src}" style="object-position:50% ${y.toFixed(1)}%">`);
    });
    if (clone) janela.appendChild($(`<div class="escurecer"></div>`));

    // entrada do fato
    visoes[0].style.opacity = 1;
    if (clone) {
      V.tl.fromTo(kb, { scale: 1 }, { scale: 1.07, duration: P.duracao, ease: "none" }, 0);
    } else {
      V.tl.fromTo(janela, { autoAlpha: 0, rotationX: 28, scale: 0.9, transformPerspective: 1400, transformOrigin: "50% 100%" },
        { autoAlpha: 1, rotationX: 0, scale: 1, duration: 0.9, ease: "expo.out" }, 0.15);
      V.tl.fromTo(kb, { scale: 1 }, { scale: 1.04, duration: P.duracao, ease: "none" }, 0);
      V.sfx(0.15, "whoosh");
    }
    let visaoAtual = 0;
    const mostrar = (i, t) => {
      if (i === visaoAtual || !visoes[i]) return;
      V.tl.to(visoes[visaoAtual], { opacity: 0, duration: 0.35, ease: "power2.inOut" }, t);
      V.tl.fromTo(visoes[i], { opacity: 0, scale: 1.04 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power2.out" }, t);
      V.sfx(t, "swish");
      visaoAtual = i;
    };

    // crédito da fonte (sempre que o fato aparece)
    const f = P.fonte || {};
    let cred = null;
    if (f.veiculo) {
      cred = $(`<div class="credito"><b>Fonte</b>${esc(f.veiculo)}${f.data ? ` · ${esc(f.data)}` : ""}</div>`);
      fundo.appendChild(cred);
      V.tl.fromTo(cred, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "power2.out" }, clone ? 0.4 : 0.9);
    }

    /* ---------- kicker do gancho ---------- */
    if (P.kicker) {
      const fimGancho = Math.min(5, Math.max(2.2, (V.words.find((w) => /[.!?]$/.test(w.w)) || { e: 4 }).e));
      V.kicker(esc(P.kicker), 0.05, fimGancho, { sfx: "swish" });
    }

    /* ---------- cenas: tempos ---------- */
    let cursor = 0;
    const cenas = [];
    for (const c of P.cenas || []) {
      const t0 = ini(c.inicio, Math.max(0, cursor - 0.01));
      if (t0 == null) { avisos.push(`cena ${c.tipo} sem início na fala: "${c.inicio}"`); continue; }
      let t1 = fim(c.fim, t0);
      if (t1 == null || t1 < t0 + 1.2) t1 = Math.min(fimFala, t0 + 2.6);
      t1 = Math.min(t1 + 0.25, fimFala + 0.1);
      cenas.push({ ...c, t0: Math.max(0.05, t0 - 0.05), t1 });
      cursor = t0;
    }
    // zona inferior: uma peça por vez (a anterior sai antes da próxima entrar)
    const INF = ["manchete", "lista", "numero", "comparacao", "cta"];
    const inf = cenas.filter((c) => INF.includes(c.tipo)).sort((a, b) => a.t0 - b.t0);
    for (let i = 1; i < inf.length; i++) if (inf[i - 1].t1 > inf[i].t0 - 0.05) inf[i - 1].t1 = inf[i].t0 - 0.05;
    // telas cheias: câmera não pisca (vão menor que 0,6 s ou de 2 s ou mais)
    const cheias = cenas.filter((c) => c.tipo === "tela_cheia").sort((a, b) => a.t0 - b.t0);
    for (let i = 1; i < cheias.length; i++) {
      const vao = cheias[i].t0 - cheias[i - 1].t1;
      if (vao > 0.6 && vao < 2) cheias[i - 1].t1 = cheias[i].t0;
      if (vao < 0) cheias[i - 1].t1 = cheias[i].t0;
    }
    // peça inferior escondida atrás de tela cheia não entra
    const validas = cenas.filter((c) => c.t1 - c.t0 >= 0.8 && !(INF.includes(c.tipo) && cheias.some((h) => c.t0 >= h.t0 && c.t1 <= h.t1)));

    /* ---------- cenas: peças ---------- */
    const linhasDe = (c, de) => (c.linhas || []).filter((l) => l.texto).map((l, k) => {
      const t = ini(l.entra, de);
      return { ...l, t: t == null || t < c.t0 || t > c.t1 - 0.3 ? c.t0 + k * 0.35 : t };
    });
    for (const c of validas) {
      const { t0, t1 } = c;
      if (c.tipo === "manchete") {
        const L = linhasDe(c, t0).slice(0, 3);
        if (!L.length) continue;
        V.headline(L.map((l, k) => ({ html: destacar(l.texto, c.destaque), t: l.t, cls: k > 0 || l.texto.length > 14 ? "sm" : "" })), t0, t1);
      } else if (c.tipo === "lista") {
        const L = linhasDe(c, t0).slice(0, 4);
        if (!L.length) continue;
        V.list(L.map((l) => ({ html: destacar(l.texto, c.destaque), t: l.t })), t0, t1, { numbered: L.length >= 3 });
      } else if (c.tipo === "numero") {
        const m = String(c.numero || "").match(/^(\D*?)(\d[\d.]*(?:,\d+)?)(.*)$/);
        const linhas = [{ html: `<span class='red'><span class='cnt'>${esc(c.numero)}</span></span>`, t: t0 }];
        if (c.rotulo) linhas.push({ html: esc(c.rotulo), cls: "sm", t: t0 + 0.3 });
        const box = V.headline(linhas, t0, t1);
        if (m) {
          const casas = (m[2].split(",")[1] || "").length;
          const alvo = parseFloat(m[2].replace(/\./g, "").replace(",", "."));
          const el = box.querySelector(".cnt");
          if (el && isFinite(alvo)) {
            const fmt = (v) => esc(m[1]) + v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }) + esc(m[3]);
            V.count(el, alvo, t0 + 0.1, { fmt, d: 1.0 });
            V.sfx(t0 + 0.1, "rise");
          }
        }
      } else if (c.tipo === "comparacao") {
        const B = (c.barras || []).slice(0, 3).map((b, k) => {
          const t = ini(b.entra, t0);
          return { label: esc(b.rotulo), value: Math.max(0.05, Math.min(1, (b.valor || 0) / 100)), red: !!b.vermelho, t: t == null || t < t0 || t > t1 - 0.3 ? t0 + k * 0.4 : t };
        });
        if (B.length) V.bars(B, t0, t1);
      } else if (c.tipo === "tela_cheia") {
        const L = linhasDe(c, t0).slice(0, 3);
        const tema = { claro: "light", vermelho: "red" }[c.tema] || "";
        V.full(t0, t1, (el, add) => {
          if (c.rotulo) add(`<div class="eyebrow">${esc(c.rotulo)}</div>`, t0 + 0.1, { sfx: null });
          L.forEach((l) => add(`<div class="big ${l.texto.length > 11 ? "sm" : "md"}">${destacar(l.texto, c.destaque)}</div>`, Math.max(l.t, t0 + 0.2)));
        }, { theme: tema });
      } else if (c.tipo === "destaque_fonte") {
        if (foco && P.print.foco) { foco.em(t0, P.print.foco, clone ? 1.5 : 1.8); foco.volta(Math.max(t0 + 1.4, t1 - 0.6)); }
        else { avisos.push("destaque da fonte sem print com manchete: só a moldura pisca"); V.tl.fromTo(janela, { scale: 1 }, { scale: 1.03, duration: 0.25, yoyo: true, repeat: 1 }, t0); }
      } else if (c.tipo === "prova_fonte") {
        const pv = provas[c.fonte];
        if (!pv) { avisos.push(`prova da fonte ${c.fonte} sem print: cena ignorada`); continue; }
        const antes = visaoAtual;
        mostrar(pv.visao, t0);
        mostrar(antes, t1);
        // crédito da fonte citada enquanto o print aparece
        const cp = $(`<div class="credito"><b>Fonte</b>${esc(String(pv.credito || "").slice(0, 48))}</div>`);
        fundo.appendChild(cp);
        V.tl.set(cp, { autoAlpha: 0 }, 0);
        V.tl.fromTo(cp, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.35, ease: "power2.out" }, t0 + 0.1);
        V.tl.to(cp, { autoAlpha: 0, duration: 0.3 }, t1);
        if (cred) { V.tl.to(cred, { autoAlpha: 0, duration: 0.2 }, t0); V.tl.to(cred, { autoAlpha: 1, duration: 0.3 }, t1 + 0.1); }
      } else if (c.tipo === "mostrar_imagem") {
        mostrar(Math.max(0, Math.min((P.imagens || []).length, (c.imagem ?? -1) + 1)), t0);
      } else if (c.tipo === "cta") {
        const L = linhasDe(c, t0).slice(0, 2);
        if (L.length) V.cta(L.map((l) => ({ html: destacar(l.texto, c.destaque), t: l.t })), t0, t1);
      }
    }
    // escurecer some quando o print está em destaque (clone)
    if (clone) validas.filter((c) => c.tipo === "destaque_fonte").forEach((c) => {
      const esc_ = janela.querySelector(".escurecer");
      V.tl.to(esc_, { opacity: 0.12, duration: 0.5 }, c.t0);
      V.tl.to(esc_, { opacity: 0.42, duration: 0.5 }, Math.max(c.t0 + 1.4, c.t1 - 0.6));
    });

    /* ---------- tela final: só depois da última palavra ---------- */
    const m = P.marca || {};
    V.full(fimFala + 0.15, P.duracao + 0.5, (el, add) => {
      if (m.logo) add(`<div style="margin-bottom:26px"><img class="fim-logo" src="${m.logo}"></div>`, fimFala + 0.35, { sfx: "rise" });
      else if (m.viti) add(`<div style="margin-bottom:26px">${V.logoHTML(60, "escuro")}</div>`, fimFala + 0.35, { sfx: "rise" });
      else add(`<div class="big md">${esc(m.nome || "")}</div>`, fimFala + 0.35, { sfx: "rise" });
      if (m.fraseFinal) add(`<div class="big sm">${destacar(m.fraseFinal, m.destaqueFinal)}</div>`, fimFala + 0.6, { sfx: null });
      if (m.handle) { add(`<div class="rule"></div>`, fimFala + 0.75, { sfx: null }); add(`<div class="handle">${esc(m.handle)}</div>`, fimFala + 0.85, { sfx: null }); }
    }, { sfx: "whoosh" });

    V.captions({ keywords: P.palavrasChave || [] });

    /* ---------- texto que não cabe na largura encolhe ---------- */
    const maxW = V.W - V.F.safe[2] - V.F.safe[3];
    document.querySelectorAll(".hl, .li .txt, .big, .cap, .kicker, .bar-row .lab").forEach((el) => {
      const lim = el.classList.contains("li") || el.closest(".li") ? maxW - 120 : maxW;
      const w = el.scrollWidth;
      if (w > lim) { const fs = parseFloat(getComputedStyle(el).fontSize); el.style.fontSize = (fs * lim / w).toFixed(1) + "px"; }
    });
  }
})();
