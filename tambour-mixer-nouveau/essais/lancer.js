#!/usr/bin/env node
/* Essais sans navigateur : logique pure, sampler (données), FREDONNE (transcription). */
'use strict';
const assert = require('assert');
const L = require('../interface/logique.js');
const FM = require('../moteur/fredonne-midi.js');

let n = 0;
function ok(cond, texte) { n++; assert.ok(cond, texte); console.log('  ✓ ' + texte); }

console.log('logique');
const e = L.etatParDefaut();
ok(e.pistes.length === 8, '8 pistes');
ok(e.pistes.some((p) => p.instrument === 'sampler'), 'le sampler est un instrument');
ok(!!L.INSTRUMENTS.tts && L.INSTRUMENTS.tts.brique === 'source.module', 'la parole est un module');
ok(e.sampler.pads.length === 64, '64 pads');
ok(e.sampler.pads.every((p) => p.racine >= 36 && p.racine <= 99), 'racines de pad');
ok(!!e.pistes[0].tts && e.pistes[0].tts.phrase === L.TTS_DEFAUT.phrase, 'réglages TTS par piste');
const s = L.normaliserSampler({ bank: 9, sel: 42, pads: [] });
ok(s.bank === 3 && s.sel === 15 && s.pads.length === 64, 'normalisation du sampler');
ok(s.pads[3].end === 1 && s.pads[3].mode === 0, 'pad par défaut complet');
const seq = new L.Sequenceur(e.motif);
const evs = seq.evenements(0, 1, 0.125, e);
ok(evs.length > 0 && evs.every((x) => x.temps >= 1), 'le séquenceur rend des événements datés');
const clavier = L.clavier(4, 3);
ok(clavier.length === 36 && clavier[0].midi === 60, 'clavier 3 octaves depuis C4');
const m = L.capturer(e), e2 = JSON.parse(JSON.stringify(e));
L.appliquerMorph(e2, m, m, 0.5);
ok(Math.abs(e2.maitre.volume - e.maitre.volume) < 1e-9, 'morphing à mi-chemin');

console.log('fredonne');
const sr = 44100;
const mono = new Float32Array(sr * 2);
for (let i = 0; i < sr; i++) mono[i] = Math.sin(2 * Math.PI * 440 * i / sr) * 0.6;
for (let i = 0; i < sr; i++) mono[sr + i] = Math.sin(2 * Math.PI * 523.251 * i / sr) * 0.6;
const r = FM.transcribe(mono, sr, { grid: 0, minD: 0.1 });
ok(r.notes.length >= 2, 'deux notes transcrites (' + r.notes.length + ')');
ok(Math.abs(r.notes[0].p - 69) <= 1, 'première note proche de LA4 (' + r.notes[0].p + ')');
ok(Math.abs(r.notes[r.notes.length - 1].p - 72) <= 1, 'dernière note proche de DO5 (' + r.notes[r.notes.length - 1].p + ')');
const mid = FM.encodeMidi(r.notes, 120);
ok(mid.length > 30 && mid[0] === 0x4d && mid[1] === 0x54, 'fichier .mid (SMF)');
ok(FM.niveau(mono).crete > 0.5, 'niveau de la prise');

console.log('\n' + n + ' essais réussis.');
