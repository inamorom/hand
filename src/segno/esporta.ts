/** Cosa esce dalla pagina: un SVG pulito in millimetri, un PNG con la carta o senza. */

import type { EvaluatedStroke, Stroke } from '../core/types';
import { contoursToSvgPath } from '../pen/exportSvg';
import { stendi } from './inchiostro';
import type { Riquadro } from './vista';

const n = (x: number): string => (Math.round(x * 1000) / 1000).toString();

const testa = (r: Riquadro, titolo: string, carta: string | null): string => {
  const l = r.x1 - r.x0;
  const a = r.y1 - r.y0;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n(l)}mm" height="${n(a)}mm" viewBox="0 0 ${n(l)} ${n(a)}">\n<title>${titolo.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>\n${carta ? `<rect width="${n(l)}" height="${n(a)}" fill="${carta}"/>\n` : ''}`;
};

/** Le linee pure: una curva di Bézier per tratto, per Rhino, Illustrator o un plotter. */
export function svgLinee(strokes: Stroke[], r: Riquadro, titolo: string, larghezza: (s: Stroke) => number): string {
  const X = (x: number): string => n(x - r.x0);
  const Y = (y: number): string => n(r.y1 - y);
  const corpo = strokes
    .filter((s) => s.spine.length > 0)
    .map((s) => {
      let d = `M${X(s.spine[0].p0.x)} ${Y(s.spine[0].p0.y)}`;
      for (const b of s.spine) d += `C${X(b.p1.x)} ${Y(b.p1.y)} ${X(b.p2.x)} ${Y(b.p2.y)} ${X(b.p3.x)} ${Y(b.p3.y)}`;
      return `<path d="${d}" stroke-width="${n(larghezza(s))}"/>`;
    });
  return `${testa(r, titolo, null)}<g fill="none" stroke="#111214" stroke-linecap="round" stroke-linejoin="round">\n${corpo.join('\n')}\n</g>\n</svg>\n`;
}

/** Il contorno vero della penna. Le penne a grana portano con se' un'immagine. */
export function svgPenna(ev: EvaluatedStroke[], r: Riquadro, titolo: string, carta: string | null): string {
  const corpo = ev.map((e) => {
    const pezzi = e.rasterLayers.map((l) => {
      const c = document.createElement('canvas');
      c.width = l.widthPx;
      c.height = l.heightPx;
      c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(l.rgba), l.widthPx, l.heightPx), 0, 0);
      const b = l.boundsMm;
      return `<image x="${n(b.x - r.x0)}" y="${n(r.y1 - b.y - b.height)}" width="${n(b.width)}" height="${n(b.height)}" preserveAspectRatio="none" href="${c.toDataURL('image/png')}"${l.blendMode === 'normal' ? '' : ' style="mix-blend-mode:multiply"'}/>`;
    });
    for (const c of e.contours) {
      const d = contoursToSvgPath(c.rings.map((q) => q.map((p) => ({ x: p.x - r.x0, y: p.y }))), 3, r.y1);
      if (d) pezzi.push(`<path d="${d}" fill="${c.fill}"${c.opacity < 0.999 ? ` fill-opacity="${n(c.opacity)}"` : ''}${c.blendMode === 'multiply' ? ' style="mix-blend-mode:multiply"' : ''}/>`);
    }
    return `<g>${pezzi.join('')}</g>`;
  });
  return `${testa(r, titolo, carta)}${corpo.join('\n')}\n</svg>\n`;
}

/** Il disegno su una tela, alla grandezza vera: `pxPerMm` pixel per millimetro. */
export function tela(ev: EvaluatedStroke[], r: Riquadro, pxPerMm: number, carta: string | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round((r.x1 - r.x0) * pxPerMm);
  c.height = Math.round((r.y1 - r.y0) * pxPerMm);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  if (carta) {
    ctx.fillStyle = carta;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  stendi(ctx, ev, (x) => (x - r.x0) * pxPerMm, (y) => (r.y1 - y) * pxPerMm, pxPerMm);
  return c;
}

interface Scaricatore {
  save(q: { filename: string; data: Blob }): Promise<unknown>;
}

/** Consegna il file. Dentro claude.ai la pagina non puo' scaricare da sola: chiede al visore, che puo' anche dire di no. */
export async function scarica(nome: string, dati: Blob | string, tipo = 'text/plain'): Promise<boolean> {
  const blob = typeof dati === 'string' ? new Blob([dati], { type: tipo }) : dati;
  const casa = (window as unknown as { claude?: { use?: (n: string) => Promise<Scaricatore | null> } }).claude;
  if (casa?.use) {
    try {
      const d = await casa.use('downloads');
      if (d) {
        await d.save({ filename: nome, data: blob });
        return true;
      }
    } catch {
      return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

/** Un nome di file che ogni computer accetta. */
export const nomeFile = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'hand';
