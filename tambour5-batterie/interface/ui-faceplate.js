/* TAMBOUR·5 — écran FACEPLATE : 16 PADS, MATRICE, CLAVIER et ÉDITION à fenêtres
 * déplaçables/redimensionnables, DANS l'écran CRT du mode 4 PISTES.
 * Aucune surcouche au-dessus de la façade : tout est dans .p4e.
 * Licence : GPL-3.0 (voir CREDITS.md). */
const FACEPLATE = (() => {
  'use strict';
  const CLE = 'tambour5.faceplate.cadres', CLEM = 'tambour5.faceplate.mode';
  const UX = 686 / 20, UY = 666 / 20;
  const MODS = [
    { id: 'acid', n: '303' }, { id: 'bassline', n: 'BLN' },
    { id: 'sample', n: 'SAMPLES' }, { id: 'tts', n: 'TTS' },
  ];
  const DEF = [
    { m: 'acid', x: 1, y: 1, w: 16, h: 15 },
    { m: 'bassline', x: 18, y: 1, w: 16, h: 15 },
    { m: 'sample', x: 1, y: 17, w: 16, h: 15 },
    { m: 'tts', x: 18, y: 17, w: 16, h: 15 },
  ];
  const lireCadres = () => {
    try {
      const d = JSON.parse(localStorage.getItem(CLE) || '[]');
      if (Array.isArray(d) && d.length === 4 && d.every((c) => c && c.m && MODS.some((m) => m.id === c.m))) {
        return d.map((c) => ({ m: c.m, x: +c.x || 0, y: +c.y || 0, w: Math.max(6, +c.w || 16), h: Math.max(6, +c.h || 15) }));
      }
    } catch (e) { /* rien */ }
    return DEF.map((c) => Object.assign({}, c));
  };
  let cadres = lireCadres();
  let mode = 'pads';
  try { const m = localStorage.getItem(CLEM); if (['pads', 'mat', 'keys', 'edit'].includes(m)) mode = m; } catch (e) { /* rien */ }
  let shell = null, bar = null, views = {}, box = null, btn = null, drag = null, lastPads = 0, edit = false, layers = null;

  const pct = (v, n) => (v / n * 100).toFixed(3) + '%';
  const apply = (el, c) => {
    el.style.left = pct(c.x, UX); el.style.top = pct(c.y, UY);
    el.style.width = pct(c.w, UX); el.style.height = pct(c.h, UY);
  };
  const save = () => { try { localStorage.setItem(CLE, JSON.stringify(cadres)); } catch (e) { /* plein */ } };
  const trackOf = (m) => {
    if (!window.TB || !TB.S || !TB.S.kit) return -1;
    for (let i = 0; i < 8; i++) if (TB.S.kit.v[i] && TB.S.kit.v[i].type === m) return i;
    return { acid: 2, bassline: 3, sample: 0, tts: 6 }[m] ?? -1;
  };
  const modName = (id) => (MODS.find((m) => m.id === id) || MODS[0]).n;

  // ---------- coquille dans l'écran .p4e ----------
  function creer() {
    const p4 = document.querySelector('.p4e'); if (!p4) return false;
    if (shell && shell.isConnected) return true;
    shell = document.createElement('div'); shell.className = 'fp-shell';
    bar = document.createElement('div'); bar.className = 'fp-modebar';
    [['pads', '16 PADS'], ['mat', 'MATRICE'], ['keys', 'CLAVIER'], ['edit', 'ÉDITION']].forEach(([id, n]) => {
      const b = document.createElement('button'); b.textContent = n; b.dataset.m = id;
      b.addEventListener('click', () => { mode = id; try { localStorage.setItem(CLEM, mode); } catch (e) {} update(); });
      bar.append(b);
    });
    views.pads = document.createElement('div'); views.pads.className = 'fp-view fp-pads';
    views.mat = document.createElement('div'); views.mat.className = 'fp-view fp-mat';
    views.keys = document.createElement('div'); views.keys.className = 'fp-view fp-kb';
    views.edit = document.createElement('div'); views.edit.className = 'fp-view fp-edition';
    box = document.createElement('div'); box.className = 'fp-cadres';
    cadres.forEach((c, k) => card(c, k));
    btn = document.createElement('button'); btn.className = 'fp-edit-btn'; btn.textContent = 'ÉDITER';
    btn.addEventListener('click', () => { edit = !edit; btn.textContent = edit ? 'TERMINER' : 'ÉDITER'; box.classList.toggle('fp-edit', edit); [...box.querySelectorAll('.fp-card')].forEach(paint); });
    views.edit.append(box, btn);
    shell.append(bar, views.pads, views.mat, views.keys, views.edit);
    p4.append(shell);
    buildPads(); buildMat(); buildKeys();
    return true;
  }

  // ---------- 16 pads ----------
  function buildPads() {
    views.pads.textContent = '';
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('button'); b.className = 'fp-pad'; b.textContent = String(i + 1);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); b.classList.add('on');
        try { TB.noteOn((typeof ST !== 'undefined' ? ST.sel : 0) | 0, 48 + i, .85); } catch (x) {}
        setTimeout(() => { b.classList.remove('on'); try { TB.noteOff((typeof ST !== 'undefined' ? ST.sel : 0) | 0, 48 + i); } catch (x) {} }, 180);
      });
      views.pads.append(b);
    }
    const l = document.createElement('div'); l.className = 'fp-view-lab'; l.textContent = '16 PADS · PISTE SÉLECTIONNÉE · NOTES 48–63';
    views.pads.append(l);
  }

  // ---------- matrice / séquenceur ----------
  function buildMat() {
    views.mat.textContent = '';
    const head = document.createElement('div'); head.className = 'fp-mat-head';
    head.append(document.createElement('span'));
    for (let k = 0; k < 16; k++) { const s = document.createElement('span'); s.textContent = k + 1; head.append(s); }
    const g = document.createElement('div'); g.className = 'fp-mat-grid';
    for (let i = 0; i < 8; i++) {
      const r = document.createElement('span'); r.className = 'fp-mat-row'; r.textContent = 'T' + (i + 1); g.append(r);
      for (let k = 0; k < 16; k++) {
        const c = document.createElement('button'); c.className = 'fp-mat-cell'; c.dataset.i = i; c.dataset.k = k;
        c.addEventListener('click', () => {
          try {
            const T = TB.S.pat.t[i]; const s = T.s[k]; if (!s) return;
            s.on = s.on ? 0 : 1; TB.commit(); updateMat();
          } catch (e) {}
        });
        g.append(c);
      }
    }
    views.mat.append(head, g);
    const l = document.createElement('div'); l.className = 'fp-view-lab'; l.textContent = 'MATRICE · 8 PISTES × 16 PAS · TOUCHER = ALLUMER / ÉTEINDRE';
    views.mat.append(l);
  }
  function updateMat() {
    const g = views.mat.querySelector('.fp-mat-grid'); if (!g) return;
    g.querySelectorAll('.fp-mat-cell').forEach((c) => {
      const i = +c.dataset.i, k = +c.dataset.k; let on = 0;
      try { const s = TB.S.pat.t[i].s[k]; on = s && s.on; } catch (e) {}
      c.classList.toggle('on', !!on);
    });
  }

  // ---------- clavier ----------
  const WHITE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
  const BLACK = [1, 3, 6, 8, 10, 13, 15, 18, 20, 22];
  function buildKeys() {
    views.keys.textContent = '';
    const kb = document.createElement('div'); kb.className = 'fp-keys';
    WHITE.forEach((n, j) => {
      const b = document.createElement('button'); b.className = 'fp-key w'; b.dataset.n = 48 + n;
      b.style.left = (j / WHITE.length * 100) + '%'; b.style.width = (100 / WHITE.length) + '%';
      const nm = ['C', 'D', 'E', 'F', 'G', 'A', 'B'][j % 7] + (3 + Math.floor(j / 7));
      b.innerHTML = '<span>' + nm + '</span>';
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(b, 48 + n, 1); });
      b.addEventListener('pointerup', () => release(b, 48 + n));
      b.addEventListener('pointercancel', () => release(b, 48 + n));
      kb.append(b);
    });
    BLACK.forEach((n) => {
      const j = WHITE.filter((w) => w < n).length;
      const b = document.createElement('button'); b.className = 'fp-key b'; b.dataset.n = 48 + n;
      b.style.left = 'calc(' + (j / WHITE.length * 100) + '% - ' + (100 / WHITE.length * .3) + '%)';
      b.style.width = (100 / WHITE.length * .6) + '%';
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(b, 48 + n, 1); });
      b.addEventListener('pointerup', () => release(b, 48 + n));
      b.addEventListener('pointercancel', () => release(b, 48 + n));
      kb.append(b);
    });
    views.keys.append(kb);
    const l = document.createElement('div'); l.className = 'fp-view-lab'; l.textContent = 'CLAVIER · 2 OCTAVES · PISTE SÉLECTIONNÉE';
    views.keys.append(l);
  }
  function press(el, n, v) {
    el.classList.add('on');
    try { TB.noteOn((typeof ST !== 'undefined' ? ST.sel : 0) | 0, n, v); } catch (e) {}
  }
  function release(el, n) {
    el.classList.remove('on');
    try { TB.noteOff((typeof ST !== 'undefined' ? ST.sel : 0) | 0, n); } catch (e) {}
  }

  // ---------- édition des quatre fenêtres ----------
  function card(c, k) {
    const el = document.createElement('div');
    el.className = 'fp-card';
    el.innerHTML = '<div class="fp-head"><span class="fp-n"></span><span class="fp-t"></span><button class="fp-swap" aria-label="Changer le module">⇄</button></div>' +
      '<div class="fp-body"><div class="fp-sub"><span class="fp-track"></span><span class="fp-type"></span></div>' +
      '<div class="fp-meter"><i></i></div><div class="fp-steps"></div><div class="fp-foot"></div></div>' +
      '<div class="fp-resize" aria-label="Redimensionner"></div>';
    const steps = el.querySelector('.fp-steps');
    for (let s = 0; s < 32; s++) { const d = document.createElement('i'); d.className = 'fp-step'; steps.append(d); }
    el._c = c; el._k = k; apply(el, c);
    const head = el.querySelector('.fp-head'), swap = el.querySelector('.fp-swap'), rz = el.querySelector('.fp-resize');
    swap.addEventListener('pointerdown', (e) => e.stopPropagation());
    swap.addEventListener('click', (e) => {
      e.stopPropagation(); const i = MODS.findIndex((m) => m.id === c.m);
      c.m = MODS[(i + 1) % MODS.length].id; save(); paint(el); update();
    });
    head.addEventListener('pointerdown', (e) => {
      if (!edit) { el._tap = true; return; }
      if (e.target === swap) return;
      e.preventDefault(); e.stopPropagation();
      const r = box.getBoundingClientRect();
      drag = { el, c, mode: 'move', x: e.clientX, y: e.clientY, x0: c.x, y0: c.y, w: r.width, h: r.height };
      try { head.setPointerCapture(e.pointerId); } catch (x) {}
    });
    el.addEventListener('pointerup', () => {
      if (!edit && el._tap) { el._tap = false; const i = trackOf(c.m); if (i >= 0 && typeof CTRL !== 'undefined') CTRL.fire('sel:' + i); }
      if (drag && drag.el === el) { drag = null; save(); }
    });
    el.addEventListener('pointercancel', () => { el._tap = false; drag = null; });
    rz.addEventListener('pointerdown', (e) => {
      if (!edit) return; e.preventDefault(); e.stopPropagation();
      const r = box.getBoundingClientRect();
      drag = { el, c, mode: 'size', x: e.clientX, y: e.clientY, w0: c.w, h0: c.h, w: r.width, h: r.height };
      try { rz.setPointerCapture(e.pointerId); } catch (x) {}
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.el !== el) return;
      const dx = (e.clientX - drag.x) / drag.w * UX, dy = (e.clientY - drag.y) / drag.h * UY;
      if (drag.mode === 'move') {
        c.x = Math.max(0, Math.min(UX - c.w, drag.x0 + dx)); c.y = Math.max(0, Math.min(UY - c.h, drag.y0 + dy));
      } else {
        c.w = Math.max(6, Math.min(UX - c.x, drag.w0 + dx)); c.h = Math.max(5, Math.min(UY - c.y, drag.h0 + dy));
      }
      c.x = Math.round(c.x); c.y = Math.round(c.y); c.w = Math.round(c.w); c.h = Math.round(c.h); apply(el, c);
    });
    box.append(el);
    return el;
  }
  function paint(el) {
    const c = el._c, i = trackOf(c.m), kv = i >= 0 && TB.S && TB.S.kit ? TB.S.kit.v[i] : null;
    el.querySelector('.fp-n').textContent = modName(c.m);
    el.querySelector('.fp-t').textContent = i >= 0 ? 'T' + (i + 1) : '—';
    el.querySelector('.fp-track').textContent = i >= 0 ? 'T' + (i + 1) + ' · ' + (TB.NAMES[i] || '') : 'AUCUNE PISTE';
    el.querySelector('.fp-type').textContent = kv ? String(kv.type || '').toUpperCase() : '';
    el.querySelector('.fp-foot').textContent = c.w + '×' + c.h + ' · ' + (edit ? 'GLISSER / REDIMENSIONNER' : 'TOUCHER POUR CHOISIR');
    el.classList.toggle('fp-edit', edit);
  }
  function updateFrames() {
    if (!box) return;
    box.querySelectorAll('.fp-card').forEach((el) => {
      const c = el._c, i = trackOf(c.m); paint(el);
      const st = el.querySelectorAll('.fp-step'), kv = i >= 0 && TB.S ? TB.S.pat.t[i] : null;
      for (let s = 0; s < 32; s++) st[s].classList.toggle('on', !!(kv && kv.s && kv.s[s] && kv.s[s].on));
      const lv = el.querySelector('.fp-meter i'); let db = -60;
      try { db = i >= 0 ? TB.level(i) : -60; } catch (e) {}
      lv.style.width = Math.max(0, Math.min(100, (db + 60) / 60 * 100)).toFixed(1) + '%';
    });
  }

  // ---------- boucle ----------
  function update() {
    if (!creer()) return;
    const on = document.documentElement.classList.contains('sk-faceplate') && typeof ST !== 'undefined' && ST.tab === 'pistes';
    const p4 = document.querySelector('.p4e'); if (p4) p4.classList.toggle('fp-p4', on);
    const app = document.getElementById('app');
    if (app && (!layers || !layers.isConnected)) {
      layers = document.createElement('div'); layers.className = 'fp-layers';
      ['l-reflets','l-bord'].forEach((c) => { const i = document.createElement('i'); i.className = c; layers.append(i); });
      app.append(layers);
    }
    if (layers) layers.classList.toggle('on', document.documentElement.classList.contains('sk-faceplate') && document.documentElement.classList.contains('p4'));
    if (!on) return;
    shell.classList.remove('fp-hidden');
    bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    for (const k in views) views[k].classList.toggle('fp-hidden', k !== mode);
    edit = mode === 'edit';
    if (btn) btn.style.display = 'none';
    if (mode === 'mat') updateMat();
    if (mode === 'edit') updateFrames();
  }
  function boot() { update(); setInterval(update, 250); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
  return { update, get mode() { return mode; }, get cadres() { return cadres; } };
})();
