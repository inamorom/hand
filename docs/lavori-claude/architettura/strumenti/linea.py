# Da punti messi a occhio su una foto a "linea con tre valori": i punti scivolano sul centro
# del tratto scuro, poi si misurano lunghezza, gradi e grafico a fasce.
# Uso: linea.py <foto.jpg> <punti.json: [[x,y],...] in pixel della foto> <px per mm> <fasce> <uscita.json> [controllo.png]
import json, sys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
foto, fpunti, PX, N, uscita = sys.argv[1], sys.argv[2], float(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
W = np.array(json.load(open(fpunti)), float)
im = Image.open(foto).convert('L'); g = np.asarray(im, float)
D = np.clip(np.asarray(im.filter(ImageFilter.GaussianBlur(12)), float) - g - 12, 0, None)
def bil(x, y):
    x = np.clip(x, 0, D.shape[1]-1.001); y = np.clip(y, 0, D.shape[0]-1.001)
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx = x-x0; fy = y-y0
    return D[y0,x0]*(1-fx)*(1-fy)+D[y0,x0+1]*fx*(1-fy)+D[y0+1,x0]*(1-fx)*fy+D[y0+1,x0+1]*fx*fy
def ricampiona(P, passo):
    d = np.hypot(*np.diff(P, axis=0).T); s = np.concatenate([[0], np.cumsum(d)])
    t = np.linspace(0, s[-1], int(s[-1]/passo)+1)
    return np.stack([np.interp(t, s, P[:,0]), np.interp(t, s, P[:,1])], 1)
P = ricampiona(W, 2.0)
for it in range(14):
    T = np.gradient(P, axis=0); T /= np.maximum(1e-9, np.hypot(T[:,0], T[:,1]))[:,None]
    Nn = np.stack([-T[:,1], T[:,0]], 1); R = 5 if it < 5 else 3
    offs = np.linspace(-R, R, 4*R+1)
    w = np.stack([bil(P[:,0]+o*Nn[:,0], P[:,1]+o*Nn[:,1]) for o in offs], 1)
    c = (w*offs).sum(1)/np.maximum(1e-6, w.sum(1)); c[w.sum(1) < 20] = 0
    Q = P + 0.7*c[:,None]*Nn; Q[0] = P[0]; Q[-1] = P[-1]
    for _ in range(2): Q[1:-1] = 0.5*Q[1:-1] + 0.25*(Q[:-2]+Q[2:])
    P = ricampiona(Q, 2.0)
if len(sys.argv) > 6:
    k = 3; rgb = Image.open(foto).convert('RGB'); rgb = rgb.resize((rgb.width*k, rgb.height*k), Image.LANCZOS)
    ImageDraw.Draw(rgb).line([(x*k, y*k) for x, y in P], fill=(255,0,60), width=2)
    x0, y0, x1, y1 = P[:,0].min()-15, P[:,1].min()-15, P[:,0].max()+15, P[:,1].max()+15
    rgb.crop((int(x0*k), int(y0*k), int(x1*k), int(y1*k))).save(sys.argv[6])
M = np.stack([P[:,0], -P[:,1]], 1)/PX
d = np.hypot(*np.diff(M, axis=0).T); s = np.concatenate([[0], np.cumsum(d)]); L = s[-1]
th = np.unwrap(np.arctan2(np.diff(M[:,1]), np.diff(M[:,0]))); sm = (s[:-1]+s[1:])/2
kk = int(2/(L/len(M)))|1; thl = np.degrees(np.convolve(np.pad(th, kk//2, mode='edge'), np.ones(kk)/kk, 'valid'))
e = np.linspace(0, L, N+1); gg = np.diff(np.interp(e, sm, thl)); netto = gg.sum(); segno = -1 if netto < 0 else 1
gradi = segno*np.abs(gg).sum(); lungo = [round(float(x), 2) for x in (gg*segno)/(np.abs(gg).sum()/N)]
print(f"L {L:.1f} mm, gradi {gradi:.0f} (netto {netto:.0f}), parte a {thl[0]:.1f}°")
print('fasce([' + ', '.join(f'{x:g}' for x in lungo) + '])')
json.dump({'L': L, 'gradi': float(gradi), 'lungo': lungo, 'dir0': float(thl[0]), 'px': P.round(2).tolist(), 'mm': M.round(3).tolist()}, open(uscita, 'w'))
