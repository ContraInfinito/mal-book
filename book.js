// The poem book: spin it while closed, tap to open, then read page by page.
(() => {
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  const stage = $("stage"), rig = $("rig"), book = $("book");
  const leavesEl = $("leaves"), measure = $("measure"), hint = $("hint");
  const prevBtn = $("prevBtn"), nextBtn = $("nextBtn"), closeBtn = $("closeBtn");

  // little friends that fill empty space after a poem ends (cycled in order)
  const DECOS = ["tophat", "waving", "laughing", "pillow", "hearts-wings"];
  const TURN_MS = 1000, FAST_MS = 650, STAGGER_MS = 110;
  const HEART = '<svg viewBox="0 0 24 24"><use href="#heart" class="pink"/></svg>';

  let state = "closed";     // closed | opening | open | closing
  let pos = 0;              // half-page position: spread = pos >> 1, side = pos & 1 (0 left, 1 right)
  let single = false;       // phone layout: one page at a time
  let leaves = [];          // leaf elements
  let turned = 0;           // how many leaves currently lie on the left
  let poems = [];
  let builtForWidth = 0;

  /* ───────────── content ───────────── */

  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s) => esc(s).replace(/\*(.+?)\*/g, "<em>$1</em>");

  function parsePoems(text) {
    const out = [];
    let poem = null, stanza = [];
    const endStanza = () => { if (poem && stanza.length) poem.stanzas.push(stanza); stanza = []; };
    for (const raw of text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (line.startsWith("# ")) {
        endStanza();
        poem = { title: line.slice(2).trim(), date: "", stanzas: [], page: 0 };
        out.push(poem);
      } else if (!poem) {
        continue;
      } else if (!poem.stanzas.length && !stanza.length && /^(date|fecha):/i.test(line)) {
        poem.date = line.replace(/^(date|fecha):\s*/i, "");
      } else if (!poem.stanzas.length && !stanza.length && /^(fondo|background):/i.test(line)) {
        poem.bg = line.replace(/^(fondo|background):\s*/i, "").toLowerCase().replace(/[^a-z-]/g, "");
      } else if (!poem.stanzas.length && !stanza.length && /^(forma|form):/i.test(line)) {
        poem.form = line.replace(/^(forma|form):\s*/i, "").toLowerCase();
      } else if (!line.trim()) {
        endStanza();
      } else {
        stanza.push(line.trim());
      }
    }
    endStanza();
    // Prose: paragraphs instead of verse lines. Said with "forma: prosa", or
    // noticed on its own: no verse line runs anywhere near 140 characters.
    for (const p of out) {
      const longLine = p.stanzas.some((st) => st.some((l) => l.length > 140));
      p.prose = /^pros/.test(p.form || "") || (!/^vers/.test(p.form || "") && longLine);
    }
    return out;
  }

  function paragraphs(text) {
    return text.trim().split(/\r?\n\s*\r?\n/)
      .map((p) => "<p>" + p.split(/\r?\n/).map(inline).join("<br>") + "</p>").join("");
  }

  async function load() {
    const bust = "?v=" + Date.now(); // always get the newest poems after an update
    const get = (f) => fetch(f + bust).then((r) => (r.ok ? r.text() : ""));
    const [poemText, dedicationText] = await Promise.all([get("content/poems.md"), get("content/dedication.md")]);
    poems = parsePoems(poemText);
    $("dedication").innerHTML = paragraphs(dedicationText);
    await document.fonts.ready;
    await loadIllustrations();
    build();
    fitCards();
  }

  // Shrink a card's text until it fits: first so its longest unwrapped line
  // fits across (the dedication keeps its line breaks), then down the card.
  // The size is stored as a ratio of the book width, so it stays right when
  // the book is resized.
  async function fitCards() {
    for (const card of document.querySelectorAll(".card")) {
      const img = card.querySelector("img");
      if (img) await img.decode().catch(() => {});
      const set = (f) => card.style.setProperty("--fit", f.toFixed(2));
      let fit = 1;
      set(fit);
      const lines = card.querySelector(".dedication-text");
      if (lines) {
        const cs = getComputedStyle(card);
        const avail = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        if (lines.offsetWidth > avail) {
          fit = Math.floor((avail / lines.offsetWidth) * 100) / 100;
          set(fit);
          // small text isn't an exact scale of big text, so confirm and nudge
          while (lines.offsetWidth > avail && fit > 0.3) set((fit -= 0.01));
        }
      }
      let shrunk = false;
      while (card.scrollHeight > card.clientHeight + 1 && fit > 0.3) {
        set((fit -= 0.04));
        shrunk = true;
      }
      if (shrunk) set(fit - 0.04); // a little breathing room
    }
  }

  /* ───────────── verse lines & illustrations ───────────── */

  // Verse lines should keep their shape, as printed poetry does. If a poem's
  // longest line is wider than the page, all of that poem's lines are set a
  // little smaller together (never below 86%), so no single line looks shrunk.
  // A line too long even at 86% simply wraps with a hanging indent.
  const MIN_VERSE = 0.86;
  function verseScale(poem, box) {
    const st = document.createElement("div");
    st.className = "stanza";
    st.style.whiteSpace = "nowrap";
    st.innerHTML = poem.stanzas.flat().map((l) => `<div class="ln">${inline(l)}</div>`).join("");
    box.append(st);
    const r = document.createRange();
    let widest = 0;
    for (const ln of st.children) {
      r.selectNodeContents(ln);
      widest = Math.max(widest, r.getBoundingClientRect().width);
    }
    const avail = box.clientWidth;
    st.remove();
    if (widest <= avail) return 1;
    const s = Math.floor((avail / widest) * 0.99 * 100) / 100; // a hair of slack for rounding
    return s >= MIN_VERSE ? s : 1;
  }

  // Page illustrations grow from the lower right corner. BG is the single
  // source for their placement: used for the inline style and the measuring.
  const BG = { width: 0.64, right: -0.17, bottom: -0.11, rotate: -22 };
  const BG_STYLE = `width:${BG.width * 100}%;right:${BG.right * 100}%;bottom:${BG.bottom * 100}%;transform:rotate(${BG.rotate}deg)`;
  const illustrations = {};

  async function loadIllustrations() {
    for (const name of new Set(poems.map((p) => p.bg).filter(Boolean))) {
      const im = new Image();
      im.src = `assets/${name}.svg`;
      await im.decode().catch(() => {});
      illustrations[name] = im;
    }
  }

  // Draw the illustration where it will sit on the page, find its leftmost
  // painted pixel on every row, then shrink it toward the corner just enough
  // that it clears every piece of text by a small margin.
  function fitIllustration(name, box) {
    const im = illustrations[name];
    if (!im || !im.naturalWidth) return 1;
    const page = box.parentElement;
    const pw = page.clientWidth, ph = page.clientHeight;
    const W = Math.round(pw), H = Math.round(ph);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const iw = BG.width * pw, ih = (iw * im.naturalHeight) / im.naturalWidth;
    const left = pw * (1 - BG.right) - iw, top = ph * (1 - BG.bottom) - ih;
    ctx.translate(left + iw / 2, top + ih / 2);
    ctx.rotate((BG.rotate * Math.PI) / 180);
    ctx.drawImage(im, -iw / 2, -ih / 2, iw, ih);
    const px = ctx.getImageData(0, 0, W, H).data;
    const minX = new Float32Array(H).fill(Infinity);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        if (px[(y * W + x) * 4 + 3] > 24) { minX[y] = x; break; }

    // where the words actually are (each line's own extent, not its box)
    const pr = page.getBoundingClientRect();
    const rects = [];
    const range = document.createRange();
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.textContent.trim()) continue;
      range.selectNodeContents(walk.currentNode);
      for (const r of range.getClientRects()) rects.push([r.top - pr.top, r.right - pr.left, r.bottom - pr.top]);
    }
    box.querySelectorAll("svg").forEach((s) => {
      const r = s.getBoundingClientRect();
      rects.push([r.top - pr.top, r.right - pr.left, r.bottom - pr.top]);
    });

    const m = pw * 0.02;
    // scaling by s about the page's bottom-right corner maps row y to ph-(ph-y)*s
    const hits = (s) => rects.some(([y0, x1, y1]) => {
      for (let yp = Math.max(0, Math.floor(y0 - m)); yp <= Math.min(H - 1, y1 + m); yp++) {
        const y = Math.round(ph - (ph - yp) / s);
        if (y < 0 || y >= H || minX[y] === Infinity) continue;
        if (pw - (pw - minX[y]) * s < x1 + m) return true;
      }
      return false;
    });
    if (!hits(1)) return 1;
    let lo = 0.5, hi = 1;
    if (hits(lo)) return lo;
    for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (hits(mid)) hi = mid; else lo = mid; }
    return lo;
  }

  /* ───────────── pagination ───────────── */
  // Text is poured into an invisible page of the exact same size; whenever it
  // overflows, the current page is saved and a fresh one started.

  function paginate() {
    measure.innerHTML = '<div class="page front"><div class="page-content"></div></div>';
    const box = measure.querySelector(".page-content");
    const pages = [];
    const fits = () => box.scrollHeight <= box.clientHeight + 1;
    let pageBg = null; // illustration behind the page being filled, if its poem asks for one
    const flush = (kind) => {
      const pg = { kind, html: box.innerHTML, bg: pageBg };
      if (pageBg) pg.bgScale = fitIllustration(pageBg, box);
      pages.push(pg);
      box.innerHTML = "";
      pageBg = null;
    };
    const el = (tag, cls, html = "") => {
      const e = document.createElement(tag);
      e.className = cls;
      e.innerHTML = html;
      return e;
    };

    // Prose flows word by word: a paragraph that runs off the page is cut after
    // the last word that fits and carries on at the top of the next page (with
    // no first-line indent there, so it reads as the same paragraph).
    const pourParagraph = (text, newPage) => {
      let words = text.split(/\s+/).filter(Boolean), cont = false;
      while (words.length) {
        const p = el("p", cont ? "pr cont" : "pr", inline(words.join(" ")));
        box.append(p);
        if (fits()) return;
        let lo = 0, hi = words.length - 1; // most words that still fit
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          p.innerHTML = inline(words.slice(0, mid).join(" "));
          if (fits()) lo = mid; else hi = mid - 1;
        }
        p.innerHTML = inline(words.slice(0, lo).join(" "));
        // a paragraph never starts with one lonely line at the foot of a page
        const lonely = lo === 0 || p.offsetHeight < parseFloat(getComputedStyle(p).lineHeight) * 1.5;
        if (lonely && box.children.length > 1) p.remove();
        else {
          if (lo === 0) { lo = 1; p.innerHTML = inline(words[0]); } // never drop a word
          words = words.slice(lo);
          cont = true;
        }
        newPage();
      }
    };

    // 1) contents, measured with placeholder numbers to learn how many pages it needs
    const tocEntry = (i, n) =>
      el("a", "toc-entry", `<span class="t">${inline(poems[i].title)}</span><span class="dots"></span><span class="n">${n}</span>`);
    const tocPages = [[]];
    box.append(el("h2", "toc-title", "índice"));
    if (!poems.length) box.append(el("p", "toc-empty", "el primer poema viene en camino…"));
    poems.forEach((_, i) => {
      const e = tocEntry(i, "00");
      box.append(e);
      if (!fits()) { e.remove(); box.innerHTML = ""; tocPages.push([]); box.append(e); }
      tocPages[tocPages.length - 1].push(i);
    });
    box.innerHTML = "";
    tocPages.forEach(() => pages.push(null)); // reserve slots, filled in at the end

    // 2) poems, flowing one after another
    let decoN = 0;
    const lastBottom = () => {
      const last = box.lastElementChild;
      return last ? last.offsetTop + last.offsetHeight : 0;
    };

    for (const poem of poems) {
      const title = el("div", "p-title-wrap",
        `<h2 class="p-title">${inline(poem.title)}</h2>` + (poem.date ? `<div class="p-date">${inline(poem.date)}</div>` : ""));
      box.append(title);
      // keep the title together with the first two lines of the piece
      const probe = poem.prose
        ? el("p", "pr", inline(poem.stanzas[0].join(" ").split(/\s+/).slice(0, 14).join(" ")))
        : el("div", "stanza", (poem.stanzas[0] || []).slice(0, 2).map((l) => `<div class="ln">${inline(l)}</div>`).join(""));
      box.append(probe);
      const fitsWithLines = fits();
      probe.remove();
      if (!fitsWithLines && box.children.length > 1) { title.remove(); flush("poem"); box.append(title); }
      poem.page = pages.length;
      if (poem.bg) pageBg = poem.bg;
      const newPage = () => { flush("poem"); if (poem.bg) pageBg = poem.bg; };

      if (poem.prose) for (const lines of poem.stanzas) pourParagraph(lines.join(" "), newPage);
      const scale = poem.prose ? 1 : verseScale(poem, box);
      for (const lines of poem.prose ? [] : poem.stanzas) {
        let st = el("div", "stanza");
        box.append(st);
        for (const line of lines) {
          const ln = el("div", "ln", inline(line));
          if (scale < 1) ln.style.fontSize = scale + "em";
          st.append(ln);
          if (fits()) continue;
          ln.remove();
          if (!st.children.length) st.remove();
          newPage();
          st = el("div", "stanza");
          box.append(st);
          st.append(ln);
        }
      }

      const end = el("div", "p-end", HEART);
      box.append(end);
      if (!fits()) end.remove();

      // a little friend in the leftover space, if there's a real gap
      const free = box.clientHeight - lastBottom();
      if (!poem.bg && free > box.clientHeight * 0.2) {
        const img = el("img", "deco");
        img.src = `assets/chars/${DECOS[decoN++ % DECOS.length]}.png`;
        img.alt = "";
        img.style.height = Math.min(free - 10, box.clientHeight * 0.36) + "px";
        box.append(img);
        if (!fits()) img.remove();
        else flush("poem"); // the friend closes the page; the next poem starts fresh
      }
    }
    if (box.children.length) flush("poem");

    // 3) now the real contents pages, with real page numbers
    tocPages.forEach((list, p) => {
      box.innerHTML = "";
      if (p === 0) box.append(el("h2", "toc-title", "índice"));
      if (!poems.length) box.append(el("p", "toc-empty", "el primer poema viene en camino…"));
      for (const i of list) {
        const e = tocEntry(i, poems[i].page + 1);
        e.dataset.goto = poems[i].page;
        box.append(e);
      }
      pages[p] = { kind: "toc", html: box.innerHTML };
    });

    if (pages.length % 2) pages.push({ kind: "blank", html: "" });
    measure.innerHTML = "";
    return pages;
  }

  function build() {
    const pages = paginate();
    leavesEl.innerHTML = "";
    leaves = [];
    const pageHTML = (pg, k, side) => {
      if (pg.kind === "blank")
        return `<div class="page ${side}"><img class="blank-deco" src="assets/chars/peeking.png" alt=""></div>`;
      const folio = pg.kind === "poem" ? `<div class="folio">${k + 1}</div>` : "";
      const bg = pg.bg
        ? `<div class="page-bg" style="--s:${pg.bgScale.toFixed(3)}"><img src="assets/${pg.bg}.svg" alt="" style="${BG_STYLE}"></div>`
        : "";
      return `<div class="page ${side}${pg.bg ? " has-bg" : ""}">${bg}<div class="page-content">${pg.html}</div>${folio}</div>`;
    };
    for (let i = 0; i < pages.length / 2; i++) {
      const leaf = document.createElement("div");
      leaf.className = "leaf";
      leaf.innerHTML = pageHTML(pages[2 * i], 2 * i, "front") + pageHTML(pages[2 * i + 1], 2 * i + 1, "back");
      leavesEl.append(leaf);
      leaves.push(leaf);
    }
    turned = 0;
    leaves.forEach((_, i) => setLeaf(i, false, 0));
    book.style.setProperty("--backz", `calc(var(--d) / 2 - var(--t) - ${1 + leaves.length * 0.35}px)`);
    builtForWidth = book.offsetWidth;
    updateControls();
  }

  /* ───────────── turning ───────────── */

  // Resting leaves: unturned ones stack downward on the right, turned ones
  // stack upward on the left (above the open cover), so later pages lie on top.
  const restZ = (i, isTurned) => isTurned
    ? `calc(var(--d) / 2 + ${0.8 + i * 0.35}px)`
    : `calc(var(--d) / 2 - var(--t) - ${0.4 + i * 0.35}px)`;

  function placeLeaf(i, angle) {
    const leaf = leaves[i];
    leaf._angle = angle;
    leaf.classList.toggle("is-turned", angle < -90);
    leaf.style.setProperty("--dur", "0ms");
    leaf.style.setProperty("--z", restZ(i, angle < -90));
    leaf.style.setProperty("--a", angle + "deg");
    refreshPiles();
  }

  // Only the top sheet of each pile is drawn. Resting sheets lie a fraction of
  // a pixel apart, and Chrome draws layers that close in page order, which put
  // the LAST page on top of the right-hand pile. The sheets underneath can't be
  // seen anyway (the page edges show the thickness). A moving sheet doesn't
  // count: its flipper stands in for it, so the page beneath shows through.
  function refreshPiles() {
    let left = -1, right = -1;
    leaves.forEach((leaf, i) => {
      if (leaf._cancel) return;
      if (leaf._angle < -90) left = i;
      else if (right < 0) right = i;
    });
    leaves.forEach((leaf, i) => leaf.classList.toggle("buried", i !== left && i !== right));
  }

  // While a page moves, the real leaf is hidden and a "flipper" takes its place:
  // the same two pages cut into STRIPS vertical strips, each hinged to the one
  // before it. Bending every hinge a little curves the whole sheet like paper.
  const STRIPS = 8;
  const MAX_BEND = 7;          // degrees per hinge
  const BEND_PER_SPEED = 0.017; // bend (deg) per deg/s of page speed

  function makeFlipper(i, key) {
    const leaf = leaves[i];
    const W = leaf.offsetWidth, sw = W / STRIPS;
    const fl = document.createElement("div");
    fl.className = "leaf flipper";
    const front = leaf.querySelector(".page.front").outerHTML;
    const back = leaf.querySelector(".page.back").outerHTML;
    let parent = fl;
    for (let k = 0; k < STRIPS; k++) {
      const strip = document.createElement("div");
      strip.className = "strip";
      strip.style.width = sw + 0.8 + "px"; // a hair of overlap hides seams
      strip.style.left = k ? sw + "px" : "0";
      strip.innerHTML =
        `<div class="sf"><div class="clip" style="left:${-k * sw}px;width:${W}px">${front}</div><i class="shade"></i></div>` +
        `<div class="sb"><div class="clip" style="left:${-(W - (k + 1) * sw)}px;width:${W}px">${back}</div><i class="shade"></i></div>`;
      parent.append(strip);
      parent = strip;
    }
    // Sheets settling almost flat together are drawn in page order too, so
    // insert each flipper where it should end up: a higher key lies on top.
    fl._key = key;
    const above = [...leavesEl.children].find((f) => f.classList.contains("flipper") && f._key > key);
    leavesEl.insertBefore(fl, above || null);
    return fl;
  }

  // path(p) gives the page angle for progress p (0..1); the bend follows speed,
  // so the free edge always trails behind the motion like real paper.
  function animateLeaf(i, path, dur, zLift) {
    const leaf = leaves[i];
    if (leaf._cancel) leaf._cancel();
    // landing on the left pile, later pages go on top; on the right, earlier ones
    const fl = makeFlipper(i, path(1) < -90 ? i : -i);
    fl.style.setProperty("--z", `calc(var(--d) / 2 + ${1.5 + zLift}px)`);
    leaf.style.visibility = "hidden";
    let start = null, prevA = path(0), prevT = null, raf, done = false;

    return new Promise((resolve) => {
      const finish = () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        fl.remove();
        leaf.style.visibility = "";
        leaf._cancel = null;
        placeLeaf(i, path(1));
        resolve();
      };
      leaf._cancel = finish;
      refreshPiles(); // uncover the sheet beneath this one
      const step = (now) => {
        if (start === null) { start = prevT = now; }
        const p = Math.min(1, (now - start) / dur);
        const a = path(p);
        const dt = Math.max(1, now - prevT) / 1000;
        const speed = (a - prevA) / dt;                 // deg per second
        const bend = clamp(-speed * BEND_PER_SPEED, -MAX_BEND, MAX_BEND) * Math.sin(Math.PI * p) ** 0.5;
        prevA = a; prevT = now;
        fl.style.setProperty("--a", a + "deg");
        fl.style.setProperty("--bend", bend + "deg");
        // darker as the sheet stands up, lighter as it lies flat
        fl.style.setProperty("--shade", (0.15 * Math.sin((Math.abs(a) * Math.PI) / 180)).toFixed(3));
        if (p < 1) raf = requestAnimationFrame(step); else finish();
      };
      raf = requestAnimationFrame(step);
    });
  }

  const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

  function setLeaf(i, isTurned, dur) {
    const to = isTurned ? -180 : 0;
    if (!dur) { placeLeaf(i, to); return; }
    const from = leaves[i]._angle ?? 0;
    const lift = isTurned ? i * 0.4 : (leaves.length - i) * 0.4;
    animateLeaf(i, (p) => from + (to - from) * easeInOut(p), dur, lift);
  }

  function turnTo(n, fast) {
    const dur = fast ? FAST_MS : TURN_MS;
    let step = 0;
    while (turned < n) { const i = turned++; setTimeout(() => setLeaf(i, true, dur), step++ * STAGGER_MS); }
    while (turned > n) { const i = --turned; setTimeout(() => setLeaf(i, false, dur), step++ * STAGGER_MS); }
    return step ? (step - 1) * STAGGER_MS + dur : 0;
  }

  // Opening flourish: the top pages get pulled up by the cover, flutter, and
  // fall back to the right, so the book settles open on the first spread.
  const FAN = [
    { delay: 260, peak: 132, dur: 1500 },
    { delay: 360, peak: 96,  dur: 1350 },
    { delay: 450, peak: 62,  dur: 1200 },
  ];
  function fanPages() {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return 0;
    let end = 0;
    FAN.slice(0, leaves.length).forEach(({ delay, peak, dur }, i) => {
      // rise quickly with the cover, then fall back with a small settle at the end
      const path = (p) => {
        if (p < 0.38) return -peak * Math.sin((p / 0.38) * Math.PI / 2);
        const q = (p - 0.38) / 0.62;
        const fall = Math.cos(q * Math.PI / 2) ** 1.6;               // 1 -> 0
        const settle = Math.sin(q * Math.PI * 2.2) * (1 - q) * 0.06;  // tiny bounce
        return -peak * Math.max(0, fall) - peak * settle * (q > 0.75 ? 1 : 0);
      };
      setTimeout(() => animateLeaf(i, path, dur, (leaves.length - i) * 0.4), delay);
      end = Math.max(end, delay + dur);
    });
    return end;
  }

  const maxPos = () => (single ? 2 * leaves.length + 1 : 2 * leaves.length);

  function setPos(p, fast) {
    p = Math.max(0, Math.min(maxPos(), p));
    if (!single) p &= ~1;
    pos = p;
    const t = turnTo(p >> 1, fast);
    layout();
    updateControls();
    return t;
  }

  const next = () => state === "open" && setPos(pos + (single ? 1 : 2));
  const prev = () => state === "open" && setPos(pos - (single ? 1 : 2));

  // page k is the front of leaf k/2 (right side) or the back of leaf (k-1)/2 (left side)
  function goToPage(k) {
    const spread = (k >> 1) + (k & 1);
    setPos(2 * spread + (k & 1 ? 0 : 1), true);
  }

  /* ───────────── layout: where the book sits on screen ───────────── */

  function layout() {
    const W = innerWidth, H = innerHeight;
    const w = book.offsetWidth, h = book.offsetHeight;
    const wasSingle = single;
    single = W < 720 || W < H;
    if (wasSingle && !single) pos &= ~1;
    body.classList.toggle("single", single);

    let s = 1, tx = 0;
    if (body.classList.contains("open") && !body.classList.contains("closing")) {
      // c = which point of the spread to centre: the spine, or one page
      let c = 0;
      if (single) {
        s = Math.min((0.94 * W) / w, (0.78 * H) / h);
        c = pos & 1 ? w / 2 : -w / 2;
      } else {
        s = Math.min((0.86 * W) / (2 * w), (0.76 * H) / h);
      }
      tx = s * (w / 2 - c);
    }
    rig.style.setProperty("--s", s);
    rig.style.setProperty("--tx", tx + "px");
  }

  function updateControls() {
    prevBtn.disabled = pos <= 0;
    nextBtn.disabled = pos >= maxPos();
  }

  function setHint() {
    hint.innerHTML = "arrastra para girar &middot; toca para abrir";
  }

  /* ───────────── open / close ───────────── */

  function open() {
    if (state !== "closed") return;
    state = "opening"; // the frame loop turns the book to face front, then calls reveal()
  }

  function reveal() {
    body.classList.add("show-pages", "open");
    pos = 0;
    layout();
    const fanEnd = fanPages();
    setTimeout(() => { state = "open"; updateControls(); }, Math.max(1400, fanEnd + 50));
  }

  function close() {
    if (state !== "open") return;
    state = "closing";
    const t = setPos(0, true);
    setTimeout(() => {
      body.classList.add("closing");
      layout();
      body.classList.remove("open");
      setTimeout(() => {
        body.classList.remove("closing", "show-pages");
        state = "closed";
        idleSince = performance.now();
      }, 1500);
    }, t + 100);
  }

  /* ───────────── input ───────────── */

  const rest = { x: -8, y: -24 };
  let rx = rest.x, ry = rest.y, vx = 0, vy = 0;
  let dragging = false, last = null, down = null, idleSince = performance.now();

  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".controls")) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), target: e.target };
    last = { x: e.clientX, y: e.clientY };
    if (state === "closed") {
      dragging = true;
      vx = vy = 0;
      stage.setPointerCapture(e.pointerId);
      stage.classList.add("dragging");
    }
  });

  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    vy = dx * 0.45;
    vx = -dy * 0.3;
    ry += vy;
    rx = clamp(rx + vx, -40, 40);
  });

  stage.addEventListener("pointerup", (e) => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    const isTap = Math.hypot(dx, dy) < 8 && performance.now() - down.t < 500;
    if (dragging) {
      dragging = false;
      idleSince = performance.now();
      stage.classList.remove("dragging");
    }
    if (state === "closed" && isTap && down.target.closest("#book")) open();
    else if (state === "open") {
      const link = down.target.closest("[data-goto]");
      if (isTap && link) goToPage(+link.dataset.goto);
      else if (isTap) (e.clientX > innerWidth / 2 ? next : prev)();
      else if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? next : prev)();
    }
    down = null;
  });

  stage.addEventListener("pointercancel", () => {
    dragging = false;
    down = null;
    stage.classList.remove("dragging");
  });

  prevBtn.addEventListener("click", prev);
  nextBtn.addEventListener("click", next);
  closeBtn.addEventListener("click", close);

  addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === "Escape") close();
    else if ((e.key === "Enter" || e.key === " ") && state === "closed") open();
  });

  let resizeTimer;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // pages scale with the book, so only re-flow while closed
      if (state === "closed" && book.offsetWidth !== builtForWidth) build();
      layout();
      updateControls();
    }, 150);
  });

  /* ───────────── animation loop ───────────── */

  // All easing is scaled by elapsed time, so the motion is the same speed on a
  // 60 Hz laptop, a 120 Hz phone, or a throttled background tab.
  let lastT = performance.now();
  const ease = (rate, f) => 1 - Math.pow(1 - rate, f); // per-60fps-frame rate -> this frame

  function frame(t) {
    const f = Math.min(t - lastT, 250) / (1000 / 60); // frames' worth of time since last call
    lastT = t;
    if (state === "closed") {
      if (!dragging) {
        vx *= Math.pow(0.92, f); vy *= Math.pow(0.94, f);
        ry += vy * f; rx = clamp(rx + vx * f, -40, 40);
        if (t - idleSince > 1800 && Math.abs(vy) < 0.05) {
          const sway = Math.sin(t / 2200) * 10;
          rx += (rest.x - rx) * ease(0.02, f);
          ry += (nearest(ry, rest.y + sway) - ry) * ease(0.015, f);
        }
      }
    } else {
      // opened: turn to face her and hold still
      const ty = nearest(ry, 0);
      rx += (0 - rx) * ease(0.12, f);
      ry += (ty - ry) * ease(0.12, f);
      if (state === "opening" && Math.abs(rx) < 0.6 && Math.abs(ry - ty) < 0.6) {
        rx = 0; ry = ty;
        state = "revealing";
        reveal();
      }
    }
    book.style.setProperty("--rx", rx + "deg");
    book.style.setProperty("--ry", ry + "deg");
    const facing = ((ry % 360) + 540) % 360 - 180;
    book.style.setProperty("--sheen", 50 + facing * 0.9 + "%");
    requestAnimationFrame(frame);
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // the equivalent of `target` closest to `current`, so it never unwinds full turns
  function nearest(current, target) { return target + Math.round((current - target) / 360) * 360; }

  setHint();
  layout();
  load();
  requestAnimationFrame(frame);
})();
