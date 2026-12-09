#!/usr/bin/env node
/* Essai audio réel : mesure la sortie master (ScriptProcessor) pendant un pad,
 * une phrase TTS et un coup de batterie. Chrome headless + serveur 8099. */
'use strict';
const BASE = 'http://127.0.0.1:9222';
const URL = process.env.TB_URL || 'http://127.0.0.1:8099/index.html';

(async () => {
  const cible = await fetch(BASE + '/json/new?' + encodeURIComponent(URL), { method: 'PUT' }).then((r) => r.json());
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  let id = 0; const att = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && att.has(m.id)) { att.get(m.id)(m); att.delete(m.id); }
  });
  await new Promise((r) => ws.addEventListener('open', r));
  const env = (method, params) => new Promise((r) => { const i = ++id; att.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await env('Runtime.enable');
  const ev = async (expr) => {
    const r = await env('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 700));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let k = 0; k < 40; k++) { if (await ev('document.readyState') === 'complete') break; await attendre(150); }
  await attendre(2500);

  let n = 0;
  const ok = (c, t) => { n++; if (!c) throw new Error('ÉCHEC : ' + t); console.log('  ✓ ' + t); };

  // tap sur la sortie master : RMS réel
  await ev(`window.__mesurer = async (action, ms) => {
    const c = APP.ctx, p = c.createScriptProcessor(2048, 2, 2), g = c.createGain();
    g.gain.value = 0;
    APP.moteur.noeud('master.vu').sorties.out.connect(p); p.connect(g); g.connect(c.destination);
    let s2 = 0, n = 0, nan = 0;
    p.onaudioprocess = (e) => {
      const L = e.inputBuffer.getChannelData(0), R = e.inputBuffer.numberOfChannels > 1 ? e.inputBuffer.getChannelData(1) : L;
      for (let i = 0; i < L.length; i++) { const a = L[i], b = R[i]; if (a !== a || b !== b) nan++; s2 += a * a + b * b; n += 2; }
    };
    if (action) action();
    await new Promise((r) => setTimeout(r, ms));
    p.onaudioprocess = null;
    try { APP.moteur.noeud('master.vu').sorties.out.disconnect(p); } catch (e) {}
    try { p.disconnect(); g.disconnect(); } catch (e) {}
    return { rms: Math.sqrt(s2 / Math.max(1, n)), nan };
  }`);

  // 1. sampler
  await ev(`(() => {
    APP.setPisteActive(7);
    if (APP.etat.pistes[7].instrument !== 'sampler') APP.changerInstrument(7, 'sampler');
    const b = APP.ctx.createBuffer(1, APP.ctx.sampleRate / 2, APP.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 220 * i / APP.ctx.sampleRate) * 0.5;
    SAMPLER.poserBuffer(0, b);
    return true;
  })()`);
  await attendre(300);
  const rs = await ev('window.__mesurer(() => SAMPLER.jouer(7, 36, 1, APP.ctx.currentTime), 700)');
  ok(rs.rms > 0.002, 'sortie master : sampler (RMS ' + rs.rms.toFixed(4) + ')');
  ok(rs.nan === 0, 'sampler : aucun NaN');

  // 2. TTS
  await ev('APP.changerInstrument(7, "tts")');
  await attendre(300);
  const rt = await ev('window.__mesurer(() => document.getElementById("tts-dire").click(), 1100)');
  ok(rt.rms > 0.0005, 'sortie master : TTS (RMS ' + rt.rms.toFixed(4) + ')');
  ok(rt.nan === 0, 'TTS : aucun NaN');

  // 3. batterie
  await ev('APP.changerInstrument(7, "batterie")');
  await attendre(300);
  const rb = await ev('window.__mesurer(() => APP.sourcePiste(7).coup(36, 1, APP.ctx.currentTime), 600)');
  ok(rb.rms > 0.002, 'sortie master : batterie (RMS ' + rb.rms.toFixed(4) + ')');
  ok(rb.nan === 0, 'batterie : aucun NaN');

  const err = await ev('window.__ERREURS__ || []');
  ok(err.length === 0, 'aucune erreur JavaScript');
  console.log('\n' + n + ' essais audio réussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
})().catch((e) => { console.error(e.message || e); process.exit(1); });
