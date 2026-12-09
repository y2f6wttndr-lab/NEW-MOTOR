#!/usr/bin/env node
/* Essai PAROLE/TTS : module tts d'origine, 8 pistes, AZERTY, voix gardée,
 * écoute et rendu de la phrase sur le pad du sampler. Chrome 9222 + serveur 8099. */
'use strict';
const BASE = 'http://127.0.0.1:9222';
const URL = process.env.TB_URL || 'http://127.0.0.1:8099/index.html';

(async () => {
  const cible = await fetch(BASE + '/json/new?' + encodeURIComponent(URL), { method: 'PUT' }).then((r) => r.json());
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  let id = 0; const att = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && att.has(m.id)) { att.get(m.id)(m); att.delete(m.id); } });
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
  await attendre(3000);

  let n = 0;
  const ok = (c, t) => { n++; if (!c) throw new Error('ECHEC : ' + t); console.log('  OK ' + t); };

  await ev('document.querySelector("[data-module=parole]").click()');
  await attendre(350);
  ok(await ev('typeof TB_MODULES === "object" && !!TB_MODULES.tts'), 'module-tts.js chargé');
  ok((await ev('document.querySelectorAll("#tts-pistes .petit").length')) === 8, 'sélecteur de piste T1–T8');
  ok((await ev('document.querySelectorAll("#tts-azerty .tts-rang button").length')) > 20, 'clavier AZERTY');

  await ev('document.querySelectorAll("#tts-pistes .petit")[7].click()');
  await attendre(300);
  ok((await ev('APP.pisteActive')) === 7, 'piste 8 choisie');
  const avantTexte = await ev('APP.etat.pistes[7].tts.text || ""');
  await ev('document.querySelectorAll("#tts-azerty .tts-rang button")[0].click()');
  await attendre(150);
  ok((await ev('APP.etat.pistes[7].tts.text')) === avantTexte + 'a', 'lettre écrite dans le texte');

  await ev('document.querySelector("#tts-voix .petit.fort").click()');
  await attendre(250);
  ok((await ev('Object.keys(JSON.parse(localStorage.getItem("tambour.mixer.parole.voix")||"{}")).length')) >= 1, 'voix gardée');

  await ev('document.getElementById("tts-piste").click()');
  await attendre(700);
  ok((await ev('APP.etat.pistes[7].instrument')) === 'tts', 'piste 8 en TTS');
  await ev('document.getElementById("tts-dire").click()');
  await attendre(500);
  ok((await ev('window.__ERREURS__ || []')).length === 0, 'écoute TTS sans erreur');

  const avant = await ev('SAMPLER.etat().charges');
  await ev('document.getElementById("tts-pad").click()');
  await attendre(3500);
  const apres = await ev('SAMPLER.etat().charges');
  ok(apres >= avant && apres >= 1, 'phrase rendue sur le pad (' + avant + ' → ' + apres + ')');
  ok((await ev('window.__ERREURS__ || []')).length === 0, 'aucune erreur JavaScript');
  console.log('\n' + n + ' essais TTS réussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
})().catch((e) => { console.error(e.message || e); process.exit(1); });
