/* Vídeo NARRADO v2: explicação animada no padrão dos vídeos de referência aprovados pelo usuário (dez/2026).
 * Seções numeradas, interface ilustrada que se monta na palavra falada (grade de ícones com lupa, hub, checklist,
 * fluxo com painel ao vivo, celular com conversa, navegador, número com anel, colunas), B-roll em tela cheia,
 * legenda viva (palavra dita acende, palavra-chave na cor de destaque), cortes de 0,3 s com desfoque e clarão.
 * Entrada: window.PLANO e window.WORDS (plano.js). O render chama V.antes(t) e V.seek(t) quadro a quadro.
 */
(function () {
  const P = window.PLANO;
  const ICO = window.ICONES || {};
  const $ = (h) => { const d = document.createElement("div"); d.innerHTML = h.trim(); return d.firstElementChild; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const strip = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9%]/g, "");
  const icone = (n, cls = "") => `<span class="ic ${cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${ICO[n] || ICO[String(n || "").replace(/^lucide-/, "")] || ICO.sparkles || ""}</svg></span>`;
  const destacar = (texto, destaque) => {
    const t = esc(texto), d = esc((destaque || "").trim());
    if (!d) return t;
    const i = t.toLowerCase().indexOf(d.toLowerCase());
    return i < 0 ? t : `${t.slice(0, i)}<span class="ver">${t.slice(i, i + d.length)}</span>${t.slice(i + d.length)}`;
  };
  const avisos = (window.AVISOS = []);

  try { montar(); window.READY = true; } catch (e) { window.FAIL = String((e && e.stack) || e); }

  function montar() {
    V.FORMATS.narrado = { ...V.FORMATS["9x16"] };
    V.setup({ words: window.WORDS, duration: P.duracao, format: "narrado" });
    document.body.classList.add("narrado");
    const tl = V.tl;
    const fimFala = P.fimFala;

    // cores do cliente (guia de marca) no lugar do vermelho da Viti
    const cores = (P.marca && P.marca.cores) || {};
    const raiz = document.documentElement.style;
    if (cores.destaque) { raiz.setProperty("--acc", cores.destaque); raiz.setProperty("--acc2", `color-mix(in srgb, ${cores.destaque} 80%, #fff)`); }
    if (cores.escuro) { raiz.setProperty("--g1", cores.escuro); raiz.setProperty("--vinho", `color-mix(in srgb, ${cores.escuro} 70%, ${cores.destaque || "#E8112B"})`); }
    if (cores.claro) raiz.setProperty("--papel", cores.claro);

    /* ---------- tempo: trecho da fala -> segundos ---------- */
    const N = V.words.length;
    const achar = (trecho, de = 0) => {
      if (!trecho) return -1;
      try { return V.idx(trecho, de); } catch (_) { /* tenta janelas menores */ }
      const p = String(trecho).split(/\s+/).filter(Boolean);
      for (let n = Math.min(p.length - 1, 3); n >= 1; n--)
        for (let k = 0; k + n <= p.length; k++) { try { return V.idx(p.slice(k, k + n).join(" "), de); } catch (_) { /* próxima */ } }
      return -1;
    };
    const ini = (trecho, de = 0) => { const i = achar(trecho, de); return i < 0 ? null : V.w(i); };

    /* ---------- camadas ---------- */
    const mundo = $(`<div class="nv"></div>`);
    V.stage.prepend(mundo);
    const TEMAS = ["escuro", "vinho", "claro", "vermelho"];
    const fundos = Object.fromEntries(TEMAS.map((t) => { const b = $(`<div class="nv-bg ${t}"></div>`); mundo.appendChild(b); return [t, b]; }));
    const aura1 = mundo.appendChild($(`<div class="nv-aura a1"></div>`));
    const aura2 = mundo.appendChild($(`<div class="nv-aura a2"></div>`));
    const grade = mundo.appendChild($(`<div class="nv-grid"></div>`));
    const piso = mundo.appendChild($(`<div class="nv-piso"></div>`));
    const camadaBroll = mundo.appendChild($(`<div class="nv"></div>`));
    const cam = mundo.appendChild($(`<div class="nv"></div>`));          // câmera das cenas (empurrão lento)
    const camadaCab = mundo.appendChild($(`<div class="nv"></div>`));
    const leg = mundo.appendChild($(`<div class="nv-leg"></div>`));
    const faixa = mundo.appendChild($(`<div class="nv-faixa"></div>`));
    const flash = mundo.appendChild($(`<div class="nv-flash"></div>`));
    const fimEl = mundo.appendChild($(`<div class="nv-fim"></div>`));
    // a aura respira o vídeo inteiro (fundo nunca fica parado)
    tl.fromTo(aura1, { x: 0, y: 0, scale: 1 }, { x: 420, y: -160, scale: 1.25, duration: P.duracao, ease: "sine.inOut" }, 0);
    tl.fromTo(aura2, { x: 0, y: 0 }, { x: -360, y: -420, duration: P.duracao, ease: "sine.inOut" }, 0);
    tl.fromTo(grade, { backgroundPosition: "0px 0px" }, { backgroundPosition: `0px ${-Math.round(P.duracao * 14)}px`, duration: P.duracao, ease: "none" }, 0);

    /* ---------- cenas: tempos (contínuas: uma cena emenda na outra) ---------- */
    const cenas = [];
    let cursor = 0;
    for (const [i, c] of (P.cenas || []).entries()) {
      const t0 = ini(c.inicio, Math.max(0, cursor - 0.01));
      if (t0 == null) { avisos.push(`cena ${c.tipo} sem início na fala: "${c.inicio}"`); continue; }
      cenas.push({ ...c, i, t0: Math.max(0, t0 - 0.12) });
      cursor = t0;
    }
    if (!cenas.length) throw new Error("O plano do vídeo narrado não tem cenas que batem com a fala.");
    cenas[0].t0 = 0;
    cenas.forEach((c, k) => { c.t1 = k + 1 < cenas.length ? cenas[k + 1].t0 : fimFala + 0.12; c.k = k; });
    const validas = cenas.filter((c) => c.t1 - c.t0 >= 0.6);
    validas.forEach((c, k) => { if (k + 1 < validas.length) c.t1 = validas[k + 1].t0; else c.t1 = fimFala + 0.12; });

    const tempos = (lista, c) => (lista || []).filter((l) => l && (l.texto || l.rotulo || l.icone)).map((l, k) => {
      const t = ini(l.entra, c.t0);
      return { ...l, t: t == null || t < c.t0 || t > c.t1 - 0.35 ? c.t0 + 0.3 + k * 0.32 : t };
    });

    /* ---------- fundo e tema por cena ---------- */
    let temaAtual = null;
    const temaDe = (c) => (TEMAS.includes(c.tema) ? c.tema : c.tipo === "broll" ? "escuro" : "escuro");
    const trocarTema = (tema, t) => {
      if (tema === temaAtual) return;
      TEMAS.forEach((x) => tl.to(fundos[x], { opacity: x === tema ? 1 : 0, duration: temaAtual ? 0.35 : 0.01, ease: "power2.inOut" }, t));
      const claro = tema === "claro";
      tl.to([aura1, aura2], { opacity: claro ? 0.1 : tema === "vermelho" ? 0.18 : tema === "vinho" ? 0.42 : 0.17, duration: 0.35 }, t);
      tl.to(piso, { opacity: claro || tema === "vermelho" ? 0.25 : 1, duration: 0.35 }, t);
      tl.set(leg, { attr: { "data-tema": tema } }, t + 0.15);
      tl.set(document.body, { attr: { class: `narrado${claro ? " claro-on" : ""}` } }, t);
      temaAtual = tema;
    };

    /* ---------- transições ---------- */
    const ESTILOS = ["zoom", "lado", "sobe", "zoom", "lado"];
    const entrar = (el, t, k) => {
      const s = ESTILOS[k % ESTILOS.length];
      const de = { autoAlpha: 0, filter: "blur(18px)", scale: s === "zoom" ? 1.1 : 1, x: s === "lado" ? 260 : 0, y: s === "sobe" ? 220 : 0 };
      tl.fromTo(el, de, { autoAlpha: 1, filter: "blur(0px)", scale: 1, x: 0, y: 0, duration: 0.36, ease: "expo.out" }, t);
    };
    const sair = (el, t, k) => {
      const s = ESTILOS[(k + 1) % ESTILOS.length];
      tl.to(el, { autoAlpha: 0, filter: "blur(14px)", scale: s === "zoom" ? 0.9 : 1, x: s === "lado" ? -260 : 0, y: s === "sobe" ? -200 : 0, duration: 0.22, ease: "power2.in" }, t - 0.22);
    };
    const corte = (t, forte = false) => {
      tl.fromTo(flash, { opacity: forte ? 0.55 : 0.3 }, { opacity: 0, duration: 0.3, ease: "power2.out", immediateRender: false }, t);
      if (forte) tl.fromTo(faixa, { opacity: 0.75, yPercent: 600 }, { opacity: 0, yPercent: -700, duration: 0.42, ease: "power2.inOut", immediateRender: false }, t - 0.12);
      V.sfx(t, "whoosh", -3);
    };
    tl.set([flash, faixa], { opacity: 0 }, 0);

    /* ---------- cabeçalho das seções (número + título + subtítulo) ---------- */
    const SEM_CAB = ["capa", "texto", "manchete", "tela_cheia", "broll", "mostrar_imagem", "contraste", "cta"];
    const blocosCab = [];
    validas.forEach((c) => {
      const s = c.secao || {};
      const tem = !SEM_CAB.includes(c.tipo) && (s.numero || s.titulo);
      const ult = blocosCab[blocosCab.length - 1];
      if (!tem) return;
      if (ult && ult.fim === c.t0 && ult.numero === (s.numero || "") && ult.titulo === (s.titulo || "")) { ult.fim = c.t1; return; }
      blocosCab.push({ numero: s.numero || "", titulo: s.titulo || "", subtitulo: s.subtitulo || "", ini: c.t0, fim: c.t1, tema: temaDe(c) });
    });
    blocosCab.forEach((b) => {
      const el = $(`<div class="nv-cab ${b.tema === "claro" ? "t-claro" : ""}">${b.numero ? `<div class="num">${esc(b.numero)}</div>` : ""}<div><div class="tt">${esc(b.titulo)}</div>${b.subtitulo ? `<div class="st">${esc(b.subtitulo)}</div>` : ""}</div></div>`);
      if (b.tema === "claro") el.style.color = "var(--tinta)";
      camadaCab.appendChild(el);
      tl.set(el, { autoAlpha: 0 }, 0);
      const num = el.querySelector(".num"), tt = el.querySelector(".tt"), st = el.querySelector(".st");
      const t = b.ini + 0.05;
      tl.set(el, { autoAlpha: 1 }, t);
      if (num) tl.fromTo(num, { scale: 0.2, rotation: -25, autoAlpha: 0 }, { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.45, ease: "back.out(2.2)" }, t);
      tl.fromTo(tt, { x: -40, autoAlpha: 0, filter: "blur(8px)" }, { x: 0, autoAlpha: 1, filter: "blur(0px)", duration: 0.4, ease: "expo.out" }, t + 0.1);
      if (st) tl.fromTo(st, { x: -30, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 0.35, ease: "power3.out" }, t + 0.22);
      tl.to(el, { autoAlpha: 0, x: -30, duration: 0.2, ease: "power2.in" }, b.fim - 0.2);
      V.sfx(t, "pop");
    });

    /* ---------- B-roll: imagem ou vídeo em quadros ---------- */
    const quadros = []; // vídeos: {img, base, n, fps, t0, t1}
    // imagem enviada pelo cliente (índice) tem prioridade; senão a mídia que o render baixou do banco para esta cena
    const midiaBroll = (c) => {
      const env = (P.imagens || [])[c.imagem];
      if (Number.isInteger(c.imagem) && c.imagem >= 0 && env) return { tipo: "foto", src: env.src };
      return (P.broll || {})[String(c.i)] || null;
    };

    /* ---------- peças ---------- */
    const hideCaps = [];
    const palcoDe = (el) => el.appendChild($(`<div class="palco"></div>`));
    const contador = (el, texto, t, d = 0.9) => {
      const m = String(texto || "").match(/^(\D*?)(\d[\d.]*(?:,\d+)?)(.*)$/);
      if (!m) { tl.set(el, { textContent: texto }, 0); return; }
      const casas = (m[2].split(",")[1] || "").length;
      const alvo = parseFloat(m[2].replace(/\./g, "").replace(",", "."));
      if (!isFinite(alvo)) { tl.set(el, { textContent: texto }, 0); return; }
      const mil = m[2].includes(".") && !m[2].includes(",");
      const fmt = (v) => m[1] + v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: mil || alvo >= 10000 }) + m[3];
      const o = { v: 0 };
      tl.set(el, { textContent: fmt(0) }, 0);
      tl.to(o, { v: alvo, duration: d, ease: "power2.out", onUpdate: () => { el.textContent = fmt(o.v); } }, t);
      V.sfx(t, "rise", -4);
    };
    const pop = (el, t, de = {}) => { tl.fromTo(el, { autoAlpha: 0, scale: 0.6, y: 30, ...de }, { autoAlpha: 1, scale: 1, y: 0, x: 0, rotation: 0, duration: 0.42, ease: "back.out(1.9)" }, t); V.sfx(t, "pop", -2); };
    const flutuar = (el, t0, t1, amp = 12, per = 1.6) => {
      const n = Math.max(0, Math.floor((t1 - t0) / per));
      for (let k = 0; k < n; k++) tl.to(el, { y: k % 2 ? 0 : -amp, duration: per, ease: "sine.inOut" }, t0 + k * per);
    };
    const cursorEm = (pai, pontos, t0) => {
      const cur = pai.appendChild($(`<div class="cursor"><svg viewBox="0 0 24 24"><path d="M4 2 L4 19 L8.6 14.8 L11.6 21.6 L14.6 20.3 L11.7 13.6 L18 13.4 Z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg></div>`));
      tl.set(cur, { autoAlpha: 0, x: pontos[0][0], y: pontos[0][1] }, 0);
      tl.to(cur, { autoAlpha: 1, duration: 0.2 }, t0);
      let t = t0;
      pontos.slice(1).forEach(([x, y, clica, dur = 0.55]) => {
        tl.to(cur, { x, y, duration: dur, ease: "power3.inOut" }, t);
        t += dur;
        if (clica) {
          tl.to(cur, { scale: 0.8, duration: 0.08, yoyo: true, repeat: 1 }, t);
          const anel = pai.appendChild($(`<div class="anel"></div>`));
          tl.set(anel, { autoAlpha: 0, left: x + 8, top: y + 6 }, 0);
          tl.fromTo(anel, { autoAlpha: 0.9, scale: 0.3 }, { autoAlpha: 0, scale: 1.4, duration: 0.5, ease: "power2.out" }, t);
          V.sfx(t, "tick", 2);
          t += 0.16;
        }
      });
      return { cur, fim: t };
    };

    const PECAS = {
      /* gancho / frase grande: palavras entram uma a uma, destaque sublinhado, ícones orbitando */
      capa(el, c) {
        const L = tempos(c.linhas, c).slice(0, 3);
        const I = tempos(c.itens, c).slice(0, 4);
        const box = el.appendChild($(`<div class="grande" style="top:0"></div>`));
        if (c.rotulo) { const k = box.appendChild($(`<div style="margin-bottom:34px"><span class="chip">${icone(c.icone || "zap")}${esc(c.rotulo)}</span></div>`)); pop(k.firstElementChild, c.t0 + 0.05); }
        L.forEach((l, li) => {
          const ln = box.appendChild($(`<div class="ln ${li > 0 && L[0].texto.length < 18 ? "sm" : ""}"></div>`));
          const palavras = String(l.texto).split(/\s+/);
          const alvo = strip(c.destaque || "");
          palavras.forEach((p, pi) => {
            const ver = alvo && alvo.split(/\s+/).length && strip(p) && strip(c.destaque).includes(strip(p));
            const sp = ln.appendChild($(`<span class="pal${ver ? " ver" : ""}" style="position:relative">${esc(p)}${pi < palavras.length - 1 ? " " : ""}</span>`));
            tl.fromTo(sp, { autoAlpha: 0, yPercent: 70, rotation: 5, filter: "blur(6px)" }, { autoAlpha: 1, yPercent: 0, rotation: 0, filter: "blur(0px)", duration: 0.38, ease: "back.out(1.6)" }, l.t + pi * 0.07);
            if (ver) {
              const r = sp.appendChild($(`<svg class="risco" viewBox="0 0 200 14" preserveAspectRatio="none"><path d="M3 9 Q 60 2 110 7 T 197 6"/></svg>`));
              const p2 = r.querySelector("path");
              tl.fromTo(p2, { strokeDasharray: 230, strokeDashoffset: 230 }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out" }, l.t + pi * 0.07 + 0.3);
              V.sfx(l.t + pi * 0.07 + 0.3, "swish");
            }
          });
        });
        // centraliza no palco
        const h = box.getBoundingClientRect().height;
        box.style.top = Math.round(900 - h / 2) + "px";
        const POS = [[90, 470], [830, 520], [120, 1130], [840, 1090]];
        I.forEach((it, k) => {
          const f = el.appendChild($(`<div class="flutua card ${k === 1 ? "on" : ""}" style="left:${POS[k][0]}px;top:${POS[k][1]}px">${icone(it.icone)}</div>`));
          pop(f, it.t, { rotation: k % 2 ? 20 : -20 });
          flutuar(f, it.t + 0.45, c.t1, 14, 1.3 + k * 0.2);
        });
        hideCaps.push([c.t0, c.t1]);
      },

      /* grade de ícones com lupa que procura e escolhe */
      icones(el, c) {
        const I = tempos(c.itens, c).slice(0, 6);
        if (!I.length) return;
        const palco = palcoDe(el);
        const g = palco.appendChild($(`<div class="grade ${I.length === 4 || I.length === 2 ? "c2" : ""}"></div>`));
        const tiles = I.map((it) => g.appendChild($(`<div class="card tile">${icone(it.icone)}<div class="lb">${esc(it.texto)}</div></div>`)));
        tiles.forEach((tile, k) => pop(tile, c.t0 + 0.12 + k * 0.06));
        // escolhida: a do destaque, senão a última citada
        let alvo = I.findIndex((it) => c.destaque && strip(it.texto) === strip(c.destaque));
        if (alvo < 0) alvo = I.length - 1;
        const pr = palco.getBoundingClientRect();
        const centro = (k) => { const r = tiles[k].getBoundingClientRect(); return [r.left - pr.left + r.width / 2 - 95, r.top - pr.top + r.height / 2 - 95]; };
        const lupa = palco.appendChild($(`<div class="lupa"><div class="cabo"></div><div class="vid"></div></div>`));
        const ordem = I.map((it, k) => ({ k, t: it.t })).sort((a, b) => a.t - b.t);
        const [x0, y0] = [pr.width + 60, pr.height + 40];
        tl.set(lupa, { x: x0, y: y0, autoAlpha: 0 }, 0);
        let t = Math.max(c.t0 + 0.5, ordem[0].t - 0.3);
        tl.to(lupa, { autoAlpha: 1, duration: 0.2 }, t);
        ordem.forEach(({ k, t: tk }) => {
          const [x, y] = centro(k);
          const ti = Math.max(t, tk - 0.25);
          tl.to(lupa, { x, y, duration: 0.42, ease: "power3.inOut" }, ti);
          tl.to(tiles[k], { scale: 1.06, duration: 0.18, yoyo: true, repeat: 1 }, ti + 0.4);
          V.sfx(ti + 0.1, "swish", -6);
          t = ti + 0.45;
        });
        const [xa, ya] = centro(alvo);
        const tEsc = Math.min(c.t1 - 0.6, Math.max(t, (I[alvo].t || t) + 0.1));
        tl.to(lupa, { x: xa, y: ya, duration: 0.35, ease: "power3.inOut" }, tEsc);
        tl.set(tiles[alvo], { attr: { class: "card tile on" } }, tEsc + 0.35);
        const selo = tiles[alvo].appendChild($(`<div class="chip selo">✓ ${esc(c.rotulo || "escolhida")}</div>`));
        pop(selo, tEsc + 0.4);
        V.sfx(tEsc + 0.4, "tick", 3);
        tl.to(lupa, { autoAlpha: 0, scale: 0.7, duration: 0.25 }, Math.min(c.t1 - 0.3, tEsc + 1.1));
      },

      /* centro com habilidades chegando dos lados, fios com pulsos */
      hub(el, c) {
        const I = tempos(c.itens, c).slice(0, 6);
        const palco = palcoDe(el);
        const hub = palco.appendChild($(`<div class="hub"><svg class="fios" viewBox="0 0 960 640"></svg></div>`));
        const svg = hub.querySelector("svg");
        const centro = hub.appendChild($(`<div class="card centro on">${icone(c.icone || "sparkles")}<div class="lb">${esc(c.rotulo || "")}</div></div>`));
        pop(centro, c.t0 + 0.1);
        const ROWS = [70, 290, 510];
        I.forEach((it, k) => {
          const esq = k % 2 === 0, row = ROWS[Math.floor(k / 2) % 3];
          const sat = hub.appendChild($(`<div class="sat" style="left:${esq ? 0 : 670}px;top:${row - 40}px"><span class="chip vidro">${icone(it.icone)}${esc(it.texto)}</span></div>`));
          const xs = esq ? 290 : 670, xe = esq ? 330 : 630, ye = 320;
          const d = `M${xs} ${row} C ${(xs + xe) / 2} ${row}, ${(xs + xe) / 2} ${ye}, ${xe} ${ye}`;
          const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
          p.setAttribute("d", d); svg.appendChild(p);
          const L = p.getTotalLength();
          tl.fromTo(sat, { autoAlpha: 0, x: esq ? 240 : -240, scale: 0.6 }, { autoAlpha: 1, x: 0, scale: 1, duration: 0.45, ease: "back.out(1.5)" }, it.t);
          tl.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 0.35, ease: "power2.out" }, it.t + 0.15);
          tl.to(centro, { scale: 1.07, duration: 0.12, yoyo: true, repeat: 1 }, it.t + 0.45);
          V.sfx(it.t, "pop");
          // pulso viajando pelo fio até o centro
          const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          dot.setAttribute("r", 7); svg.appendChild(dot);
          tl.set(dot, { opacity: 0 }, 0);
          const o = { p: 0 };
          const n = Math.max(1, Math.floor((c.t1 - it.t - 0.6) / 0.9));
          tl.set(dot, { opacity: 1 }, it.t + 0.5);
          tl.fromTo(o, { p: 0 }, { p: 1, duration: 0.9, ease: "none", repeat: n - 1, onUpdate: () => { const q = p.getPointAtLength(o.p * L); dot.setAttribute("cx", q.x); dot.setAttribute("cy", q.y); } }, it.t + 0.5);
        });
        if (c.destaque) {
          const selo = centro.appendChild($(`<div class="chip selo">${esc(c.destaque)}</div>`));
          pop(selo, I.length ? Math.min(c.t1 - 0.5, I[I.length - 1].t + 0.5) : c.t0 + 0.6);
        }
      },

      /* checklist que se marca sozinho, com barra de progresso */
      checklist(el, c) {
        const I = tempos(c.itens?.length ? c.itens : c.linhas, c).slice(0, 5);
        const palco = palcoDe(el);
        const card = palco.appendChild($(`<div class="card lista">${c.rotulo ? `<div class="topo">${icone(c.icone || "list-checks")}${esc(c.rotulo)}</div>` : ""}</div>`));
        pop(card, c.t0 + 0.05, { scale: 0.9 });
        const barra = $(`<div class="barra"><i></i></div>`);
        I.forEach((it, k) => {
          const row = card.appendChild($(`<div class="row"><div class="box"><div class="ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div></div><div class="tx">${destacar(it.texto, c.destaque)}</div>${it.icone ? icone(it.icone, "lead") : ""}</div>`));
          // os passos já aparecem apagados quando o cartão entra; acendem e marcam na palavra falada
          const tv = Math.min(it.t - 0.05, c.t0 + 0.3 + k * 0.1);
          tl.fromTo(row, { autoAlpha: 0, x: -60 }, { autoAlpha: 0.35, x: 0, duration: 0.3, ease: "power3.out" }, tv);
          tl.to(row, { autoAlpha: 1, duration: 0.2 }, it.t);
          tl.fromTo(row.querySelector(".tx"), { x: 0 }, { x: 10, duration: 0.12, yoyo: true, repeat: 1, immediateRender: false }, it.t);
          const ok = row.querySelector(".ok");
          const tc = Math.min(c.t1 - 0.3, it.t + 0.4);
          tl.fromTo(ok, { scale: 0, rotation: -30 }, { scale: 1, rotation: 0, duration: 0.32, ease: "back.out(2.5)" }, tc);
          tl.fromTo(barra.firstElementChild, { scaleX: k / I.length }, { scaleX: (k + 1) / I.length, duration: 0.4, ease: "power2.out", immediateRender: k === 0 }, tc);
          V.sfx(tc, "tick", 2);
        });
        card.appendChild(barra);
        tl.set(barra.firstElementChild, { scaleX: 0 }, 0);
      },

      /* entradas -> centro -> painel com números ao vivo */
      fluxo(el, c) {
        const I = tempos(c.itens, c).slice(0, 3);
        const D = tempos(c.dados, c).slice(0, 3);
        const palco = palcoDe(el);
        const f = palco.appendChild($(`<div class="fluxo"><svg class="fios" viewBox="0 0 980 800" style="position:absolute;inset:0;width:980px;height:800px;overflow:visible"></svg></div>`));
        const svg = f.querySelector("svg");
        const n = I.length || 1, larg = 300, gap = (980 - n * larg) / Math.max(1, n - 1);
        const no = f.appendChild($(`<div class="no"><span class="chip">${icone(c.icone || "bot")}${esc(c.rotulo || "")}</span></div>`));
        const tNo = Math.max(c.t0 + 0.4, (I[I.length - 1]?.t ?? c.t0) + 0.45);
        I.forEach((it, k) => {
          const x = n === 1 ? 340 : k * (larg + gap);
          const e = f.appendChild($(`<div class="ent" style="left:${x}px"><span class="chip vidro">${icone(it.icone)}${esc(it.texto)}</span></div>`));
          pop(e, it.t, { y: -40 });
          const xs = x + larg / 2, ys = 100, xe = 490, ye = 272;
          const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
          p.setAttribute("d", `M${xs} ${ys} C ${xs} ${ys + 110}, ${xe} ${ye - 110}, ${xe} ${ye}`); svg.appendChild(p);
          const L = p.getTotalLength();
          tl.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.out" }, Math.min(tNo - 0.2, it.t + 0.25));
          const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle"); dot.setAttribute("r", 7); svg.appendChild(dot);
          tl.set(dot, { opacity: 0 }, 0); tl.set(dot, { opacity: 1 }, tNo);
          const o = { p: 0 }, rep = Math.max(1, Math.floor((c.t1 - tNo) / 0.8));
          tl.fromTo(o, { p: 0 }, { p: 1, duration: 0.8, ease: "none", repeat: rep - 1, onUpdate: () => { const q = p.getPointAtLength(o.p * L); dot.setAttribute("cx", q.x); dot.setAttribute("cy", q.y); } }, tNo + k * 0.15);
        });
        pop(no, tNo);
        tl.to(no, { scale: 1.08, duration: 0.5, yoyo: true, repeat: Math.max(0, Math.floor((c.t1 - tNo - 0.6) / 0.5)), ease: "sine.inOut" }, tNo + 0.5);
        if (D.length) {
          const res = f.appendChild($(`<div class="card res"><div class="rt"><span>${esc(c.destaque || "Resultado")}</span><span class="vivo">ao vivo</span></div><div class="kpis"></div></div>`));
          const tRes = Math.max(tNo + 0.35, D[0].t - 0.1);
          tl.fromTo(res, { autoAlpha: 0, y: 60, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.45, ease: "expo.out" }, tRes);
          V.sfx(tRes, "swish");
          D.forEach((d, k) => {
            const kp = res.querySelector(".kpis").appendChild($(`<div class="kpi ${k === D.length - 1 ? "on" : ""}"><div class="k">${esc(d.rotulo)}</div><div class="v"></div></div>`));
            contador(kp.querySelector(".v"), d.valor, Math.max(tRes + 0.15, d.t), 1.0);
          });
        }
      },

      /* painel com KPIs e gráfico desenhando */
      painel(el, c) {
        const D = tempos(c.dados, c).slice(0, 3);
        const palco = palcoDe(el);
        const card = palco.appendChild($(`<div class="card painel res"><div class="rt"><span>${esc(c.rotulo || "Painel")}</span><span class="vivo">ao vivo</span></div><div class="kpis"></div><div class="graf"><svg viewBox="0 0 860 300" preserveAspectRatio="none"><defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc)" stop-opacity=".45"/><stop offset="1" stop-color="var(--acc)" stop-opacity="0"/></linearGradient></defs><path class="eixo" d="M0 75H860M0 150H860M0 225H860"/><path class="area" d="M0 300 L0 262 C 120 250, 180 230, 280 214 S 460 190, 560 132 S 760 52, 860 28 L860 300 Z"/><path class="lnh" d="M0 262 C 120 250, 180 230, 280 214 S 460 190, 560 132 S 760 52, 860 28"/><circle class="pt" cx="860" cy="28" r="12"/></svg></div></div>`));
        pop(card, c.t0 + 0.05, { scale: 0.9 });
        D.forEach((d, k) => {
          const kp = card.querySelector(".kpis").appendChild($(`<div class="kpi ${k === D.length - 1 ? "on" : ""}"><div class="k">${esc(d.rotulo)}</div><div class="v"></div></div>`));
          tl.fromTo(kp, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.3, ease: "power3.out" }, d.t);
          contador(kp.querySelector(".v"), d.valor, d.t + 0.05, 1.0);
        });
        const ln = card.querySelector(".lnh"), area = card.querySelector(".area"), pt = card.querySelector(".pt");
        const L = ln.getTotalLength(), tg = c.t0 + 0.45;
        tl.fromTo(ln, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.3, ease: "power2.inOut" }, tg);
        tl.fromTo(area, { opacity: 0 }, { opacity: 1, duration: 0.6 }, tg + 0.8);
        tl.fromTo(pt, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, tg + 1.25);
        V.sfx(tg, "rise");
      },

      /* número grande com anel de progresso */
      numero(el, c) {
        const palco = palcoDe(el);
        const pct = (() => { const m = String(c.numero || "").match(/(\d+(?:,\d+)?)\s*%/); return m ? Math.min(1, parseFloat(m[1].replace(",", ".")) / 100) : 0.82; })();
        const R = 330, C = 2 * Math.PI * R;
        const box = palco.appendChild($(`<div class="numero"><svg viewBox="0 0 720 720"><defs><linearGradient id="gArco" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--acc2)"/><stop offset="1" stop-color="var(--acc)"/></linearGradient></defs><circle class="trilho" cx="360" cy="360" r="${R}"/><circle class="arco" cx="360" cy="360" r="${R}"/></svg><div><div class="val"></div>${c.rotulo ? `<div class="rot">${esc(c.rotulo)}</div>` : ""}</div></div>`));
        const t = c.t0 + 0.1;
        tl.fromTo(box, { autoAlpha: 0, scale: 0.7, rotation: -20 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.5, ease: "back.out(1.6)" }, t);
        tl.fromTo(box.querySelector(".arco"), { strokeDasharray: C, strokeDashoffset: C }, { strokeDashoffset: C * (1 - pct), duration: 1.2, ease: "power3.out" }, t + 0.15);
        contador(box.querySelector(".val"), c.numero, t + 0.15, 1.1);
        const rot = box.querySelector(".rot");
        if (rot) tl.fromTo(rot, { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.35 }, t + 0.5);
      },

      /* colunas comparativas crescendo */
      colunas(el, c) {
        const B = tempos(c.barras, c).slice(0, 3);
        if (!B.length) return;
        const palco = palcoDe(el);
        const box = palco.appendChild($(`<div class="colunas"></div>`));
        const max = Math.max(...B.map((b) => b.valor || 0), 1);
        B.forEach((b) => {
          const h = Math.round(80 + 400 * ((b.valor || 0) / max));
          const col = box.appendChild($(`<div class="col ${b.vermelho ? "on" : ""}"><div class="vv"></div><div class="pilar card" style="height:${h}px;border-radius:26px 26px 10px 10px"></div><div class="ll">${esc(b.rotulo)}</div></div>`));
          tl.fromTo(col, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, b.t);
          tl.fromTo(col.querySelector(".pilar"), { scaleY: 0 }, { scaleY: 1, duration: 0.7, ease: "expo.out" }, b.t);
          contador(col.querySelector(".vv"), b.texto || String(b.valor), b.t + 0.05, 0.8);
        });
      },

      /* celular com conversa (cliente à esquerda, marca à direita) */
      celular(el, c) {
        const I = tempos(c.itens, c).slice(0, 4);
        const palco = palcoDe(el);
        const cel = palco.appendChild($(`<div class="cel"><div class="ilha"></div><div class="topo"><div class="av">${icone(c.icone || "store")}</div><div><b>${esc(c.rotulo || (P.marca && P.marca.nome) || "")}</b><small>online</small></div></div><div class="msgs"></div></div>`));
        tl.fromTo(cel, { autoAlpha: 0, y: 160, rotationY: -25, rotationX: 10, transformPerspective: 1600 }, { autoAlpha: 1, y: 0, rotationY: 0, rotationX: 0, duration: 0.6, ease: "expo.out" }, c.t0 + 0.05);
        flutuar(cel, c.t0 + 0.7, c.t1, 8, 1.5);
        const msgs = cel.querySelector(".msgs");
        I.forEach((it, k) => {
          const nos = k % 2 === 1;
          if (nos) {
            const dig = msgs.appendChild($(`<div class="bal nos dig"><i></i><i></i><i></i></div>`));
            const td = Math.max(I[k - 1].t + 0.35, it.t - 0.6);
            tl.set(dig, { display: "none" }, 0);
            tl.set(dig, { display: "flex" }, td);
            tl.fromTo(dig.children, { y: 0 }, { y: -8, duration: 0.18, stagger: 0.08, yoyo: true, repeat: 3 }, td);
            tl.set(dig, { display: "none" }, it.t);
          }
          const b = msgs.appendChild($(`<div class="bal ${nos ? "nos" : "ele"}">${esc(it.texto)}</div>`));
          tl.set(b, { display: "none" }, 0);
          tl.set(b, { display: "block" }, it.t);
          tl.fromTo(b, { autoAlpha: 0, scale: 0.6, transformOrigin: nos ? "100% 100%" : "0% 100%" }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, it.t);
          V.sfx(it.t, "pop", nos ? 0 : -3);
        });
        if (c.destaque) {
          const nt = palco.appendChild($(`<div class="notif">${icone("bell")}<div><b>${esc(c.destaque)}</b><span>${esc(c.numero || "agora")}</span></div></div>`));
          const tn = Math.min(c.t1 - 0.8, (I[I.length - 1]?.t ?? c.t0) + 0.6);
          tl.fromTo(nt, { autoAlpha: 0, y: -80 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "back.out(1.6)" }, tn);
          V.sfx(tn, "tick", 3);
        }
      },

      /* navegador montando uma página */
      janela(el, c) {
        const I = tempos(c.itens, c).slice(0, 3);
        const L = tempos(c.linhas, c);
        const palco = palcoDe(el);
        const nav = palco.appendChild($(`<div class="card nav"><div class="barra-n"><i></i><i></i><i></i><div class="url">${esc(c.rotulo || "seusite.com.br")}</div></div><div class="heroi"><h3>${destacar(L[0]?.texto || "", c.destaque)}</h3><span class="bt">${esc(L[1]?.texto || "Saiba mais")}</span></div><div class="blocos"></div></div>`));
        pop(nav, c.t0 + 0.05, { scale: 0.88 });
        const heroi = nav.querySelector(".heroi");
        const th = L[0]?.t ?? c.t0 + 0.4;
        tl.fromTo(heroi, { clipPath: "inset(0 100% 0 0 round 22px)" }, { clipPath: "inset(0 0% 0 0 round 22px)", duration: 0.55, ease: "power3.inOut" }, th);
        tl.fromTo(heroi.querySelector("h3"), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.4 }, th + 0.3);
        tl.fromTo(heroi.querySelector(".bt"), { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, th + 0.5);
        V.sfx(th, "swish");
        const bl = nav.querySelector(".blocos");
        I.forEach((it) => { const b = bl.appendChild($(`<div class="bloco">${icone(it.icone)}<b>${esc(it.texto)}</b></div>`)); pop(b, it.t); });
        const pr = palco.getBoundingClientRect(), br = heroi.querySelector(".bt").getBoundingClientRect();
        const bx = br.left - pr.left + 40, by = br.top - pr.top + 10;
        cursorEm(palco, [[pr.width - 120, pr.height - 60], [bx, by, true, 0.6]], Math.min(c.t1 - 1, th + 0.9));
      },

      /* não é X -> é Y */
      contraste(el, c) {
        const L = tempos(c.linhas, c).slice(0, 2);
        const I = tempos(c.itens, c).slice(0, 3);
        if (!L.length) return;
        const box = el.appendChild($(`<div class="contra"></div>`));
        const a = box.appendChild($(`<div class="lado" style="top:120px"><div class="frase">${destacar(L[0].texto, "")}</div>${I[0] ? `<div class="icones"><div class="card bolha" style="position:relative">${icone(I[0].icone)}<svg class="xis" viewBox="0 0 170 170"><path d="M40 40 L130 130 M130 40 L40 130"/></svg></div></div>` : ""}</div>`));
        tl.fromTo(a.querySelector(".frase"), { autoAlpha: 0, y: 50, filter: "blur(10px)" }, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.4, ease: "expo.out" }, L[0].t);
        const xis = a.querySelector(".xis path");
        if (xis) {
          pop(a.querySelector(".bolha"), L[0].t + 0.15);
          tl.fromTo(xis, { strokeDasharray: 260, strokeDashoffset: 260 }, { strokeDashoffset: 0, duration: 0.35, ease: "power2.out" }, L[0].t + 0.6);
          tl.to(a.querySelector(".bolha"), { x: 10, duration: 0.05, yoyo: true, repeat: 5 }, L[0].t + 0.6);
          V.sfx(L[0].t + 0.6, "swish");
        }
        if (L[1]) {
          tl.to(a, { y: -40, scale: 0.86, autoAlpha: 0.35, filter: "blur(3px)", duration: 0.35, ease: "power3.inOut" }, L[1].t - 0.15);
          const b = box.appendChild($(`<div class="lado" style="top:470px"><div class="frase">${destacar(L[1].texto, c.destaque)}</div><div class="icones"></div></div>`));
          tl.fromTo(b.querySelector(".frase"), { autoAlpha: 0, y: 50, filter: "blur(10px)" }, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.4, ease: "expo.out" }, L[1].t);
          const ics = b.querySelector(".icones");
          I.slice(1).forEach((it, k) => {
            if (k) { const m = ics.appendChild($(`<div class="mais">+</div>`)); tl.fromTo(m, { autoAlpha: 0 }, { autoAlpha: 0.5, duration: 0.2 }, Math.max(L[1].t + 0.2, it.t)); }
            const bo = ics.appendChild($(`<div class="card bolha ${k === I.length - 2 ? "on" : ""}">${icone(it.icone)}</div>`));
            pop(bo, Math.max(L[1].t + 0.2 + k * 0.15, it.t));
          });
        }
        hideCaps.push([c.t0, c.t1]);
      },

      /* B-roll em tela cheia (banco de imagens, foto da equipe ou imagem enviada) */
      broll(el, c) {
        const m = midiaBroll(c);
        const L = tempos(c.linhas, c).slice(0, 2);
        if (!m) { avisos.push(`B-roll sem imagem ("${c.busca || ""}"): cena virou texto`); return PECAS.capa(el, { ...c, itens: [] }); }
        const box = camadaBroll.appendChild($(`<div class="nv-broll"><img class="br-media" src="${m.tipo === "video" ? m.base + "0001.jpg" : m.src}"><div class="br-tinta"></div><div class="br-moldura"></div>${c.rotulo ? `<div class="br-chip"><span class="chip">${icone(c.icone || "eye")}${esc(c.rotulo)}</span></div>` : ""}<div class="br-txt"></div></div>`));
        const img = box.querySelector(".br-media");
        if (m.tipo === "video") quadros.push({ img, base: m.base, n: m.n, fps: m.fps || 30, t0: c.t0, t1: c.t1 });
        tl.set(box, { autoAlpha: 0 }, 0);
        tl.fromTo(box, { autoAlpha: 1, clipPath: "circle(0% at 50% 45%)" }, { clipPath: "circle(120% at 50% 45%)", duration: 0.5, ease: "power3.inOut" }, c.t0);
        tl.fromTo(img, { scale: 1.16, xPercent: -2 }, { scale: 1.0, xPercent: 2, duration: c.t1 - c.t0 + 0.3, ease: "none" }, c.t0);
        tl.fromTo(box.querySelector(".br-moldura"), { autoAlpha: 0, scale: 1.08 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: "expo.out" }, c.t0 + 0.25);
        const chip = box.querySelector(".br-chip");
        if (chip) pop(chip, c.t0 + 0.3);
        const txt = box.querySelector(".br-txt");
        L.forEach((l, k) => {
          const ln = txt.appendChild($(`<div style="${k ? "font-size:.6em;font-weight:600;margin-top:10px;opacity:.9" : ""}">${destacar(l.texto, c.destaque)}</div>`));
          tl.fromTo(ln, { autoAlpha: 0, y: 40, filter: "blur(8px)" }, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.4, ease: "expo.out" }, Math.max(c.t0 + 0.35, l.t));
        });
        tl.to(box, { clipPath: "inset(0 0 100% 0)", duration: 0.3, ease: "power3.in" }, c.t1 - 0.3);
        if (L.length) hideCaps.push([c.t0 + 0.3, c.t1]);
      },

      /* print da notícia com a manchete marcada */
      fonte(el, c) {
        const palco = palcoDe(el);
        const f = P.fonte || {};
        let card;
        if (P.print) {
          const { src, w: iw, h: ih, foco } = P.print;
          const W = 900, H = 620, fit = W / iw;
          card = palco.appendChild($(`<div class="fonte-card"><div class="cam" style="width:${iw}px;height:${ih}px"><img src="${src}" style="width:${iw}px;height:${ih}px"><svg viewBox="0 0 ${iw} ${ih}" width="${iw}" height="${ih}"></svg></div></div>`));
          const camEl = card.querySelector(".cam");
          tl.set(camEl, { x: 0, y: 0, scale: fit }, 0);
          if (foco) {
            const [x, y, rw, rh] = foco, zoom = Math.max(1.06, Math.min(1.8, (W * 0.9) / (rw * fit), (H * 0.7) / (rh * fit))), S = fit * zoom;
            let tx = W / 2 - (x + rw / 2) * S, ty = H / 2 - (y + rh / 2) * S;
            tx = Math.min(0, Math.max(W - iw * S, tx)); ty = Math.min(0, Math.max(H - ih * S, ty));
            tl.to(camEl, { x: tx, y: ty, scale: S, duration: 0.9, ease: "power3.inOut" }, c.t0 + 0.6);
            const r = document.createElementNS("http://www.w3.org/2000/svg", "rect"), p = 14 / zoom;
            Object.entries({ x: x - p, y: y - p, width: rw + 2 * p, height: rh + 2 * p, rx: 10, fill: "none", stroke: getComputedStyle(document.documentElement).getPropertyValue("--acc").trim() || "#E8112B", "stroke-width": 6 / S }).forEach(([k, v]) => r.setAttribute(k, v));
            card.querySelector("svg").appendChild(r);
            const Lr = 2 * (rw + rh + 4 * p);
            tl.fromTo(r, { strokeDasharray: Lr, strokeDashoffset: Lr }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, c.t0 + 1.1);
            V.sfx(c.t0 + 1.1, "swish");
          }
        } else {
          card = palco.appendChild($(`<div class="card manchete-n"><div class="v">${esc(f.veiculo || "Notícia")}</div><div class="h">${esc(f.titulo || P.titulo || "")}</div>${f.data ? `<div class="d">${esc(f.data)}</div>` : ""}</div>`));
        }
        tl.fromTo(card, { autoAlpha: 0, rotationX: 30, scale: 0.85, transformPerspective: 1400, transformOrigin: "50% 100%" }, { autoAlpha: 1, rotationX: 0, scale: 1, duration: 0.7, ease: "expo.out" }, c.t0 + 0.05);
        if (f.veiculo) { const cr = el.appendChild($(`<div class="fonte-cred"><span class="chip vidro">${icone("newspaper")}Fonte: ${esc(f.veiculo)}${f.data ? ` · ${esc(f.data)}` : ""}</span></div>`)); pop(cr, c.t0 + 0.5); }
      },

      /* comenta a palavra + seguir */
      cta(el, c) {
        const L = tempos(c.linhas, c).slice(0, 2);
        const palavra = (c.destaque || "").trim();
        const box = el.appendChild($(`<div class="cta-n"><div class="comenta">${esc(L[0]?.texto || "Comenta")}</div>${palavra ? `<div class="palavra">${esc(palavra)}</div>` : ""}</div>`));
        const t = L[0]?.t ?? c.t0 + 0.1;
        tl.fromTo(box.querySelector(".comenta"), { autoAlpha: 0, scale: 1.4, filter: "blur(12px)" }, { autoAlpha: 1, scale: 1, filter: "blur(0px)", duration: 0.35, ease: "expo.out" }, t);
        V.sfx(t, "pop");
        const pal = box.querySelector(".palavra");
        if (pal) { pop(pal, t + 0.3, { scale: 0.3 }); tl.to(pal, { scale: 1.06, duration: 0.4, yoyo: true, repeat: Math.max(0, Math.floor((c.t1 - t - 1) / 0.4)), ease: "sine.inOut" }, t + 0.8); }
        const m = P.marca || {};
        const meio = Math.max(t + 1.6, (L[1]?.t ?? (c.t0 + c.t1) / 2));
        // comentário chegando
        if (palavra) {
          const post = box.appendChild($(`<div class="card post"><div class="com"><div class="av" style="background:linear-gradient(160deg,#6b7280,#374151)"></div><div><b>você</b><span>${esc(palavra)} 🙌</span></div></div><div class="com"><div class="av" style="background:linear-gradient(160deg,var(--acc2),var(--acc))"></div><div><b>${esc(m.handle || m.nome || "")}</b><span style="font-weight:600;font-size:26px;opacity:.85">te mandei no direct ✓</span></div></div></div>`));
          const coms = post.querySelectorAll(".com");
          pop(post, t + 0.7, { scale: 0.9 });
          tl.fromTo(coms[1], { autoAlpha: 0, x: 40 }, { autoAlpha: 1, x: 0, duration: 0.3 }, t + 1.3);
          V.sfx(t + 1.3, "tick");
          if (c.t1 - meio > 1.6) tl.to(post, { autoAlpha: 0, y: 40, duration: 0.25 }, meio - 0.25);
        }
        // perfil + seguir com cursor
        if (c.t1 - meio > 1.6) {
          const logo = m.logo ? `<img src="${m.logo}">` : m.viti ? `<img src="engine/brand/logo-fundo-claro.png">` : icone("star");
          const pf = box.appendChild($(`<div class="card perfil"><div class="pp"><div class="av">${logo}</div><div><b>${esc(m.handle || m.nome || "")}</b><span>${esc(m.nome || "")}</span></div></div><div class="seguir">Seguir<div class="ja">Seguindo ✓</div></div></div>`));
          tl.fromTo(pf, { autoAlpha: 0, y: 60 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "expo.out" }, meio);
          const ja = pf.querySelector(".ja");
          tl.set(ja, { autoAlpha: 0 }, 0);
          const pr = box.getBoundingClientRect(), sr = pf.querySelector(".seguir").getBoundingClientRect();
          const { fim } = cursorEm(box, [[pr.width - 80, pr.height], [sr.left - pr.left + sr.width / 2, sr.top - pr.top + 30, true, 0.6]], meio + 0.3);
          tl.fromTo(ja, { autoAlpha: 0, scale: 1.2 }, { autoAlpha: 1, scale: 1, duration: 0.25 }, fim - 0.1);
          V.sfx(fim - 0.1, "rise", -3);
        }
        hideCaps.push([c.t0, c.t1]);
      },
    };
    // tipos antigos do plano continuam funcionando
    const ALIAS = { manchete: "capa", texto: "capa", tela_cheia: "capa", lista: "checklist", comparacao: "colunas", destaque_fonte: "fonte", prova_fonte: "fonte", mostrar_imagem: "broll" };

    /* ---------- monta as cenas ---------- */
    validas.forEach((c, k) => {
      const tipo = ALIAS[c.tipo] || c.tipo;
      const fn = PECAS[tipo];
      if (!fn) { avisos.push(`tipo de cena desconhecido: ${c.tipo}`); return; }
      const tema = temaDe(c);
      trocarTema(tema, c.t0);
      const el = $(`<div class="cena t-${tema}"></div>`);
      cam.appendChild(el);
      tl.set(el, { autoAlpha: 0 }, 0);
      fn(el, c);
      if (tipo !== "broll") {
        entrar(el, c.t0, k);
        if (c.t1 < fimFala) sair(el, c.t1, k);
        else tl.to(el, { autoAlpha: 0, duration: 0.25 }, fimFala + 0.05);
        // empurrão lento de câmera dentro da cena
        tl.fromTo(el.querySelector(".palco") || el.firstElementChild || el, { scale: 1 }, { scale: 1.035, duration: Math.max(0.5, c.t1 - c.t0), ease: "sine.inOut", immediateRender: false }, c.t0 + 0.36);
      } else tl.set(el, { autoAlpha: 1 }, c.t0);
      if (k > 0) corte(c.t0, tipo === "broll" || ESTILOS[k % ESTILOS.length] === "lado" || c.tema !== validas[k - 1].tema);
    });
    trocarTema("escuro", fimFala + 0.1);

    /* ---------- legenda viva ---------- */
    const keys = new Set((P.palavrasChave || []).map(strip));
    const W = V.words, grupos = [];
    let g = [];
    W.forEach((w) => {
      const chars = g.reduce((n, x) => n + x.w.length + 1, 0) + w.w.length;
      if (g.length && (g.length >= 4 || chars > 24 || w.s - g[g.length - 1].e > 0.3)) { grupos.push(g); g = []; }
      g.push(w);
      if (/[.,!?;:]$/.test(w.w)) { grupos.push(g); g = []; }
    });
    if (g.length) grupos.push(g);
    grupos.forEach((G, gi) => {
      const el = leg.appendChild($(`<div class="grupo"></div>`));
      G.forEach((w, wi) => {
        const txt = w.w.replace(/[.,!?;:]+$/, "");
        const chave = keys.has(strip(txt));
        const sp = el.appendChild($(`<span class="w${chave ? " chave" : ""}"${wi < G.length - 1 ? ' style="margin-right:.27em"' : ""}>${esc(txt)}</span>`));
        tl.set(sp, { attr: { class: `w dito${chave ? " chave" : ""}` } }, w.s);
        if (chave) tl.fromTo(sp, { scale: 1 }, { scale: 1.12, duration: 0.12, yoyo: true, repeat: 1, immediateRender: false }, w.s);
      });
      const a = G[0].s, prox = grupos[gi + 1];
      const b = prox ? Math.min(prox[0].s, G[G.length - 1].e + 0.6) : G[G.length - 1].e + 0.4;
      tl.set(el, { autoAlpha: 0 }, 0);
      tl.fromTo(el, { autoAlpha: 0, y: 16, scale: 0.94 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.14, ease: "back.out(2)", immediateRender: false }, a);
      tl.set(el, { autoAlpha: 0 }, b);
    });
    // esconde a legenda onde a tela já mostra a mesma fala
    hideCaps.sort((x, y) => x[0] - y[0]).forEach(([a, b]) => { tl.set(leg, { autoAlpha: 0 }, a); tl.set(leg, { autoAlpha: 1 }, b); });
    tl.set(leg, { autoAlpha: 0 }, fimFala + 0.1);

    /* ---------- tela final: só depois da última palavra ---------- */
    const m = P.marca || {};
    fimEl.innerHTML = `${m.logo ? `<img class="logo" src="${m.logo}">` : m.viti ? `<img class="logo" src="engine/brand/logo-fundo-escuro.png">` : `<div class="nomeEmp">${esc(m.nome || "")}</div>`}${m.fraseFinal ? `<div class="fr">${destacar(m.fraseFinal, m.destaqueFinal)}</div>` : ""}${m.handle ? `<div class="ru"></div><div class="hd">${esc(m.handle)}</div>` : ""}`;
    const tf = fimFala + 0.15;
    tl.fromTo(fimEl, { autoAlpha: 0, clipPath: "circle(0% at 50% 50%)" }, { autoAlpha: 1, clipPath: "circle(110% at 50% 50%)", duration: 0.55, ease: "power3.inOut" }, tf);
    Array.from(fimEl.children).forEach((ch, k) => tl.fromTo(ch, { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.4, ease: "expo.out" }, tf + 0.3 + k * 0.12));
    V.sfx(tf, "whoosh");
    V.sfx(tf + 0.35, "rise");

    /* texto que não cabe encolhe */
    document.querySelectorAll(".grande .ln, .contra .frase, .br-txt > div, .nv-cab .tt, .tile .lb, .lista .tx").forEach((el) => {
      const lim = el.parentElement.getBoundingClientRect().width || 920;
      const w = el.scrollWidth;
      if (w > lim + 2) { const fs = parseFloat(getComputedStyle(el).fontSize); el.style.fontSize = (fs * lim / w).toFixed(1) + "px"; }
    });

    /* ---------- B-roll em vídeo: troca o quadro antes de cada captura ---------- */
    V.antes = async (t) => {
      const espera = [];
      for (const q of quadros) {
        if (t < q.t0 - 0.05 || t > q.t1 + 0.05) continue;
        const i = Math.max(1, Math.min(q.n, 1 + Math.floor((t - q.t0) * q.fps)));
        const src = `${q.base}${String(i).padStart(4, "0")}.jpg`;
        if (q.img.getAttribute("src") !== src) { q.img.setAttribute("src", src); espera.push(q.img.decode().catch(() => {})); }
      }
      await Promise.all(espera);
    };
  }
})();
