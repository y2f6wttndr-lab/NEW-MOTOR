#!/usr/bin/env node
/* Essai FREDONNE : rôles, piste, mesure, prise au micro simulé, correction des notes,
 * vélocité, boucle, annuler/rétablir. Chrome 9223 (micro factice) + serveur 8099. */
'use strict';
const BASE = 'http://127.0.0.1:9223';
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

  await ev('document.querySelector("[data-module=fredonne]").click()');
  await attendre(300);
  ok((await ev('document.querySelectorAll("#fred-piste .fleche").length')) === 2, 'sélecteur de piste présent');
  ok((await ev('document.querySelectorAll("#fred-racine .fleche").length')) === 2, 'sélecteur de racine présent');

  // rôle BASSE
  await ev('document.querySelector("#fred-mode .fleche[data-dir=\\"1\\"]").click()');
  await attendre(150);
  ok((await ev('document.querySelector("#fred-mode .sel-valeur").textContent')) === 'BASSE', 'rôle BASSE');

  // une mesure pour une prise courte
  await ev('document.querySelector("#fred-duree .fleche[data-dir=\\"-1\\"]").click()');
  await attendre(100);
  await ev('document.getElementById("fred-micro").click()');
  await attendre(6500);
  const notes = await ev('FREDONNE.result ? FREDONNE.result.notes.length : -1');
  ok(notes > 0, 'prise transcrite (' + notes + ' notes)');

  const p0 = await ev('FREDONNE.result.notes[0].p');
  await ev('document.querySelectorAll("#fred-liste .fred-note")[0].click()');
  await attendre(100);
  ok(((await ev('document.getElementById("fred-sel").textContent')) || '').indexOf('NOTE') === 0, 'note sélectionnée');
  await ev('document.getElementById("fred-plus").click()');
  await attendre(100);
  ok((await ev('FREDONNE.result.notes[0].p')) === p0 + 1, 'transposition +1');
  await ev('document.getElementById("fred-undo").click()');
  await attendre(100);
  ok((await ev('FREDONNE.result.notes[0].p')) === p0, 'annuler la correction');
  await ev('document.getElementById("fred-redo").click()');
  await attendre(100);
  ok((await ev('FREDONNE.result.notes[0].p')) === p0 + 1, 'rétablir la correction');

  // vélocité
  await ev('const v=document.getElementById("fred-vel"); v.value=30; v.dispatchEvent(new Event("input",{bubbles:true}))');
  await attendre(100);
  ok(Math.abs((await ev('FREDONNE.result.notes[0].v')) - 0.3) < 0.02, 'vélocité de la note');

  // boucle
  await ev('document.getElementById("fred-boucle").click()');
  ok(await ev('document.getElementById("fred-boucle").classList.contains("actif")'), 'boucle activée');
  await ev('document.getElementById("fred-boucle").click()');

  // suppression
  const avant = await ev('FREDONNE.result.notes.length');
  await ev('document.getElementById("fred-suppr").click()');
  await attendre(100);
  ok((await ev('FREDONNE.result.notes.length')) === avant - 1, 'supprimer une note');

  // export JSON (téléchargement sans erreur)
  await ev('document.getElementById("fred-json").click()');
  await attendre(300);
  ok((await ev('window.__ERREURS__ || []')).length === 0, 'export JSON sans erreur');
  console.log('\n' + n + ' essais FREDONNE réussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
})().catch((e) => { console.error(e.message || e); process.exit(1); });
