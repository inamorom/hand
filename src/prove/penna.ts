/**
 * Penna semplice per le pagine di prova (S1).
 *
 * Non è una delle 30 penne del filone Tratto e non le sostituisce: serve solo
 * a vedere il segno mentre si costruisce un oggetto. Assomiglia a un fineliner
 * tipo 308: linea fine e costante, con le punte che si assottigliano dove la
 * penna arriva sul foglio e dove lo lascia.
 *
 * Lo spessore lungo la linea viene dal canale `width` del tratto (gli stessi
 * envelope con continuità per nodo che usa lo Studio), quindi quello che Gio
 * disegna nel grafico dello spessore qui si vede davvero.
 */

import {
  buildSpineArcLut,
  ENVELOPE_CHANNEL_META,
  evalSpineAtArcLength,
  evaluateParamEnvelope,
  evaluateSolvedSegment,
  type Stroke,
  type Vec2,
} from '../core';

export interface SimplePenParams {
  /** Spessore della linea in mm (308 da 0,3: circa 0,3–0,4 mm su carta). */
  widthMm: number;
  /** Lunghezza in mm su cui la linea si ingrossa quando la penna atterra. */
  taperInMm: number;
  /** Lunghezza in mm su cui la linea si assottiglia quando la penna si stacca. */
  taperOutMm: number;
  /** Spessore della punta rispetto alla linea piena (0 = punta a zero, 1 = nessuna punta). */
  tipRatio: number;
}

export const DEFAULT_SIMPLE_PEN: SimplePenParams = {
  widthMm: 0.38,
  taperInMm: 0.9,
  taperOutMm: 5,
  tipRatio: 0.22,
};

function smooth01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Moltiplicatore di spessore del tratto in `u` (0..1), dal canale `width`. */
export function strokeWidthFactor(stroke: Stroke, u: number, lengthMm: number): number {
  const solved = stroke.solvedEnvelopeSplines?.width;
  if (solved) {
    const v = evaluateSolvedSegment(solved, u).value;
    if (Number.isFinite(v)) return v;
  }
  const env = stroke.envelopes?.channels.width;
  if (env) {
    const v = evaluateParamEnvelope(env, u, lengthMm).value;
    if (Number.isFinite(v)) return v;
  }
  if (stroke.widthProfile && stroke.widthProfile.length > 0) {
    // Profilo a punti: interpolazione lineare, in rapporto al primo valore.
    const prof = stroke.widthProfile;
    const ref = prof[0].widthMm || 1;
    for (let i = 1; i < prof.length; i++) {
      if (u <= prof[i].u) {
        const a = prof[i - 1];
        const b = prof[i];
        const t = (u - a.u) / Math.max(1e-9, b.u - a.u);
        return (a.widthMm + (b.widthMm - a.widthMm) * t) / ref;
      }
    }
    return prof[prof.length - 1].widthMm / ref;
  }
  return ENVELOPE_CHANNEL_META.width.defaultVal;
}

/**
 * Il contorno del tratto come anello chiuso di punti in mm (y verso l'alto,
 * come tutto hand). Un tratto più corto di un puntino diventa un dischetto.
 */
export function simplePenOutline(
  stroke: Stroke,
  params: SimplePenParams = DEFAULT_SIMPLE_PEN,
): Vec2[] {
  const spine = stroke.spine;
  if (spine.length === 0) return [];
  const lut = buildSpineArcLut(spine, 24);
  const L = lut.totalLen;
  const half = Math.max(0.01, params.widthMm) / 2;

  if (L < params.widthMm * 2.5) {
    // Puntino: la penna tocca e basta.
    const c = evalSpineAtArcLength(spine, lut, L / 2).pos;
    const r = half * 1.25;
    const ring: Vec2[] = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ring.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r });
    }
    return ring;
  }

  const n = Math.max(8, Math.min(600, Math.ceil(L / 0.35)));
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const tin = Math.min(params.taperInMm, L * 0.45);
  const tout = Math.min(params.taperOutMm, L * 0.45);
  const tip = Math.max(0, Math.min(1, params.tipRatio));
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    const sm = evalSpineAtArcLength(spine, lut, s);
    const a = tin > 1e-6 ? smooth01(s / tin) : 1;
    const b = tout > 1e-6 ? smooth01((L - s) / tout) : 1;
    const taper = tip + (1 - tip) * Math.min(a, b);
    const w = half * taper * strokeWidthFactor(stroke, L > 0 ? s / L : 0, L);
    left.push({ x: sm.pos.x + sm.normal.x * w, y: sm.pos.y + sm.normal.y * w });
    right.push({ x: sm.pos.x - sm.normal.x * w, y: sm.pos.y - sm.normal.y * w });
  }
  return [...left, ...right.reverse()];
}

/** Il contorno come attributo `d` di un `<path>` SVG (y verso il basso). */
export function simplePenPathD(
  stroke: Stroke,
  params: SimplePenParams = DEFAULT_SIMPLE_PEN,
): string {
  const ring = simplePenOutline(stroke, params);
  if (ring.length === 0) return '';
  let d = '';
  for (let i = 0; i < ring.length; i++) {
    d += `${i === 0 ? 'M' : 'L'}${ring[i].x.toFixed(3)} ${(-ring[i].y).toFixed(3)}`;
  }
  return `${d}Z`;
}
