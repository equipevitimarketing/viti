/* Motor Reels Vitimarketing
 * Página transparente no tamanho do formato (9:16, 4:5, 1:1, 16:9). Tudo entra numa timeline GSAP pausada,
 * em tempo absoluto (segundos do vídeo), amarrado às palavras faladas.
 * O render chama V.seek(t) quadro a quadro e captura a tela.
 */
(function () {
  const V = (window.V = {});
  const $ = (h) => { const d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstElementChild; };
  const strip = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%]/g, "");

  /* formatos: tamanho, zonas seguras [topo, base, esquerda, direita] e alturas (fração da altura) */
  V.FORMATS = {
    "9x16": { W: 1080, H: 1920, safe: [250, 450, 80, 140], lower: 0.52, cap: 0.693 },  // Reels e Stories
    // Feed vertical: zona morta pesquisada (perfil e topo do app, ícones de som/marcação embaixo,
    // botões laterais quando o 4:5 entra na aba Reels, recorte 3:4 da grade do perfil)
    "4x5":  { W: 1080, H: 1350, safe: [120, 200, 80, 110], lower: 0.67, cap: 0.755 },
    "1x1":  { W: 1080, H: 1080, safe: [60, 60, 60, 60],    lower: 0.64, cap: 0.84 },   // Feed quadrado
    "16x9": { W: 1920, H: 1080, safe: [60, 70, 100, 100],  lower: 0.55, cap: 0.80 },   // YouTube, horizontal
  };

  V.setup = function ({ words, duration, debug, format = "9x16", anchor, layout, videoX0 }) {
    let F = V.FORMATS[format];
    if (!F) throw new Error("Formato desconhecido: " + format);
    // vídeo vertical num quadro horizontal: vídeo à direita, peças e legenda no lado esquerdo
    V.lateral = layout === "lateral" && videoX0 > 0;
    V.videoX0 = videoX0;
    if (V.lateral) F = { ...F, safe: [F.safe[0], F.safe[1], F.safe[2], F.W - videoX0 + 60], lower: 0.34, cap: 0.80, fullSafe: F.safe };
    V.F = F;
    V.format = format; V.W = F.W; V.H = F.H;
    V.k = V.lateral ? 0.92 : Math.min(1, Math.max(0.7, (F.H / 1920) * 1.3));
    V.landscape = F.W > F.H;
    V.anchor = anchor || [F.W / 2, F.H * 0.35];
    const r = document.documentElement.style;
    r.setProperty("--W", F.W + "px"); r.setProperty("--H", F.H + "px"); r.setProperty("--k", V.k);
    ["top", "bottom", "left", "right"].forEach((n, i) => r.setProperty("--safe-" + n, F.safe[i] + "px"));
    r.setProperty("--cap-top", Math.round(F.H * F.cap) + "px");
    const fs = F.fullSafe || F.safe;  // telas cheias centralizam no quadro inteiro
    r.setProperty("--full-l", fs[2] + "px"); r.setProperty("--full-r", fs[3] + "px");
    V.words = words;
    V.duration = duration;
    V.tl = gsap.timeline({ paused: true });
    V.tl.set({}, {}, duration); // garante a duração total
    V.sfxList = [];
    V.hidden = [];   // trechos sem legenda
    V.capTimes = []; // entrada de cada bloco de legenda
    V.cover = [];    // [início, fim, zona] de cada peça
    V.stage = document.getElementById("stage");
    V.layers = {};
    V.camKeys = { s: [], ty: [], tx: [] };   // câmera virtual (aplicada no vídeo pelo compose.py)
    V.splits = [];
    ["split", "lower", "top", "caps", "full"].forEach((n) => {
      const l = $(`<div class="layer" id="L-${n}"></div>`);
      V.stage.appendChild(l); V.layers[n] = l;
    });
    if (debug) V.stage.appendChild($('<div class="debug-safe"></div>'));
  };

  /* ---------- tempo ---------- */
  V.w = (i) => V.words[i].s;
  V.we = (i) => V.words[i].e;
  /* índice da primeira palavra da frase, procurando a partir de "from" (segundos) */
  V.idx = function (phrase, from = 0) {
    const p = phrase.split(/\s+/).map(strip);
    const W = V.words;
    for (let i = 0; i <= W.length - p.length; i++) {
      if (W[i].s < from - 0.01) continue;
      if (p.every((x, k) => strip(W[i + k].w) === x)) return i;
    }
    throw new Error("Frase não encontrada na fala: '" + phrase + "' a partir de " + from);
  };
  V.at = (phrase, from = 0) => V.w(V.idx(phrase, from));
  V.end = (phrase, from = 0) => { const i = V.idx(phrase, from); return V.we(i + phrase.split(/\s+/).length - 1); };

  V.sfx = (t, type, gain = 0) => V.sfxList.push({ t: +t.toFixed(3), type, gain });
  V.seek = (t) => { V.tl.seek(t, false); };
  V.hideCaptions = (a, b) => V.hidden.push([a, b]);

  /* ---------- helpers de entrada ---------- */
  /* revelação por máscara: a linha sobe de dentro de uma janela invisível */
  const reveal = (el, t, d = 0.55) => {
    if (!el.classList.contains("mk")) { el.innerHTML = `<span class="mk-in">${el.innerHTML}</span>`; el.classList.add("mk"); }
    const inner = el.querySelector(".mk-in");
    V.tl.set(el, { autoAlpha: 1 }, t);
    V.tl.fromTo(inner, { yPercent: 115 }, { yPercent: 0, duration: d, ease: "expo.out" }, t);
  };
  V.reveal = reveal;
  const popIn = (el, t) => reveal(el, t);
  const out = (el, t, d = 0.25) => V.tl.to(el, { autoAlpha: 0, y: -20, duration: d, ease: "power2.in" }, t);

  /* ---------- kicker: faixa vermelha no topo ---------- */
  V.kicker = function (text, t0, t1, { center = false, sfx = "tick" } = {}) {
    const el = $(`<div class="kicker${center ? " center" : ""}">${text}</div>`);
    V.layers.top.appendChild(el);
    V.tl.fromTo(el, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.35, ease: "power3.out" }, t0);
    V.tl.to(el, { clipPath: "inset(0 0 0 100%)", duration: 0.28, ease: "power2.in" }, t1 - 0.28);
    if (sfx) V.sfx(t0, sfx);
    V.cover.push([t0, t1, "top"]);
    return el;
  };

  /* ---------- headline inferior: linhas que entram cada uma na sua palavra ---------- */
  const Y = (top, d = 0) => (top == null ? Math.round(V.H * (V.F.lower + d)) : top <= 1 ? Math.round(V.H * top) : top);
  V.Y = Y;
  V.headline = function (lines, t0, t1, { top = null, sfx = "pop", hideCaps = true } = {}) {
    top = Y(top);
    if (hideCaps) V.hideCaptions(t0, t1);
    const box = $(`<div class="lower" style="top:${top}px"></div>`);
    V.layers.lower.appendChild(box);
    lines.forEach((ln) => {
      const el = $(`<div class="hl ${ln.cls || ""}">${ln.html}</div>`);
      box.appendChild(el);
      popIn(el, ln.t ?? t0);
      if (ln.strikeAt) { el.classList.add("strike"); V.tl.fromTo(el, { "--s": 0 }, { "--s": 1, duration: 0.3, ease: "power2.out" }, ln.strikeAt); V.sfx(ln.strikeAt, "swish"); }
      if (sfx) V.sfx(ln.t ?? t0, sfx);
    });
    out(box, t1 - 0.25);
    V.cover.push([t0, t1, "lower"]);
    return box;
  };

  /* ---------- lista numerada ou com régua ---------- */
  V.list = function (items, t0, t1, { numbered = true, top = null, sfx = "pop" } = {}) {
    top = Y(top, 0.006);
    const box = $(`<div class="list" style="top:${top}px"></div>`);
    V.layers.lower.appendChild(box);
    items.forEach((it, k) => {
      const lead = numbered ? `<div class="num">${String(k + 1).padStart(2, "0")}</div>` : `<div class="bar"></div>`;
      const el = $(`<div class="li">${lead}<div class="txt">${it.html}</div></div>`);
      box.appendChild(el);
      V.tl.fromTo(el, { autoAlpha: 0, x: -50 }, { autoAlpha: 1, x: 0, duration: 0.32, ease: "power3.out" }, it.t);
      if (sfx) V.sfx(it.t, sfx);
    });
    out(box, t1 - 0.25);
    V.cover.push([t0, t1, "lower"]);
    return box;
  };

  /* ---------- barras comparativas ---------- */
  V.bars = function (rows, t0, t1, { top = null } = {}) {
    top = Y(top, 0.006);
    const box = $(`<div class="bars" style="top:${top}px"></div>`);
    V.layers.lower.appendChild(box);
    rows.forEach((r) => {
      const el = $(`<div class="bar-row ${r.red ? "red" : ""}"><div class="lab"><span>${r.label}</span><span>${r.tag || ""}</span></div><div class="track"><div class="fill"></div></div></div>`);
      box.appendChild(el);
      V.tl.fromTo(el, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: "power3.out" }, r.t);
      V.tl.fromTo(el.querySelector(".fill"), { scaleX: 0 }, { scaleX: r.value, duration: r.grow || 0.8, ease: "power2.out" }, r.t + 0.1);
      V.sfx(r.t, "rise");
    });
    out(box, t1 - 0.25);
    V.cover.push([t0, t1, "lower"]);
    return box;
  };

  /* ---------- tela cheia: build(el, add) monta o conteúdo ---------- */
  V.full = function (t0, t1, build, { theme = "", dots = true, sfx = "whoosh" } = {}) {
    const el = $(`<div class="full ${theme}">${dots ? '<div class="grid"></div>' : ""}<div class="inner"></div></div>`);
    V.layers.full.appendChild(el);
    V.tl.fromTo(el, { clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0% 0 0 0)", duration: 0.32, ease: "power3.inOut" }, t0);
    V.tl.to(el, { clipPath: "inset(0 0 100% 0)", duration: 0.3, ease: "power3.inOut" }, t1 - 0.3);
    V.hideCaptions(t0 + 0.15, t1 - 0.1);
    V.cover.push([t0, t1, "full"]);
    if (sfx) V.sfx(t0, sfx);
    const inner = el.querySelector(".inner");
    const add = (html, t, { y = 50, sfx = "pop" } = {}) => {
      const c = $(html); inner.appendChild(c);
      if (c.classList.contains("rule")) V.tl.fromTo(c, { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: "power3.out" }, t);
      else if (c.classList.contains("big") || c.classList.contains("eyebrow")) reveal(c, t);
      else V.tl.fromTo(c, { autoAlpha: 0, y, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.34, ease: "back.out(1.6)" }, t);
      if (sfx) V.sfx(t, sfx);
      return c;
    };
    build(el, add, inner);
    return el;
  };

  /* troca de palavra (ex.: CONTATOS -> CONTRATOS) dentro de uma tela cheia */
  V.swapWord = function (add, fromHtml, toHtml, tIn, tSwap, cls = "big md") {
    const wrap = add(`<div style="position:relative;display:grid"><div class="${cls} sw-a" style="grid-area:1/1;opacity:1">${fromHtml}</div><div class="${cls} sw-b" style="grid-area:1/1;opacity:1">${toHtml}</div></div>`, tIn);
    const a = wrap.querySelector(".sw-a"), b = wrap.querySelector(".sw-b");
    V.tl.set(b, { scaleY: 0 }, 0);
    V.tl.to(a, { scaleY: 0, duration: 0.14, ease: "power2.in" }, tSwap);
    V.tl.fromTo(b, { scaleY: 0 }, { scaleY: 1, duration: 0.22, ease: "back.out(2)" }, tSwap + 0.14);
    V.sfx(tSwap, "swish");
    return wrap;
  };

  /* gráfico de linha subindo */
  V.chartSVG = (cls = "") => `<svg class="chart ${cls}" viewBox="0 0 760 360"><path class="base" d="M0 350 H760"/><path class="ln" d="M10 320 L170 270 L300 290 L440 190 L570 150 L740 30"/></svg>`;
  V.drawChart = function (svg, t, d = 1.0) {
    const p = svg.querySelector(".ln"); const L = p.getTotalLength();
    V.tl.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: d, ease: "power2.inOut" }, t);
    V.sfx(t, "rise");
  };

  /* ---------- logo ---------- */
  /* logo oficial. Variante pelo fundo: escuro (padrão), claro, vermelho.
     Nunca direto sobre o vídeo: só em tela cheia ou no painel do modo dividido. */
  V.logoHTML = (h = 64, bg = "escuro") => {
    const f = { escuro: "logo-fundo-escuro", "": "logo-fundo-escuro", dark: "logo-fundo-escuro", claro: "logo-fundo-claro", light: "logo-fundo-claro", vermelho: "logo-branca", red: "logo-branca" }[bg] || "logo-fundo-escuro";
    return `<img class="logo-img" src="engine/brand/${f}.png" style="height:${h}px" alt="Vitimarketing">`;
  };

  /* ---------- CTA ---------- */
  V.cta = function (lines, t0, t1, { top = null } = {}) {
    V.hideCaptions(t0, t1);
    const box = $(`<div class="cta" style="top:${top == null ? Y(null, 0.02) : Y(top)}px"></div>`);
    V.layers.lower.appendChild(box);
    lines.forEach((ln) => { const el = $(`<div class="hl ${ln.cls || ""}">${ln.html}</div>`); box.appendChild(el); popIn(el, ln.t); V.sfx(ln.t, "pop"); });
    const ar = $(`<svg class="arrow" viewBox="0 0 90 120"><path d="M45 6 V100 M12 68 L45 104 L78 68"/></svg>`);
    box.appendChild(ar);
    V.tl.fromTo(ar, { autoAlpha: 0, y: -30 }, { autoAlpha: 1, y: 0, duration: 0.3 }, lines[0].t + 0.15);
    // quica até o fim, sem efeito novo
    const n = Math.floor((t1 - lines[0].t - 0.6) / 0.7);
    for (let k = 0; k < n; k++) V.tl.to(ar, { y: k % 2 ? 0 : 18, duration: 0.35, ease: "sine.inOut" }, lines[0].t + 0.45 + k * 0.35);
    out(box, t1 - 0.25);
    V.cover.push([t0, t1, "lower"]);
    return box;
  };

  /* ---------- legenda palavra por palavra ---------- */
  V.captions = function ({ keywords = [], maxWords = 3, maxChars = 20, gap = 0.35 } = {}) {
    const keys = new Set(keywords.map(strip));
    const W = V.words, groups = [];
    let g = [];
    W.forEach((w, i) => {
      const chars = g.reduce((n, x) => n + x.w.length + 1, 0) + w.w.length;
      if (g.length && (g.length >= maxWords || chars > maxChars || w.s - g[g.length - 1].e > gap)) { groups.push(g); g = []; }
      g.push(w);
      if (/[.,!?;:]$/.test(w.w)) { groups.push(g); g = []; }
    });
    if (g.length) groups.push(g);
    const box = V.layers.caps.appendChild($('<div id="captions"></div>'));
    groups.forEach((G, gi) => {
      const el = $('<div class="cap"></div>');
      G.forEach((w) => {
        const txt = w.w.replace(/[.,!?;:]+$/, "");
        const c = $(`<div class="cw${keys.has(strip(txt)) ? " key" : ""}"><span class="hi"></span>${txt}</div>`);
        el.appendChild(c); w._el = c;
      });
      box.appendChild(el);
      const a = G[0].s, next = groups[gi + 1];
      const b = next ? Math.min(next[0].s, G[G.length - 1].e + 0.5) : G[G.length - 1].e + 0.4;
      V.tl.fromTo(el, { autoAlpha: 0, y: 14, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.12, ease: "power2.out" }, a);
      V.tl.set(el, { autoAlpha: 0 }, b);
      V.capTimes.push(+a.toFixed(3));
      G.forEach((w) => {
        const hi = w._el.querySelector(".hi");
        V.tl.fromTo(hi, { scaleX: 0 }, { scaleX: 1, duration: 0.08, ease: "power1.out" }, w.s);
        V.tl.set(hi, { scaleX: 0 }, Math.min(w.e, b));
      });
    });
    // no modo dividido a legenda sobe para a base do painel
    const capTop = Math.round(V.H * V.F.cap);
    // posição de repouso explícita: fromTo com immediateRender adiantava o deslocamento do modo dividido
    V.tl.set(box, { x: 0, y: 0 }, 0);
    V.splits.forEach(([a, b, h, theme]) => {
      if (V.landscape) {  // painel à esquerda: legenda vai para o centro do painel
        const L = V.F.safe[2], R = V.F.safe[3], dx = h / 2 - (L + (V.W - L - R) / 2);
        V.tl.fromTo(box, { x: 0 }, { x: dx, duration: 0.7, ease: "power3.inOut", immediateRender: false }, a);
        V.tl.fromTo(box, { x: dx }, { x: 0, duration: 0.7, ease: "power3.inOut", immediateRender: false }, b - 0.7);
        if (theme === "light") { V.tl.set(box, { attr: { "data-theme": "light" } }, a + 0.35); V.tl.set(box, { attr: { "data-theme": "" } }, b - 0.35); }
        return;
      }
      const dy = (h - 150 * V.k) - capTop;
      if (theme === "light") { V.tl.set(box, { attr: { "data-theme": "light" } }, a + 0.35); V.tl.set(box, { attr: { "data-theme": "" } }, b - 0.35); }
      V.tl.fromTo(box, { y: 0 }, { y: dy, duration: 0.7, ease: "power3.inOut", immediateRender: false }, a);
      V.tl.fromTo(box, { y: dy }, { y: 0, duration: 0.7, ease: "power3.inOut", immediateRender: false }, b - 0.7);
    });
    // esconde a legenda nas telas cheias
    V.hidden.forEach(([a, b]) => { V.tl.set(box, { autoAlpha: 0 }, a); V.tl.set(box, { autoAlpha: 1 }, b); });
  };


  /* ---------- câmera virtual ---------- */
  // keyframes: {t, v, d, ease}. O valor vai do anterior até v entre t e t+d.
  V.zoom = (t, s, d = 0.6, ease = "power2.inOut") => { V.camKeys.s.push({ t, v: s, d, ease }); };
  V.camY = (t, ty, d = 0.7, ease = "power3.inOut") => { V.camKeys.ty.push({ t, v: ty, d, ease }); };
  V.camX = (t, tx, d = 0.7, ease = "power3.inOut") => { V.camKeys.tx.push({ t, v: tx, d, ease }); };
  /* soco de zoom na palavra e volta (só no gancho ou em ênfase falada) */
  V.punch = (t, s = 1.15, back = null, base = 1) => { V.zoom(t, s, 0.22, "expo.out"); if (back) V.zoom(back, base, 0.5, "power2.inOut"); };
  /* aproximação lenta ao longo de um trecho */
  V.push = (t0, t1, s) => V.zoom(t0, s, t1 - t0, "sine.inOut");
  const camVal = (keys, t, base) => {
    let v = base;
    for (const k of [...keys].sort((a, b) => a.t - b.t)) {
      if (t < k.t) break;
      const p = k.d > 0 ? Math.min(1, (t - k.t) / k.d) : 1;
      v = v + (k.v - v) * gsap.parseEase(k.ease)(p);
      if (p < 1) break;
    }
    return v;
  };
  V.camAt = (t) => ({ s: +camVal(V.camKeys.s, t, 1).toFixed(4), ty: +camVal(V.camKeys.ty, t, 0).toFixed(2), tx: +camVal(V.camKeys.tx, t, 0).toFixed(2) });

  /* ---------- modo dividido: vídeo desce para a metade de baixo, painel em cima ---------- */
  // vertical/quadrado: vídeo desce e painel ocupa o topo. Horizontal: vídeo vai para a direita e painel ocupa a esquerda.
  // ratio = fração do quadro para o painel (padrão 0.47; 0.6 = 60% ilustração / 40% vídeo).
  // shift = quanto o vídeo desce (px); padrão 29% da altura.
  V.split = function (t0, t1, build, { theme = "", ratio = 0.47, shift = null } = {}) {
    const D = 0.7, side = V.landscape;
    const h = V.lateral ? V.videoX0 - 40 : side ? Math.round(V.W * ratio) : Math.round(V.H * ratio);
    shift = shift ?? (side ? Math.round(V.W * 0.25) : Math.round(V.H * 0.29));
    const el = $(`<div class="split-panel ${theme} ${side ? "side" : ""}" style="${side ? "width" : "height"}:${h}px"><div class="grid"></div><div class="inner"></div><div class="edge"></div></div>`);
    V.layers.split.appendChild(el);
    const hidden = side ? "inset(0 100% 0 0)" : "inset(0 0 100% 0)";
    if (V.lateral) { /* vídeo já está à direita: só o painel entra */ } else if (side) { V.camX(t0, shift, D); V.camX(t1 - D, 0, D); } else { V.camY(t0, shift, D); V.camY(t1 - D, 0, D); }
    V.tl.fromTo(el, { clipPath: hidden }, { clipPath: "inset(0 0% 0% 0)", duration: D, ease: "power3.inOut" }, t0);
    V.tl.to(el, { clipPath: hidden, duration: D, ease: "power3.inOut" }, t1 - D);
    V.sfx(t0, "whoosh");
    V.splits.push([t0, t1, h, theme]);
    V.cover.push([t0, t1, "split"]);
    const inner = el.querySelector(".inner");
    const add = (html, t, { sfx = "pop" } = {}) => {
      const c = $(html); inner.appendChild(c);
      if (c.classList.contains("rule")) V.tl.fromTo(c, { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: "power3.out" }, t);
      else if (c.classList.contains("big") || c.classList.contains("eyebrow")) reveal(c, t);
      else V.tl.fromTo(c, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "expo.out" }, t);
      if (sfx) V.sfx(t, sfx);
      return c;
    };
    build(el, add, inner);
    return el;
  };

  /* ---------- texto vazado: o vídeo aparece dentro das letras ---------- */
  // lines: [{text, t}] ; no fim, as letras crescem até abrir a tela no vídeo
  V.knockout = function (lines, t0, t1, { size = 260, color = "#202534", exitZoom = true, cy = null } = {}) {
    const id = "ko" + Math.random().toString(36).slice(2, 7);
    const W = V.W, H = V.H, cx = V.lateral ? V.anchor[0] : W / 2;  // no lateral, letras sobre o vídeo
    cy = cy == null ? Math.min(H * 0.6, V.anchor[1] + 110 * V.k) : cy;
    size = size * V.k;
    const lh = size * 0.9, total = lh * lines.length, y0 = cy - total / 2 + lh * 0.8;
    const texts = lines.map((l, i) => `<text class="ko-t" x="${cx}" y="${(y0 + i * lh).toFixed(0)}" text-anchor="middle" font-family="RC" font-weight="900" font-size="${l.size ? l.size * V.k : size}" fill="black">${l.text.toUpperCase()}</text>`).join("");
    const el = $(`<svg class="knockout" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="white"/><g class="ko-g">${texts}</g></mask></defs><rect class="ko-bg" width="${W}" height="${H}" fill="${color}" mask="url(#${id})"/></svg>`);
    V.layers.full.appendChild(el);
    V.tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, ease: "power2.out" }, t0);
    const T = el.querySelectorAll(".ko-t");
    // cada linha cabe na área útil (no lateral, na largura do vídeo; senão, entre as zonas seguras)
    const maxW = V.lateral ? (W - V.videoX0 - 120) - 40 : W - V.F.safe[2] - V.F.safe[3];
    T.forEach((t) => { const len = t.getComputedTextLength(); if (len > maxW) t.setAttribute("font-size", (parseFloat(t.getAttribute("font-size")) * maxW / len).toFixed(1)); });
    lines.forEach((l, i) => {
      V.tl.fromTo(T[i], { opacity: 0 }, { opacity: 1, duration: 0.01 }, l.t);
      V.tl.fromTo(T[i], { attr: { dy: 40 } }, { attr: { dy: 0 }, duration: 0.5, ease: "expo.out" }, l.t);
      V.sfx(l.t, "pop");
    });
    const g = el.querySelector(".ko-g");
    if (exitZoom) {
      V.tl.fromTo(g, { scale: 1 }, { scale: 14, duration: 0.7, ease: "expo.in", svgOrigin: `${cx} ${cy}` }, t1 - 0.7);
      V.tl.set(el, { autoAlpha: 0 }, t1);
      V.sfx(t1 - 0.45, "whoosh");
    } else V.tl.to(el, { autoAlpha: 0, duration: 0.3 }, t1 - 0.3);
    V.hideCaptions(t0, t1);
    V.cover.push([t0, t1, "full"]);
    V.sfx(t0, "swish");
    return el;
  };

  /* ---------- print com câmera interna (dashboard, site, planilha) ---------- */
  // V.shot(add, src, t, {w, h, iw, ih}) cria uma janela w x h com o print (iw x ih px) dentro.
  // Devolve: focus(t, [x,y,w,h], zoom, {mark}) aproxima e centraliza um retângulo do print (marca opcional em vermelho);
  //          wipe(t, [x,y,w,h], cor, d) revela um trecho da esquerda para a direita (gráfico se desenhando);
  //          reset(t) volta ao enquadramento inicial.
  V.shot = function (add, src, t, { w = 900, h = 440, iw, ih, sfx = "whoosh" } = {}) {
    const fit = w / iw;
    const box = add(`<div class="shot" style="width:${w}px;height:${h}px"><div class="shot-cam" style="width:${iw}px;height:${ih}px"><img src="${src}" style="width:${iw}px;height:${ih}px;display:block"><svg class="shot-svg" viewBox="0 0 ${iw} ${ih}" width="${iw}" height="${ih}"></svg></div></div>`, t, { sfx });
    const cam = box.querySelector(".shot-cam"), svg = box.querySelector(".shot-svg");
    V.tl.set(cam, { x: 0, y: 0, scale: fit, transformOrigin: "0 0" }, 0);
    V.tl.fromTo(box, { rotationX: 28, scale: 0.9, transformPerspective: 1400, transformOrigin: "50% 100%" }, { rotationX: 0, scale: 1, duration: 0.9, ease: "expo.out" }, t);
    const ctl = {};
    ctl.focus = (tt, [x, y, rw, rh], zoom = 1.6, { mark = true, d = 0.9 } = {}) => {
      const S = fit * zoom;
      let tx = w / 2 - (x + rw / 2) * S, ty = h / 2 - (y + rh / 2) * S;
      tx = Math.min(0, Math.max(w - iw * S, tx)); ty = Math.min(0, Math.max(h - ih * S, ty));
      V.tl.to(cam, { x: tx, y: ty, scale: S, duration: d, ease: "power3.inOut" }, tt);
      if (mark) {
        const p = 10 / zoom;
        const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        Object.entries({ x: x - p, y: y - p, width: rw + 2 * p, height: rh + 2 * p, rx: 14, fill: "none", stroke: "#E8112B", "stroke-width": 5 / S }).forEach(([k, v]) => r.setAttribute(k, v));
        svg.appendChild(r);
        const L = 2 * (rw + rh + 4 * p);
        V.tl.fromTo(r, { strokeDasharray: L, strokeDashoffset: L, opacity: 1 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, tt + d * 0.6);
        ctl._last && V.tl.to(ctl._last, { opacity: 0, duration: 0.2 }, tt);
        ctl._last = r;
        V.sfx(tt + d * 0.6, "swish");
      }
    };
    ctl.wipe = (tt, [x, y, rw, rh], color = "#FFFFFF", d = 1.2) => {
      const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      Object.entries({ x, y, width: rw, height: rh, fill: color }).forEach(([k, v]) => r.setAttribute(k, v));
      svg.appendChild(r);
      V.tl.set(r, { attr: { x, width: rw } }, 0);
      V.tl.fromTo(r, { attr: { x, width: rw } }, { attr: { x: x + rw, width: 0 }, duration: d, ease: "power1.inOut" }, tt);
      V.sfx(tt, "rise");
    };
    ctl.reset = (tt, d = 0.8) => { V.tl.to(cam, { x: 0, y: 0, scale: fit, duration: d, ease: "power3.inOut" }, tt); if (ctl._last) V.tl.to(ctl._last, { opacity: 0, duration: 0.2 }, tt); };
    ctl.box = box;
    return ctl;
  };

  /* contador: número subindo até o valor falado (fmt formata o número) */
  V.count = function (el, to, t, { from = 0, d = 0.9, fmt = (v) => Math.round(v) } = {}) {
    const o = { v: from };
    V.tl.set(el, { textContent: fmt(from) }, 0);
    V.tl.to(o, { v: to, duration: d, ease: "power2.out", onUpdate: () => { el.textContent = fmt(o.v); } }, t);
  };

  /* ---------- relatório para o render ---------- */
  V.report = () => ({ duration: V.duration, sfx: V.sfxList.sort((a, b) => a.t - b.t), hidden: V.hidden, cover: V.cover, caps: V.capTimes, splits: V.splits, format: V.format });
})();
