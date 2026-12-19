// Fiore lungo della cascata: cerca direzione di partenza, lunghezza e gradi della "Linea lunga"
// perché stia sul tratto ricalcato (uscita di linea.py), e dice dove cade il puntino.
import { readFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { lunghezze, puntoIn } from '/home/user/hand/src/prove/grammatica/forma';
import { FIORI } from '/home/user/hand/src/prove/grammatica/disegni/fiori';
import type { Libreria, Linea, Punto } from '/home/user/hand/src/prove/grammatica/tipi';
const m = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { px: number[][] };
const N = 81;
const camp = (p: Punto[]): Punto[] => { const s = lunghezze(p); const L = s[s.length - 1]; return Array.from({ length: N }, (_, i) => puntoIn(p, s, (L * i) / (N - 1))); };
const B = camp(m.px.map(([x, y]) => ({ x: (x - 256.5) / 5, y: (680 - y) / 5 })));
const lib: Libreria = structuredClone(FIORI);
const base = lib.Base as any; const P = (lib['Linea lunga'] as Linea).passaggi as any[];
const leggi = [() => base.aperture[0].direzione.posizione[2][1], () => P[0].di, () => P[1].gradi];
const scrivi = [(v: number) => { base.aperture[0].direzione.posizione[2][1] = v; }, (v: number) => { P[0].di = v; }, (v: number) => { P[1].gradi = v; }];
const scarti = () => { const t = valuta(lib, 'Cascata', 'a').tratti.find((q) => q.linea === 'Linea lunga')!; return camp(t.punti).map((q, i) => Math.hypot(q.x - B[i].x, q.y - B[i].y)); };
const costo = () => scarti().reduce((a, v) => a + v * v, 0) / N;
const passi = [2, 0.3, 12]; let meglio = costo();
for (let g = 0; g < 80; g++) { let mosso = false; for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const prima = leggi[i](); scrivi[i](prima + s * passi[i]); const c = costo(); if (c < meglio - 1e-7) { meglio = c; mosso = true; } else scrivi[i](prima); } if (!mosso) { for (let i = 0; i < 3; i++) passi[i] /= 2; if (passi[1] < 0.002) break; } }
const d = scarti();
console.log(`direzione ${leggi[0]().toFixed(1)}  allunga ${leggi[1]().toFixed(2)}  gradi ${leggi[2]().toFixed(0)}  scarto medio ${Math.sqrt(meglio).toFixed(2)} mm, massimo ${Math.max(...d).toFixed(1)}`);
