// Cerca i numeri di ogni fiore (ritocchi singoli) che avvicinano il ridisegno alla traccia sulla foto.
import { readFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { lunghezze, puntoIn } from '/home/user/hand/src/prove/grammatica/forma';
import { FIORI } from '/home/user/hand/src/prove/grammatica/disegni/fiori';
import type { Libreria, Oggetto, Punto } from '/home/user/hand/src/prove/grammatica/tipi';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/rico/';
const m = JSON.parse(readFileSync(S + 'misure.json', 'utf8'));
const quale = Number(process.argv[2]); // 1 sinistro, 2 centrale, 3 prato
const mm = (q: number[]): Punto => (quale === 3 ? { x: (q[0] - 498) / 7.2, y: (845 - q[1]) / 7.2 } : { x: (q[0] / 2 - 86.5) / 5, y: (560 - q[1] / 2) / 5 });
const campioni = (p: Punto[], n = 40): Punto[] => { const s = lunghezze(p); const L = s[s.length - 1]; return Array.from({ length: n }, (_, i) => puntoIn(p, s, (L * i) / (n - 1))); };
const bersagli: Record<string, Punto[]> = {};
for (const k of Object.keys(m)) bersagli[k] = campioni((m[k].traccia as number[][]).map(mm));
const pre = quale === 1 ? 'S' : quale === 2 ? 'C' : 'P';
const nomi = ['dir', 'steloL', 'steloG', 'ang1', 'ang2', 'L2', 'g2', 'L3', 'g3'];
let x = quale === 1 ? [87, 1.88, 45, 6, -165, 6.03, 445, 7.29, 341] : quale === 2 ? [84, 3.36, -44, 40, -173, 6.77, 489, 7.59, 345] : [79, 8.6, 30, 0, -170, 5.5, 470, 3.5, 280];
const passi = [3, 0.15, 8, 8, 8, 0.3, 15, 0.3, 15];
function costo(v: number[]): number {
  const lib: Libreria = structuredClone(FIORI);
  const casc = (quale === 3 ? lib['Fiore del prato'] : lib.Cascata) as Oggetto;
  const base = (quale === 3 ? lib['Punto di terra'] : lib.Base) as any;
  if (quale === 3) base.aperture[0].direzione = v[0];
  else base.aperture[0].direzione.posizione[quale - 1][1] = v[0];
  const n = quale === 3 ? 1 : quale;
  casc.regole[0].singoli![n] = {
    ...(quale === 1 ? { 'oggetto/specchiato': true } : {}),
    'parte/stelo/passaggi/allunga/di': v[1], 'parte/stelo/passaggi/piega/gradi': v[2],
    'regole/testa/come/angolo': { turno: [v[3], v[4]] },
    'regole/testa/cosa/passaggi/allunga/di': { turno: [v[5], v[7]] },
    'regole/testa/cosa/passaggi/piega/gradi': { turno: [v[6], v[8]] },
  };
  const r = valuta(lib, quale === 3 ? 'Fiore del prato' : 'Cascata', 'a');
  let somma = 0;
  for (const t of r.tratti) {
    if (!t.percorso.includes(`fiori.0.${n - 1}`)) continue;
    const k = t.linea === 'Stelo' ? `${pre}_stelo` : t.linea === 'Occhiello' ? `${pre}_2` : `${pre}_3`;
    const a = campioni(t.punti);
    const b = bersagli[k];
    for (let i = 0; i < a.length; i++) somma += (a[i].x - b[i].x) ** 2 + (a[i].y - b[i].y) ** 2;
  }
  return Math.sqrt(somma / 120);
}
let meglio = costo(x);
console.log('parto da', meglio.toFixed(2), 'mm');
for (let giro = 0; giro < 60; giro++) {
  let mosso = false;
  for (let i = 0; i < x.length; i++) for (const s of [1, -1]) {
    const y = [...x]; y[i] += s * passi[i];
    const c = costo(y);
    if (c < meglio - 1e-4) { meglio = c; x = y; mosso = true; }
  }
  if (!mosso) { for (let i = 0; i < passi.length; i++) passi[i] /= 2; if (passi[0] < 0.05) break; }
}
console.log('arrivo a', meglio.toFixed(2), 'mm (scarto medio)');
console.log(nomi.map((n, i) => `${n}=${x[i].toFixed(2)}`).join('  '));
