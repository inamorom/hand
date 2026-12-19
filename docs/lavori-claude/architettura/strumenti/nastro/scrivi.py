# Scrive disegni/nastro.ts: i pezzi ricalcati vengono dalle misure, la regola è scritta qui.
import json, sys
pz = json.load(open('pezzi.json')); agg = {a['nome']: a for a in json.load(open('aggiustati.json'))} if len(sys.argv) > 1 else {}
def riga(p):
    n = p['nome'] + ' (ricalco)'; a = agg.get(n, {'allunga': round(p['L']/10, 2), 'gradi': p['gradi']})
    v = ', '.join(f"{x:g}" for x in p['lungo'])
    return f"  '{n}': lineaPiegata(\n    '{n}',\n    {a['allunga']:g},\n    {a['gradi']},\n    fasce([{v}]),\n  ),"
righe = '\n'.join(riga(p) for p in pz['pezzi'])
ANG = sys.argv[2] if len(sys.argv) > 2 else '147'
src = open('modello.ts').read().replace('/*RIGHE*/', righe).replace('/*ANG*/', ANG)
open('/home/user/hand/src/prove/grammatica/disegni/nastro.ts', 'w').write(src)
