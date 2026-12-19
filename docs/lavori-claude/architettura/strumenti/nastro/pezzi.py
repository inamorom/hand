# Taglia la traccia del nastro ai nodi e misura ogni pezzo: lunghezza, gradi, grafico a fasce.
# Uso: pezzi.py <fasce> <tagli in mm, con "s" dopo il numero se il nodo è uno spigolo> <nomi>
import json, sys, numpy as np
d = json.load(open('profilo.json')); s = np.array(d['s']); th = np.degrees(np.array(d['th'])); P = np.array(d['P'])
N = int(sys.argv[1]); grezzi = sys.argv[2].split(','); NOMI = sys.argv[3].split(',')
TAGLI = [float(x.rstrip('s')) for x in grezzi]; SPIG = [x.endswith('s') for x in grezzi]
at0 = lambda x: np.interp(x, s, th)
M = 3.0  # allo spigolo la direzione salta: 3 mm prima e 3 mm dopo restano dritti
for x0, sp in zip(TAGLI, SPIG):
    if sp:
        prima, dopo = at0(x0-M), at0(x0+M)
        th[(s >= x0-M) & (s < x0-0.3)] = prima; th[(s > x0+0.3) & (s <= x0+M)] = dopo
at = lambda x: np.interp(x, s, th)
fuori = []
for k in range(len(TAGLI)-1):
    a, b = TAGLI[k], TAGLI[k+1]; L = b-a
    e = np.linspace(a, b, N+1); v = at(e)
    if SPIG[k]: v[0] = at(a+M)
    if SPIG[k+1]: v[-1] = at(b-M)
    g = np.diff(v)
    netto = float(g.sum()); segno = -1 if netto < 0 else 1
    gradi = segno*float(np.abs(g).sum())
    w = (g*segno)/(np.abs(g).sum()/N)
    ang = float(at(a+M)-at(a-M)) if SPIG[k] else 0.0
    fuori.append({'nome': NOMI[k], 'L': round(L,1), 'gradi': round(gradi), 'lungo': [round(float(x),2) for x in w], 'spigolo': SPIG[k], 'angolo': round(ang)})
    print(f"  '{NOMI[k]}': lineaPiegata('{NOMI[k]}', {L/10:.2f}, {gradi:.0f}, fasce({fuori[-1]['lungo']})),  // nodo prima: {'spigolo ' + str(round(ang)) + '°' if SPIG[k] else 'liscio'}")
i0 = int(np.argmin(np.abs(s-TAGLI[0])))
json.dump({'tagli': TAGLI, 'pezzi': fuori, 'partenza': P[i0].tolist(), 'dir0': float(at(TAGLI[0])), 'nodi': [P[int(np.argmin(np.abs(s-x)))].tolist() for x in TAGLI]}, open('pezzi.json','w'))
print('partenza mm', P[i0].round(2).tolist(), 'direzione', round(float(at(TAGLI[0])),1))
