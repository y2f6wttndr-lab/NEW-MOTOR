#!/usr/bin/env python3
"""Fabrique tambour5-batterie.html : l'application complète (moteur, interface,
worklet, images et polices) dans un seul fichier.
Usage : python3 outils/fichier-unique.py   (depuis tambour5-batterie)"""
import base64
import os
import re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
MIME = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml',
}


def data_uri(path):
    ext = os.path.splitext(path)[1].lower()
    with open(path, 'rb') as f:
        return 'data:' + MIME.get(ext, 'application/octet-stream') + ';base64,' + base64.b64encode(f.read()).decode()


def css_inline(css_path):
    texte = open(css_path, encoding='utf-8').read()
    base = os.path.dirname(css_path)
    def remplacer(m):
        cible = m.group(1).strip('"\'')
        if cible.startswith('data:') or cible.startswith('http') or cible.startswith('#'):
            return m.group(0)
        chemin = os.path.normpath(os.path.join(base, cible.split('?')[0].split('#')[0]))
        if os.path.isfile(chemin):
            return 'url("' + data_uri(chemin) + '")'
        return m.group(0)
    return re.sub(r'url\(([^)]+)\)', remplacer, texte)


html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
# feuilles de style
def style_link(m):
    chemin = os.path.join(ROOT, m.group(1))
    return '<style>\n/* ' + m.group(1) + ' */\n' + css_inline(chemin) + '\n</style>'
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', style_link, html)

# worklet : texte embarqué, chargé en Blob/data: par le moteur
worklet = open(os.path.join(ROOT, 'moteur', 'engine', 'worklet.js'), encoding='utf-8').read()
assert '</script' not in worklet.lower(), 'le worklet contient </script'
bloc = ('<script id="tb-worklet" type="text/plain">' + worklet + '</script>\n'
        '<script>window.TB_WORKLET_TEXT=document.getElementById("tb-worklet").textContent;</script>\n')
html = html.replace('<script src="moteur/batterie.js"></script>',
                    bloc + '<script src="moteur/batterie.js"></script>', 1)

# scripts
def inline(m):
    src = open(os.path.join(ROOT, m.group(1)), encoding='utf-8').read()
    src = src.replace('</script', '<\\/script')
    return '<script>\n/* ' + m.group(1) + ' */\n' + src + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)

out = os.path.join(ROOT, 'tambour5-batterie.html')
open(out, 'w', encoding='utf-8').write(html)
print('tambour5-batterie.html', round(os.path.getsize(out) / 1e6, 2), 'Mo')
