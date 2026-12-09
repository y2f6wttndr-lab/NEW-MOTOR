#!/usr/bin/env python3
"""Fabrique tambour5.html : le logiciel complet (moteur + interface + images) dans un seul fichier.
Usage : python3 outils/fichier-unique.py   (depuis le dossier tambour5)"""
import base64, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
IMG = os.path.join(ROOT, 'interface', 'img')
FONT = os.path.join(ROOT, 'fonts')
MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'}
def data(name):
    with open(os.path.join(IMG, name), 'rb') as f:
        return 'data:' + MIME[os.path.splitext(name)[1]] + ';base64,' + base64.b64encode(f.read()).decode()
def data_font(name):
    with open(os.path.join(FONT, name), 'rb') as f:
        return 'data:font/woff2;base64,' + base64.b64encode(f.read()).decode()
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
css = open(os.path.join(ROOT, 'interface', 'style.css'), encoding='utf-8').read()
css = re.sub(r'url\(img/([^)]+)\)', lambda m: 'url(' + data(m.group(1)) + ')', css)
html = html.replace('<link rel="stylesheet" href="interface/style.css">', '<style>\n' + css + '\n</style>')
# polices locales : mêmes fichiers que la version dossier, en data: dans le fichier unique
fontcss = open(os.path.join(FONT, 'polices.css'), encoding='utf-8').read()
fontcss = re.sub(r'url\(([^)]+)\)', lambda m: 'url(' + data_font(m.group(1)) + ')', fontcss)
html = html.replace('<link rel="stylesheet" href="fonts/polices.css">', '<style>\n' + fontcss + '\n</style>')
imgs = {n: data(n) for n in sorted(os.listdir(IMG)) if os.path.splitext(n)[1] in MIME}
js_imgs = '<script>window.TB_IMAGES=' + '{' + ','.join('"%s":"%s"' % (k, v) for k, v in imgs.items()) + '};</script>\n'
# le worklet du nouveau moteur est chargé par URL dans la version dossier ; dans le
# fichier unique, il voyage dans une balise texte et le moteur le charge en Blob/data:.
worklet = open(os.path.join(ROOT, 'moteur', 'engine', 'worklet.js'), encoding='utf-8').read()
assert '</script' not in worklet.lower()
js_worklet = ('<script id="tb-worklet" type="text/plain">' + worklet + '</script>\n' +
              '<script>window.TB_WORKLET_TEXT=document.getElementById("tb-worklet").textContent;</script>\n')

def inline(m):
    src = open(os.path.join(ROOT, m.group(1)), encoding='utf-8').read()
    # un commentaire du moteur contient « </script » : dans un script inline, on
    # l'écrit « <\/script » (même texte en JavaScript, aucun risque pour le parseur HTML)
    src = src.replace('</script', '<\\/script')
    return '<script>\n/* ' + m.group(1) + ' */\n' + src + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
html = html.replace('<!-- moteur (sans interface) -->', js_imgs + js_worklet + '<!-- moteur (sans interface) -->', 1)
out = os.path.join(ROOT, 'tambour5.html')
open(out, 'w', encoding='utf-8').write(html)
print('tambour5.html', round(os.path.getsize(out) / 1e6, 2), 'Mo')
