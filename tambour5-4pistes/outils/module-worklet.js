// Refabrique moteur/tb-synth-module.js à partir de moteur/synthe-worklet.js (à relancer après toute modification du worklet).
// Usage : node outils/module-worklet.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'moteur');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'synthe-worklet.js'), 'utf8') + ';this.F=TB_SYNTH_WORKLET;', ctx);
fs.writeFileSync(path.join(dir, 'tb-synth-module.js'), '// Fichier fabriqué par outils/module-worklet.js — ne pas modifier à la main.\n(' + ctx.F.toString() + ')();\n');
console.log('moteur/tb-synth-module.js écrit');
