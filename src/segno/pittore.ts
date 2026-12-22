/** Le linee sulla tela del browser. Il contorno di ogni tratto si calcola una volta e resta: spostarsi e ingrandire non costano niente. */

import type { TrattoDelSegno } from './calcolo';
import { contorno, larghezzaPenna } from './inchiostro';
import type { Inchiostro } from './stato';
import type { Vista } from './vista';

const contorni = new WeakMap<object, { mm: number; via: Path2D }>();
const assi = new WeakMap<object, Path2D>();

export const inMmSullaTela = (ctx: CanvasRenderingContext2D, v: Vista, dpr: number): void => ctx.setTransform(v.k * dpr, 0, 0, -v.k * dpr, v.ox * dpr, v.oy * dpr);

/** Riempie i tratti con lo spessore della penna, mai piu' sottili di `almeno` pixel. Il colore lo mette chi chiama. */
export function stendiLinee(ctx: CanvasRenderingContext2D, tratti: TrattoDelSegno[], v: Vista, dpr: number, i: Inchiostro, almeno = 1.3): void {
  inMmSullaTela(ctx, v, dpr);
  for (const t of tratti) {
    const mm = Math.max(larghezzaPenna(i, t.stroke?.penId), almeno / v.k);
    // Entro un 8% e' lo stesso contorno: mentre si ingrandisce non si rifa' a ogni passo.
    let c = contorni.get(t.punti);
    if (!c || Math.abs(c.mm / mm - 1) > 0.08) {
      const via = new Path2D();
      contorno(t, mm).forEach((p, k) => (k ? via.lineTo(p.x, p.y) : via.moveTo(p.x, p.y)));
      via.closePath();
      c = { mm, via };
      contorni.set(t.punti, c);
    }
    ctx.fill(c.via);
  }
}

/** Una linea semplice al centro dei tratti: per gli aloni e per le ombre di come varia. */
export function ripassa(ctx: CanvasRenderingContext2D, tratti: TrattoDelSegno[], v: Vista, dpr: number, px: number): void {
  inMmSullaTela(ctx, v, dpr);
  ctx.lineWidth = px / v.k;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const t of tratti) {
    let via = assi.get(t.punti);
    if (!via) {
      via = new Path2D();
      t.punti.forEach((p, k) => (k ? via?.lineTo(p.x, p.y) : via?.moveTo(p.x, p.y)));
      assi.set(t.punti, via);
    }
    ctx.stroke(via);
  }
}
