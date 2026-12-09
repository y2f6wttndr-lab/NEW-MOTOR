#!/usr/bin/env node
/* Essai navigateur via le protocole DevTools (Chrome headless).
 *   node essais/navigateur.js
 * Suppose Chrome lance avec --remote-debugging-port=9222 et le serveur sur 8099.
 * TB_URL permet de tester le fichier unique :
 *   TB_URL=http://127.0.0.1:8099/tambour-mixer-nouveau.html node essais/navigateur.js
 */
'use strict';

const BASE = 'http://127.0.0.1:9222';
const URL = process.env.TB_URL || 'http://127.0.0.1:8099/index.html';

async function principal() {
  const cible = await fetch(BASE + '/json/new?' + encodeURIComponent(URL), { method: 'PUT' }).then((r) => r.json());
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  let id = 0;
  const attente = new Map();
  const erreurs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && attente.has(m.id)) { attente.get(m.id)(m); attente.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') erreurs.push('EXCEPTION ' + JSON.stringify(m.params.exceptionDetails).slice(0, 500));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') erreurs.push('LOG ' + m.params.entry.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') erreurs.push('CONSOLE ' + JSON.stringify(m.params.args.map((a) => a.value)).slice(0, 500));
  });
  await new Promise((r) => ws.addEventListener('open', r));
  const envoyer = (method, params) => new Promise((r) => { const i = ++id; attente.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  await envoyer('Runtime.enable');
  await envoyer('Log.enable');
  await envoyer('Page.enable');

  const evalJS = async (expr) => {
    const r = await envoyer('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

  for (let k = 0; k < 40; k++) {
    if (await evalJS('document.readyState') === 'complete') break;
    await attendre(150);
  }
  await attendre(1200);
  for (let k = 0; k < 60; k++) {
    const t = await evalJS('document.getElementById("statut").textContent');
    if (t && t.indexOf('moteur audio') >= 0) break;
    await attendre(250);
  }

  let n = 0;
  const ok = (c, t) => { n++; if (!c) throw new Error('ECHEC : ' + t); console.log('  OK ' + t); };

  ok((await evalJS('document.getElementById("statut").textContent')).indexOf('moteur audio') >= 0, 'moteur audio pret');
  ok(await evalJS('!!window.TB_AUDIO && !!window.APP && !!window.SAMPLER && !!window.FREDONNE && !!window.TTS'), 'modules charges');
  ok((await evalJS('window.__ERREURS__ || []')).length === 0, 'aucune erreur au demarrage');

  await evalJS('document.querySelector("[data-module=sampler]").click()');
  await attendre(250);
  ok(await evalJS('document.getElementById("page-sampler").classList.contains("actif")'), 'panneau SAMPLER ouvert');
  ok((await evalJS('document.querySelectorAll("#smp-pads .smp-pad").length')) === 16, '16 pads dessines');
  ok(await evalJS('document.getElementById("atelier").classList.contains("module-ouvert")'), 'mode module plein ecran');

  const pose = await evalJS(`(() => {
    const b = APP.ctx.createBuffer(1, APP.ctx.sampleRate, APP.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin(2 * Math.PI * 220 * i / APP.ctx.sampleRate) * 0.4;
    return SAMPLER.poserBuffer(0, b);
  })()`);
  ok(pose === true, 'buffer de test pose sur le pad A1');
  ok((await evalJS('SAMPLER.etat().charges')) === 1, 'un pad charge');

  ok(await evalJS('APP.etat.pistes[APP.pisteActive].instrument = "sampler"; APP.moteur && true'), 'piste active prete');
  const joue = await evalJS('SAMPLER.jouer(APP.pisteActive, 36, 1, APP.ctx.currentTime)');
  ok(joue === true, 'lecture du pad');
  await attendre(120);
  ok((await evalJS('SAMPLER.etat().actifs')) >= 1, 'voix active');
  await evalJS('SAMPLER.stop()');

  await evalJS('document.getElementById("smp-decouper").click()');
  await attendre(100);
  ok((await evalJS('SAMPLER.etat().charges')) >= 16, 'decoupe en 16 tranches');

  await evalJS('document.querySelector("[data-module=parole]").click()');
  await attendre(250);
  ok(await evalJS('document.getElementById("page-parole").classList.contains("actif")'), 'panneau PAROLE ouvert');
  await evalJS('document.getElementById("tts-piste").click()');
  await attendre(600);
  ok(await evalJS('APP.etat.pistes[APP.pisteActive].instrument === "tts"'), 'piste active en TTS');
  ok(await evalJS('!!(APP.sourcePiste(APP.pisteActive) && APP.sourcePiste(APP.pisteActive).noteOn)'), 'source TTS branchee');
  await evalJS('document.getElementById("tts-dire").click()');
  await attendre(350);
  ok((await evalJS('window.__ERREURS__ || []')).length === 0, 'TTS DIRE sans erreur');

  await evalJS('document.querySelector("[data-module=sampler]").click()');
  await attendre(250);
  await evalJS('document.getElementById("smp-jouer-piste").click()');
  await attendre(400);
  ok(await evalJS('APP.etat.pistes[APP.pisteActive].instrument === "sampler"'), 'piste active en sampler');
  await evalJS('document.getElementById("smp-vers-motif").click()');
  await attendre(150);
  ok(await evalJS('APP.etat.motif.pistes[APP.pisteActive].pas[0].on === 1'), 'VERS LE MOTIF ecrit le pas 0');

  await evalJS('document.querySelector("[data-module=fredonne]").click()');
  await attendre(250);
  ok(await evalJS('document.getElementById("page-fredonne").classList.contains("actif")'), 'panneau FREDONNE ouvert');
  ok((await evalJS('document.querySelectorAll("#fred-liste .fred-note").length')) === 0, 'liste vide au depart');

  await evalJS('document.getElementById("module-fermer").click()');
  await attendre(150);
  ok(!(await evalJS('document.getElementById("atelier").classList.contains("module-ouvert")')), 'retour au mixeur');

  await evalJS('APP.etat.motif.pistes[0].pas[0].on = 0; APP.majSequence()');
  await evalJS('document.querySelector(".seq-ligne .pas").click()');
  ok(await evalJS('document.querySelector(".seq-ligne .pas").classList.contains("on")'), 'pas allume');
  await evalJS('document.getElementById("btn-play").click()');
  await attendre(500);
  ok(await evalJS('APP.enMarche === true'), 'sequenceur en marche');
  await evalJS('document.getElementById("btn-stop").click()');

  const erreurs2 = await evalJS('window.__ERREURS__ || []');
  if (erreurs2.length) console.log('ERREURS PAGE', JSON.stringify(erreurs2));
  ok(erreurs2.length === 0, 'aucune erreur JavaScript apres les gestes');
  if (erreurs.length) console.log('\nJournaux navigateur :\n' + erreurs.join('\n'));
  console.log('\n' + n + ' essais navigateur reussis.');
  ws.close();
  await fetch(BASE + '/json/close/' + cible.id).catch(() => {});
}

principal().catch((e) => { console.error(e.message || e); process.exit(1); });

