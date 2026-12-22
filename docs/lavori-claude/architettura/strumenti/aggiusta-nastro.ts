// Nastro: ritocca lunghezza e gradi di ogni pezzo, uno dopo l'altro, con il prototipo stesso,
// perché la catena resti sul tratto ricalcato dalla foto. Stampa i numeri da mettere in nastro.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { lunghezze, puntoIn } from '/home/user/hand/src/prove/grammatica/forma';
import { NASTRO } from '/home/user/hand/src/prove/grammatica/disegni/nastro';
import type { Libreria, Linea, Oggetto, Punto } from '/home/user/hand/src/prove/grammatica/tipi';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/nastro/';
const pr = JSON.parse(readFileSync(S + 'profilo.json', 'utf8')) as { P: number[][] };
const pz = JSON.parse(readFileSync(S + 'pezzi.json', 'utf8')) as { tagli: number[]; partenza: number[]; pezzi: Array<{ nome: string; L: number; gradi: number }> };
const o = pz.partenza;
const traccia: Punto[] = pr.P.map(([x, y]) => ({ x: x - o[0], y: y - o[1] }));
const sT = lunghezze(traccia);
const N = 41;
const bersaglio = (k: number): Punto[] => Array.from({ length: N }, (_, i) => puntoIn(traccia, sT, pz.tagli[k] + ((pz.tagli[k + 1] - pz.tagli[k]) * i) / (N - 1)));
const campioni = (p: Punto[]): Punto[] => { const s = lunghezze(p); const L = s[s.length - 1]; return Array.from({ length: N }, (_, i) => puntoIn(p, s, (L * i) / (N - 1))); };
const lib: Libreria = structuredClone(NASTRO);
const nomi = pz.pezzi.map((p) => `${p.nome} (ricalco)`);
const passaggi = (k: number) => (lib[nomi[k]] as Linea).passaggi as Array<{ tipo: string; di?: number; gradi?: number }>;
const scarti = (k: number): number[] => { const t = valuta(lib, 'Nastro ricalcato', 'a').tratti[k]; const a = campioni(t.punti); const b = bersaglio(k); return a.map((q, i) => Math.hypot(q.x - b[i].x, q.y - b[i].y)); };
const costo = (k: number): number => { const d = scarti(k); return d.reduce((m, v) => m + v * v, 0) / N + 2 * d[N - 1] ** 2; };
const tutti: number[] = [];
const regola = (lib['Nastro ricalcato'] as Oggetto).regole[0];
for (let k = 0; k < nomi.length; k++) {
  const P = passaggi(k);
  P[0].di = pz.pezzi[k].L / 10; P[1].gradi = pz.pezzi[k].gradi;
  const leggi = [() => P[0].di!, () => P[1].gradi!] as Array<() => number>;
  const scrivi = [(v: number) => { P[0].di = v; }, (v: number) => { P[1].gradi = v; }] as Array<(v: number) => void>;
  const passi = [0.4, 16];
  const ang = (regola.come!.angolo as { turno: number[] }).turno;
  if (k > 0 && ang[k - 1] !== 0) { leggi.push(() => ang[k - 1]); scrivi.push((v) => { ang[k - 1] = v; }); passi.push(8); }
  let meglio = costo(k);
  for (let giro = 0; giro < 60; giro++) {
    let mosso = false;
    for (let i = 0; i < leggi.length; i++) for (const s of [1, -1]) {
      const prima = leggi[i](); scrivi[i](prima + s * passi[i]);
      const c = costo(k);
      if (c < meglio - 1e-6) { meglio = c; mosso = true; } else scrivi[i](prima);
    }
    if (!mosso) { for (let i = 0; i < passi.length; i++) passi[i] /= 2; if (passi[0] < 0.004) break; }
  }
  const d = scarti(k); tutti.push(...d);
  console.log(`${nomi[k].padEnd(24)} allunga ${P[0].di!.toFixed(2)}  gradi ${P[1].gradi!.toFixed(0)}${leggi.length > 2 ? `  angolo ${ang[k - 1].toFixed(0)}` : ''}   scarto medio ${Math.sqrt(d.reduce((m, v) => m + v * v, 0) / N).toFixed(2)} mm, massimo ${Math.max(...d).toFixed(1)}`);
}
console.log('in tutto: scarto medio', Math.sqrt(tutti.reduce((m, v) => m + v * v, 0) / tutti.length).toFixed(2), 'mm, massimo', Math.max(...tutti).toFixed(1));
writeFileSync(S + 'aggiustati.json', JSON.stringify(nomi.map((n, k) => ({ nome: n, allunga: +passaggi(k)[0].di!.toFixed(2), gradi: Math.round(passaggi(k)[1].gradi!) }))));
