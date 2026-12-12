"""
Genera la marca de Coti desde Archivo ExtraBold al 75 % de ancho.

Escribe lib/brand.ts, app/icon.svg, deska-panel/icon.svg, public/brand/*.svg
y, en la carpeta de trabajo, full.svg y maskable.svg (fuente de apple-icon.png
y de los PNG de public/brand, que se exportan a 180, 192 y 512 px).

Uso (desde la raíz del repo, con fonttools instalado):
    python3 scripts/marca.py /tmp/coti-marca .
La carpeta de trabajo necesita font/Archivo.ttf, la fuente variable de
https://github.com/google/fonts/tree/main/ofl/archivo
"""
import sys, json, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
S, W = sys.argv[1], sys.argv[2]
f=instantiateVariableFont(TTFont(S+'/font/Archivo.ttf'),{'wdth':75,'wght':800}); gs=f.getGlyphSet(); cmap=f.getBestCmap(); hm=f['hmtx']
DOT, GAP, R = 190, 55, 38
def r(v): return round(v,1)
def path(chars, scale, tx, ty):
    pen=SVGPathPen(gs, ntos=lambda v: ('%.1f'%v).rstrip('0').rstrip('.')); x=0
    for ch in chars:
        g=cmap[ord(ch)]
        gs[g].draw(TransformPen(pen,(scale,0,0,-scale,tx+x*scale,ty))); x+=hm[g][0]
    return pen.getCommands(), x
def bounds(ch):
    p=BoundsPen(gs); gs[cmap[ord(ch)]].draw(p); return p.bounds
# Wordmark: origen en (0,0) arriba-izquierda, unidades de fuente
top=max(bounds(c)[3] for c in 'coti'); bot=min(bounds(c)[1] for c in 'coti'); xmin=bounds('c')[0]
d, adv = path('coti', 1, -xmin, top)
iend = adv - hm[cmap[ord('i')]][0] + bounds('i')[2] - xmin
dx = iend + GAP
ww, wh = dx + DOT, top - bot
word = {'w': r(ww), 'h': r(wh), 'd': d, 'dot': {'x': r(dx), 'y': r(top-DOT), 'size': DOT, 'r': R}}
# Ícono 1024: "c." centrado
size=1024; cb=bounds('c'); cw=cb[2]-cb[0]; chh=cb[3]-cb[1]; s=size*0.56/chh
gx=(size-(cw+GAP+DOT)*s)/2; base=(size+chh*s)/2 + cb[1]*s + size*0.01
md,_ = path('c', s, gx-cb[0]*s, base)
mark = {'size': size, 'd': md, 'dot': {'x': r(gx+(cw+GAP)*s), 'y': r(base-DOT*s), 'size': r(DOT*s), 'r': r(R*s)}}
json.dump({'word':word,'mark':mark}, open(S+'/brand.json','w'))
C = {'ink':'#111111','paper':'#f3f1eb','blue':'#2b3df0','blueLight':'#8e9aff','cream':'#ffffff','dotDark':'#3d50ff','obra':'#f3cf4a'}
def word_svg(fill, dot):
    D=word['dot']
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {word["w"]} {word["h"]}" role="img" aria-label="Coti">'
            f'<title>Coti</title><path fill="{fill}" d="{word["d"]}"/>'
            f'<rect x="{D["x"]}" y="{D["y"]}" width="{D["size"]}" height="{D["size"]}" rx="{D["r"]}" fill="{dot}"/></svg>\n')
def mark_svg(rx=230, inset=1.0):
    D=mark['dot']; t=f'<rect width="1024" height="1024" rx="{rx}" fill="{C["ink"]}"/>'
    g=f'<path fill="{C["cream"]}" d="{mark["d"]}"/><rect x="{D["x"]}" y="{D["y"]}" width="{D["size"]}" height="{D["size"]}" rx="{D["r"]}" fill="{C["dotDark"]}"/>'
    if inset!=1.0:
        o=512*(1-inset); g=f'<g transform="translate({o} {o}) scale({inset})">{g}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{t}{g}</svg>\n'
os.makedirs(W+'/public/brand', exist_ok=True)
open(W+'/public/brand/coti-logo.svg','w').write(word_svg(C['ink'], C['blue']))
open(W+'/public/brand/coti-logo-claro.svg','w').write(word_svg(C['paper'], C['blueLight']))
open(W+'/public/brand/coti-icono.svg','w').write(mark_svg())
os.makedirs(S+'/brand', exist_ok=True)
open(S+'/brand/full.svg','w').write(mark_svg(rx=0))            # apple/png a sangre
open(S+'/brand/maskable.svg','w').write(mark_svg(rx=0, inset=0.78))  # zona segura Android
open(W+'/app/icon.svg','w').write(mark_svg())
open(W+'/deska-panel/icon.svg','w').write(mark_svg())
ts = f'''/*
 * Marca de Coti: un solo origen para el logo de la app, el ícono y las
 * imágenes para compartir. Los trazos salen de Archivo ExtraBold al 75 % de
 * ancho (la misma fuente de los títulos), convertidos a curvas para que el
 * logo se vea igual aunque la fuente no haya cargado.
 * Se regenera con scripts/marca.py.
 */

export const BRAND_COLORS = {json.dumps(C, indent=2)} as const;

/** "coti" + punto cuadrado. Origen arriba a la izquierda. */
export const WORDMARK = {json.dumps(word, indent=2)} as const;

/** "c." para el ícono, en un lienzo de 1024 × 1024. */
export const MARK = {json.dumps(mark, indent=2)} as const;
'''
open(W+'/lib/brand.ts','w').write(ts)
print(word['w'], word['h'], len(word['d']), len(mark['d']))
