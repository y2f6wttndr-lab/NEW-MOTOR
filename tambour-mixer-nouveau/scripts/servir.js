#!/usr/bin/env node
/* Serveur statique minimal pour tester l'app en local (le worklet exige http/https).
 *   node scripts/servir.js 8080
 * Licence : GPL-3.0.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const racine = path.join(__dirname, '..');
const port = +(process.argv[2] || 8080);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.mid': 'audio/midi',
};
http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(racine, p);
  if (!f.startsWith(racine)) { res.writeHead(403); res.end('interdit'); return; }
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end('introuvable'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(d);
  });
}).listen(port, '127.0.0.1', () => {
  console.log('TAMBOUR MIXER — http://127.0.0.1:' + port + '/');
});
