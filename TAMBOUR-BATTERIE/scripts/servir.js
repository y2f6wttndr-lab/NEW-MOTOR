#!/usr/bin/env node
/* TAMBOUR BATTERIE — serveur statique minimal pour tester l'app en local.
 * L'AudioWorklet exige http://localhost ou https:// : ouvrir index.html en
 * file:// ne suffit pas.
 *
 *   node scripts/servir.js 8080     → http://127.0.0.1:8080/
 * Licence : GPL-3.0.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const racine = path.join(__dirname, '..');
const port = +(process.argv[2] || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wav': 'audio/wav',
  '.mid': 'audio/midi',
  '.wasm': 'application/wasm'
};

http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(racine, p);
  if (!f.startsWith(racine)) { res.writeHead(403); res.end('interdit'); return; }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('introuvable'); return; }
    res.writeHead(200, {
      'Content-Type': types[path.extname(f).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(d);
  });
}).listen(port, '127.0.0.1', () => {
  console.log('TAMBOUR BATTERIE — http://127.0.0.1:' + port + '/');
});
