import json, numpy as np
P = np.array(json.load(open('traccia.json'))); PX = 4.5
P = np.stack([P[:,0], -P[:,1]], 1)/PX   # mm, y in su
d = np.hypot(*np.diff(P, axis=0).T); s = np.concatenate([[0], np.cumsum(d)]); L = s[-1]
th = np.unwrap(np.arctan2(np.diff(P[:,1]), np.diff(P[:,0])))
sm = (s[:-1]+s[1:])/2
# direzione lisciata su 2 mm
k = int(2/ (L/len(P)))|1
ker = np.ones(k)/k; thl = np.convolve(np.pad(th, k//2, mode='edge'), ker, 'valid')
cur = np.gradient(np.degrees(thl), sm)  # gradi per mm
print('lunghezza', round(L,1), 'mm; gira in tutto', round(np.degrees(thl[-1]-thl[0])), '°; somma assoluta', round(np.trapezoid(np.abs(cur), sm)))
# cambi di verso
sg = np.sign(cur); idx = np.where(np.diff(sg) != 0)[0]
print('cambi di verso a mm:', [(round(sm[i],1), round(np.degrees(thl[i]))) for i in idx])
# punte: massimi locali di |cur| sopra 25 gradi/mm
a = np.abs(cur); pk = [i for i in range(5, len(a)-5) if a[i] == a[i-5:i+6].max() and a[i] > 22]
print('punte:', [(round(sm[i],1), round(cur[i]), [round(P[i,0]*PX), round(-P[i,1]*PX)]) for i in pk])
# profilo a fasce di 5 mm
for a0 in np.arange(0, L, 5):
    m = (sm >= a0) & (sm < a0+5)
    if m.sum() > 1:
        i0 = np.where(m)[0][0]; i1 = np.where(m)[0][-1]
        print(f'{a0:5.0f} mm  ({P[i0,0]*PX:4.0f},{-P[i0,1]*PX:4.0f})  gira {np.degrees(thl[i1]-thl[i0]):6.0f}°  dir {np.degrees(thl[i0])%360:4.0f}')
json.dump({'s': sm.tolist(), 'th': thl.tolist(), 'cur': cur.tolist(), 'P': P.tolist()}, open('profilo.json','w'))
