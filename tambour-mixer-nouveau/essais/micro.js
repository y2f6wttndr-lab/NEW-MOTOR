#!/usr/bin/env node
/* Essai micro simulé : Chrome avec --use-file-for-fake-audio-capture=melodie.wav
 * (port 9223). Vérifie FREDONNE (transcription) et l'enregistrement du sampler. */
'use strict';
const BASE = 'http://127.0.0.1:9223';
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

  await ev('document.querySelector("[data-module=fredonne]").click()');
  await attendre(300);
  // durée 4 s, compte 4 temps
  await ev('document.querySelector("#fred-duree .fleche[data-dir=\\"-1\\"]").click()');
  await attendre(100);
  ok(((await ev('document.querySelector("#fred-duree .sel-valeur").textContent')) || '').indexOf('MESURE') >= 0, 'durée réglée en mesures');
  await ev('document.getElementById("fred-micro").click()');
  await attendre(7500);
  const notes = await ev('FREDONNE.result ? FREDONNE.result.notes.length : -1');
  ok(notes > 0, 'FREDONNE transcrit la mélodie (' + notes + ' notes)');
  ok((await ev('document.querySelectorAll("#fred-liste .fred-note").length')) > 0, 'liste des notes affichée');
  ok((await ev('document.getElementById("fred-infos").textContent')).length > 10, 'informations de prise');
  await ev('document.getElementById("fred-vers-motif").click()');
  await attendre(200);
  ok(await ev('APP.etat.motif.pistes[APP.pisteActive].pas.some(p => p.on)'), 'FREDONNE écrit dans le séquenceur');

  // sampler : enregistrement micro → pad
  await ev('document.querySelector("[data-module=sampler]").click()');
  await attendre(300);
  const avant = await ev('SAMPLER.etat().charges');
  await ev('document.getElementById("smp-record").click()');
  await attendre(1400);
  await ev('document.getElementById("smp-record").click()');
  await attendre(900);
  const apres = await ev('SAMPLER.etat().charges');
  ok(apres > avant, 'enregistrement micro → sampler (' + avant + ' → ' + apres + ')');

  const err = await ev('window.__ERREURS__ || []');
  ok(err.length === 0, 'aucune erreur JavaScript');
  console.log('\n' + n + ' essais micro réussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
})().catch((e) => { console.error(e.message || e); process.exit(1); });
