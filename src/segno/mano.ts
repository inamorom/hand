/**
 * Il gesto a mano libera diventa una fila di curve.
 *
 * Lungo il gesto si guarda quanto ha girato la mano: dove gira sempre uguale e'
 * una curva sola, dove cambia ne comincia un'altra, dove gira di colpo e' uno
 * spigolo. Poi tutti i numeri si aggiustano insieme finche' la fila ripassa sul
 * gesto. Si prova prima con pochi pezzi; se non bastano, con piu' pezzi.
 */

import type { Punto } from '../core/grammatica';
import { arco, type Posa } from './arco';

export interface PezzoAMano {
  l: number;
  g: number;
  /** Spigolo prima di questo pezzo, in gradi. */
  a: number;
}
export interface GestoLetto {
  pezzi: PezzoAMano[];
  /** Direzione di partenza, gradi. */
  dir: number;
  partenza: Punto;
  /** Scarto medio dal gesto, mm. */
  scarto: number;
}

const GRADI = 180 / Math.PI;
/** Un gesto si legge alla stessa finezza su ogni schermo: qui 1 unita' = 1,32 px. */
const UNITA_PX = 1.32;
const PASSO = 2;

/** `punti` in pixel con la y verso il basso, `pxPerMm` l'ingrandimento del foglio. */
export function leggiGesto(punti: Punto[], pxPerMm: number): GestoLetto | null {
  if (punti.length < 3) return null;
  let p = punti.map((q) => ({ x: q.x / UNITA_PX, y: -q.y / UNITA_PX }));
  for (let n = 0; n < 6; n++) p = p.map((q, i) => (i && i < p.length - 1 ? { x: (p[i - 1].x + 2 * q.x + p[i + 1].x) / 4, y: (p[i - 1].y + 2 * q.y + p[i + 1].y) / 4 } : q));
  const P: Punto[] = [p[0]];
  let avanzo = 0;
  for (let i = 1; i < p.length; i++) {
    let a = p[i - 1];
    const b = p[i];
    let d = Math.hypot(b.x - a.x, b.y - a.y);
    while (d > 0 && avanzo + d >= PASSO) {
      const u = (PASSO - avanzo) / d;
      a = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
      P.push(a);
      d = Math.hypot(b.x - a.x, b.y - a.y);
      avanzo = 0;
    }
    avanzo += d;
  }
  if (P.length < 4) return null;
  let th: number[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    let z = Math.atan2(P[i + 1].y - P[i].y, P[i + 1].x - P[i].x) * GRADI;
    if (i) {
      while (z - th[i - 1] > 180) z -= 360;
      while (z - th[i - 1] < -180) z += 360;
    }
    th.push(z);
  }
  for (let n = 0; n < 2; n++) th = th.map((x, i) => (i && i < th.length - 1 ? (th[i - 1] + 2 * x + th[i + 1]) / 4 : x));

  // [quanto due pezzi vicini possono curvare diverso, stessa cosa in gradi per unita', finezza dei tagli]
  const prove: Array<[number, number, number]> = [[0.5, 0.22, 34], [0.5, 0.22, 25], [0.5, 0.22, 17], [0.68, 0.09, 17], [0.9, 0.02, 17]];
  let meglio: { pezzi: PezzoAMano[]; dir: number; scarto: number } | null = null;
  for (const [rapporto, quasi, finezza] of prove) {
    const r = prova(tagli(th, finezza), th, P, rapporto, quasi);
    if (r && (!meglio || r.scarto < meglio.scarto * 0.72)) meglio = r;
    if (meglio && meglio.scarto < 1.7) break;
  }
  if (!meglio) return null;
  const inMm = UNITA_PX / pxPerMm;
  return {
    pezzi: meglio.pezzi.map((q) => ({ l: q.l * inMm, g: Math.abs(q.g) < 3 ? 0 : q.g, a: q.a })),
    dir: meglio.dir,
    partenza: { x: P[0].x * inMm, y: P[0].y * inMm },
    scarto: meglio.scarto * inMm,
  };
}

function tagli(th: number[], finezza: number): number[] {
  const fuori = [0, th.length - 1];
  const dividi = (a: number, b: number): void => {
    let m = 0;
    let dove = -1;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs(th[i] - (th[a] + ((th[b] - th[a]) * (i - a)) / (b - a)));
      if (e > m) {
        m = e;
        dove = i;
      }
    }
    if (m > finezza && b - a > 4) {
      fuori.push(dove);
      dividi(a, dove);
      dividi(dove, b);
    }
  };
  dividi(0, th.length - 1);
  return fuori.sort((a, b) => a - b);
}

