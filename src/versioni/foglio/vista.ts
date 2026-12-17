/** La vista sul foglio: millimetri (y in su) ↔ pixel dello schermo. Zoom e pan. */

export interface Vista {
  /** Centro della vista in mm. */
  cx: number;
  cy: number;
  /** Pixel per millimetro. */
  scala: number;
  larghezza: number;
  altezza: number;
  sx(x: number): number;
  sy(y: number): number;
  mx(px: number): number;
  my(py: number): number;
}

export function vista(cx: number, cy: number, scala: number, larghezza: number, altezza: number): Vista {
  return {
    cx,
    cy,
    scala,
    larghezza,
    altezza,
    sx: (x) => larghezza / 2 + (x - cx) * scala,
    sy: (y) => altezza / 2 - (y - cy) * scala,
    mx: (px) => cx + (px - larghezza / 2) / scala,
    my: (py) => cy - (py - altezza / 2) / scala,
  };
}

/** Una vista che mostra tutto il riquadro, lasciando spazio ai bordi (barra a sinistra, titolo in alto). */
export function inquadra(r: { x0: number; y0: number; x1: number; y1: number }, larghezza: number, altezza: number, margini = { s: 90, d: 60, su: 90, giu: 70 }): Vista {
  const w = Math.max(4, r.x1 - r.x0);
  const h = Math.max(4, r.y1 - r.y0);
  const aw = Math.max(100, larghezza - margini.s - margini.d);
  const ah = Math.max(100, altezza - margini.su - margini.giu);
  const scala = Math.min(aw / w, ah / h, 16);
  // Il centro dello spazio libero, riportato in mm.
  const pxc = margini.s + aw / 2;
  const pyc = margini.su + ah / 2;
  const cx = (r.x0 + r.x1) / 2 - (pxc - larghezza / 2) / scala;
  const cy = (r.y0 + r.y1) / 2 + (pyc - altezza / 2) / scala;
  return vista(cx, cy, scala, larghezza, altezza);
}
