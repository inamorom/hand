/** Cosa esce dalla pagina: le linee pure scritte qui, il resto con l'esportazione comune. */

import type { Stroke } from '../core/types';
import type { SceneExportRequest } from '../pen/exportScene';
import { inchiostra } from './inchiostro';
import type { Inchiostro } from './stato';
import type { Riquadro } from './vista';

const n = (x: number): string => (Math.round(x * 1000) / 1000).toString();

const testa = (r: Riquadro, titolo: string): string => {
  const l = r.x1 - r.x0;
  const a = r.y1 - r.y0;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n(l)}mm" height="${n(a)}mm" viewBox="0 0 ${n(l)} ${n(a)}">\n<title>${titolo.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>\n`;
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
  return `${testa(r, titolo)}<g fill="none" stroke="#111214" stroke-linecap="round" stroke-linejoin="round">\n${corpo.join('\n')}\n</g>\n</svg>\n`;
}

/**
 * Il lavoro come lo vuole l'esportazione comune (`src/pen/exportScene.ts`), la stessa di
 * tutte le pagine: SVG in millimetri con immagini compresse, PNG con i dpi scritti dentro.
 * Il foglio esce grande com'e'; un segno da solo prende la grandezza del suo inchiostro.
 */
export function richiesta(q: { nome: string; tratti: Stroke[]; riquadro: Riquadro; intero: boolean; inchiostro: Inchiostro; carta: boolean; dpi: number; saltati?: Set<string> }): SceneExportRequest {
  const { x0, y0, x1, y1 } = q.riquadro;
  return {
    name: q.nome,
    scene: { id: 'hand', title: q.nome, subtitle: '', boundsMm: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, strokes: q.tratti.map((s, order) => ({ ...s, order })) },
    evaluate: (finezza) =>
      q.tratti.flatMap((s) => {
        try {
          return [inchiostra(s, q.inchiostro, finezza)];
        } catch (e) {
          console.warn('tratto saltato', s.id, e);
          q.saltati?.add(s.id);
          return [];
        }
      }),
    sheetTone: q.inchiostro.tono,
    paperConfig: { kind: q.inchiostro.carta, sheetTone: q.inchiostro.tono },
    dpi: q.dpi,
    paddingMm: q.intero ? 0 : 8,
    frame: q.intero ? 'sheet' : 'ink',
    paper: q.carta,
  };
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