function prova(dove: number[], th: number[], P: Punto[], rapporto: number, quasi: number): { pezzi: PezzoAMano[]; dir: number; scarto: number } | null {
  let c: Array<{ a: number; b: number; g: number; l: number; spigolo?: boolean }> = [];
  for (let i = 0; i < dove.length - 1; i++) {
    const [a, b] = [dove[i], dove[i + 1]];
    if (b > a) c.push({ a, b, g: th[b] - th[a], l: (b - a) * PASSO });
  }
  // Un pezzetto corto che gira molto e' uno spigolo.
  if (c.length > 1) for (const x of c) if (x.l <= 14 && Math.abs(x.g) > 40 && Math.abs(x.g) / x.l > 4) x.spigolo = true;
  // Pezzi vicini che curvano quasi uguale sono uno solo.
  for (let cambia = true; cambia; ) {
    cambia = false;
    for (let i = 0; i < c.length - 1; i++) {
      const x = c[i];
      const y = c[i + 1];
      if (x.spigolo || y.spigolo) continue;
      const kx = x.g / x.l;
      const ky = y.g / y.l;
      const q = ky ? kx / ky : 99;
      const simili = (q > rapporto && q < 1 / rapporto) || Math.abs(kx - ky) < quasi || x.l < 10 || y.l < 10;
      if (simili && Math.abs(x.g + y.g) < 375) {
        c = [...c.slice(0, i), { a: x.a, b: y.b, g: x.g + y.g, l: x.l + y.l }, ...c.slice(i + 2)];
        cambia = true;
        break;
      }
    }
  }
  const m: PezzoAMano[] = [];
  const mete: Punto[] = [];
  let angolo = 0;
  let dir: number | null = null;
  for (const x of c) {
    if (x.spigolo) {
      if (m.length) angolo += x.g;
      continue;
    }
    if (dir === null) dir = th[x.a];
    const volte = Math.max(1, Math.ceil(Math.abs(x.g) / 375));
    for (let j = 0; j < volte; j++) {
      m.push({ l: Math.max(4, x.l / volte), g: x.g / volte, a: j ? 0 : angolo });
      for (const u of [0.33, 0.67, 1]) mete.push(P[Math.min(P.length - 1, Math.round(x.a + ((x.b - x.a) * (j + u)) / volte) + (u === 1 && j === volte - 1 ? 1 : 0))]);
      angolo = 0;
    }
  }
  if (m.length === 0 || m.length > 16 || dir === null) return null;

  // Tutti i numeri insieme (Levenberg–Marquardt): direzione, poi lunghezza, giro e spigolo di ogni pezzo.
  let v = [dir];
  for (const x of m) v.push(x.l, x.g, ...(x.a ? [x.a] : []));
  const metti = (w: number[]): PezzoAMano[] => {
    let z = 1;
    return m.map((x) => ({ l: w[z++], g: w[z++], a: x.a ? w[z++] : 0 }));
  };
  const errori = (w: number[]): number[] => {
    let posa: Posa = { x: P[0].x, y: P[0].y, dir: w[0] / GRADI };
    const e: number[] = [];
    metti(w).forEach((x, i) => {
      posa = { ...posa, dir: posa.dir + x.a / GRADI };
      [0.33, 0.67, 1].forEach((u, h) => {
        const q = arco(posa, x.l, x.g, u);
        e.push(q.x - mete[i * 3 + h].x, q.y - mete[i * 3 + h].y);
      });
      posa = arco(posa, x.l, x.g);
    });
    return e;
  };
  const somma = (e: number[]): number => e.reduce((s, x) => s + x * x, 0);
  let e = errori(v);
  let E = somma(e);
  let freno = 1;
  for (let giro = 0; giro < 30; giro++) {
    const J = v.map((_, i) => {
      const w = [...v];
      w[i] += 0.5;
      return errori(w).map((x, k) => (x - e[k]) / 0.5);
    });
    const N = v.length;
    const T = J.map((a) => [...J.map((b) => a.reduce((s, x, k) => s + x * b[k], 0)), -a.reduce((s, x, k) => s + x * e[k], 0)]);
    let migliorato = false;
    let fermo = false;
    for (let tentativo = 0; tentativo < 5; tentativo++) {
      const S = T.map((r, i) => r.map((x, j) => (i === j ? x * (1 + freno * 0.01) + freno * 0.02 : x)));
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const f = S[j][i] / S[i][i];
          for (let k = i; k <= N; k++) S[j][k] -= f * S[i][k];
        }
      }
      const d = new Array<number>(N).fill(0);
      for (let i = N - 1; i >= 0; i--) {
        let x = S[i][N];
        for (let j = i + 1; j < N; j++) x -= S[i][j] * d[j];
        d[i] = x / S[i][i];
      }
      const w = v.map((x, i) => x + Math.max(-40, Math.min(40, d[i])));
      let z = 1;
      for (const x of m) {
        w[z] = Math.max(4, w[z]);
        z += x.a ? 3 : 2;
      }
      const e2 = errori(w);
      const E2 = somma(e2);
      if (E2 < E) {
        fermo = E - E2 < E * 0.002;
        v = w;
        e = e2;
        E = E2;
        freno *= 0.3;
        migliorato = true;
        break;
      }
      freno *= 5;
    }
    if (!migliorato || fermo) break;
  }
  return { pezzi: metti(v), dir: v[0], scarto: Math.sqrt(E / (m.length * 3)) };
}
