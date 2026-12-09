#!/usr/bin/env python3
"""Fabrique tambour-mixer-nouveau.html : l'application complète (moteur, interface,
worklet et styles) dans un seul fichier, ouvrable sans serveur.
Usage : python3 outils/fichier-unique.py   (depuis tambour-mixer-nouveau)"""
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
css = open(os.path.join(ROOT, 'interface', 'style.css'), encoding='utf-8').read()

# feuille de style
html = html.replace('<link rel="stylesheet" href="interface/style.css">', '<style>\n' + css + '\n</style>')

# worklet : texte embarqué, chargé en Blob/data: par moteur/engine/tambour-audio.js
worklet = open(os.path.join(ROOT, 'moteur', 'engine', 'worklet.js'), encoding='utf-8').read()
assert '</script' not in worklet.lower(), 'le worklet contient </script : impossible à embarquer tel quel'
bloc_worklet = ('<script id="tb-worklet" type="text/plain">' + worklet + '</script>\n'
                '<script>window.TB_WORKLET_TEXT=document.getElementById("tb-worklet").textContent;</script>\n')
html = html.replace('<script src="moteur/batterie.js"></script>',
                    bloc_worklet + '<script src="moteur/batterie.js"></script>', 1)


def inline(m):
    src = open(os.path.join(ROOT, m.group(1)), encoding='utf-8').read()
    # un commentaire peut contenir « </script » : dans un script inline on écrit « <\/script »
    src = src.replace('</script', '<\\/script')
    return '<script>\n/* ' + m.group(1) + ' */\n' + src + '\n</script>'


html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
out = os.path.join(ROOT, 'tambour-mixer-nouveau.html')
open(out, 'w', encoding='utf-8').write(html)
print('tambour-mixer-nouveau.html', round(os.path.getsize(out) / 1e6, 2), 'Mo')
