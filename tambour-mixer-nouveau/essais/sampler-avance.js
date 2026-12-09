#!/usr/bin/env node
/* Essai du sampler d'origine : zones avancées, ping-pong, fondu, groupe, decay,
 * sortie MIDI de pad, outils (normaliser, racine auto, recadrer) et découpe.
 * Chrome headless 9222 + serveur 8099. */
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
  const env = (method, params) => new Promise((r) => { const i = ++id; att.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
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
  const ok = (c, t) => { n++; if (!c) throw new Error('ECHEC : ' + t); console.log('  OK ' + t); };

  await ev('document.querySelector("[data-module=sampler]").click()');
  await attendre(300);
  ok(await ev('typeof SMP === "object" && !!SMP.player'), 'module-echantillons.js chargé');
  ok(await ev('typeof SMP.sortie === "function"'), 'sortie MIDI de pad branchée');

  await ev(`(() => {
    const c = APP.ctx, b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 220 * i / c.sampleRate) * 0.5;
    return SAMPLER.poserBuffer(0, b);
  })()`);
  await attendre(800);
  ok(await ev('SAMPLER.etat().charges > 0'), 'son posé sur le pad A1');

  // zones avancées
  await ev(`(() => {
    const p = APP.etat.sampler.pads[0];
    p.mode = 2; p.pp = 1; p.xf = 0.1; p.grp = 1; p.dk = 0.2; p.atk = 0.01; p.rel = 0.2; p.cut = 0.5; p.mo = 0;
    SAMPLER.sauver();
    return true;
  })()`);
  await attendre(800);
  ok(await ev('SAMPLER.jouer(APP.pisteActive, 36, 1, APP.ctx.currentTime)'), 'lecture par le moteur d’origine');
  await attendre(250);
  const audit = await ev('JSON.stringify(SMP.audit)');
  const a = JSON.parse(audit);
  ok(a.voix >= 1, 'voix du moteur d’origine (' + audit + ')');
  ok(a.boucles >= 1, 'boucle ping-pong / fondu préparée');
  await ev('SAMPLER.stop()');

  // pad MIDI : muet, mais SMP.sortie existe
  await ev(`(() => { const p = APP.etat.sampler.pads[0]; p.mo = 1; SAMPLER.sauver(); return true; })()`);
  await attendre(600);
  await ev('SAMPLER.jouer(APP.pisteActive, 36, 1, APP.ctx.currentTime)');
  await attendre(200);
  await ev(`(() => { const p = APP.etat.sampler.pads[0]; p.mo = 0; SAMPLER.sauver(); SAMPLER.stop(); return true; })()`);

  // outils
  await ev('document.getElementById("smp-normaliser").click()');
  await ev('document.getElementById("smp-racine").click()');
  await ev('document.getElementById("smp-recadrer").click()');
  await attendre(1200);
  ok((await ev('window.__ERREURS__ || []')).length === 0, 'outils normaliser / racine auto / recadrer sans erreur');

  // découpe (16 tranches, moteur d’origine)
  await ev('document.getElementById("smp-decouper").click()');
  await attendre(1200);
  const zones = await ev('SMP.get(SMP.list().find(b => b.name === "MIXEUR A").id).zones.filter(z => z.smp >= 0).length');
  ok(zones >= 16, 'découpe d’origine : ' + zones + ' zones pleines');

  ok((await ev('window.__ERREURS__ || []')).length === 0, 'aucune erreur JavaScript');
  console.log('\n' + n + ' essais sampler avancé réussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
})().catch((e) => { console.error(e.message || e); process.exit(1); });
