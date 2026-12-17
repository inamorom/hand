/**
 * Banco USCITA: come esce il disegno. A sinistra il file vettoriale (SVG), a
 * destra l'immagine (PNG) con la penna e la carta scelte, tutti e due come
 * saranno davvero. Si scarica con un clic; i dati del disegno (la libreria
 * della grammatica) si copiano per salvarli.
 */

import { grammatica as G } from '../../../core';
import { bottone, h, num } from '../../../prove/kit';
import { PAPER_SHEET_TONES } from '../../../pen/pigment';
import { dPolilinea, inquadroDi } from '../comune';
import { disegnaInchiostro, nomePenna, svgInchiostro, valutaInchiostro } from '../penne';
import { sezione } from '../controlli';
import { raggiunte, type Stato } from '../stato';
import type { Banco, Contesto } from './tipi';

const scarica = (nome: string, blob: Blob) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

/** SVG pulito: le linee nude (spina) oppure il contorno vero della penna. */
/** Solo quello che il disegno usa: la radice e le cose che raggiunge. */
function datiDelDisegno(s2: Stato): { radice: string; libreria: G.Libreria } {
  return { radice: s2.radice, libreria: Object.fromEntries(raggiunte(s2.libreria, s2.radice).map((k) => [k, s2.libreria[k]])) };
}

export function svgDelDisegno(st: Stato, tipo: 'contorno' | 'spina', margine: number, sfondo: boolean): string {
  const ris = G.valuta(st.libreria, st.radice, { seme: st.seme, penna: st.tratto.penna });
  if (tipo === 'contorno') return svgInchiostro(ris.strokes, st.tratto, sfondo ? PAPER_SHEET_TONES[st.tratto.tono].hex : 'none', margine);
  const b = inquadroDi(ris, false, margine);
  const linee = ris.tratti.filter((t) => !t.costruzione).map((t) => `<path d="${dPolilinea(t.punti)}"/>`).join('\n');
  const n = (x: number) => Math.round(x * 1000) / 1000;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(b.width)}mm" height="${n(b.height)}mm" viewBox="${n(b.x)} ${n(-(b.y + b.height))} ${n(b.width)} ${n(b.height)}">
${sfondo ? `<rect x="${n(b.x)}" y="${n(-(b.y + b.height))}" width="${n(b.width)}" height="${n(b.height)}" fill="${PAPER_SHEET_TONES[st.tratto.tono].hex}"/>` : ''}
<g fill="none" stroke="#111214" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round">
${linee}
</g>
</svg>`;
}

export function bancoUscita(ctx: Contesto): Banco {
  const { store } = ctx;
  const opz = { svg: 'contorno' as 'contorno' | 'spina', margine: 6, pxmm: 12, sfondo: true };
  const imgSvg = h('img', { class: 'banco-uscita-img', alt: 'Anteprima del file SVG' });
  const tela = h('canvas', { class: 'banco-uscita-tela' });
  const infoSvg = h('span', { class: 'banco-muto' });
  const infoPng = h('span', { class: 'banco-muto' });
  const centro = h('div', { class: 'banco-uscita' },
    h('figure', {}, h('figcaption', {}, h('b', {}, 'SVG'), ' vettore ', infoSvg), h('div', { class: 'banco-uscita-quadro' }, imgSvg)),
    h('figure', {}, h('figcaption', {}, h('b', {}, 'PNG'), ' immagine ', infoPng), h('div', { class: 'banco-uscita-quadro' }, tela)));
  const attrezzi = h('div', { class: 'banco-attrezzi' });
  let firma = '';
  let lavoro = 0;
  let ultimo = '';

  function anteprime(st: Stato): void {
    const mio = ++lavoro;
    window.setTimeout(() => {
      if (mio !== lavoro) return;
      const testo = svgDelDisegno(st, opz.svg, opz.margine, opz.sfondo);
      const blob = new Blob([testo], { type: 'image/svg+xml' });
      if (imgSvg.src) URL.revokeObjectURL(imgSvg.src);
      imgSvg.src = URL.createObjectURL(blob);
      const m = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(testo);
      infoSvg.textContent = `${m ? `${num(Number(m[1]), 0)} × ${num(Number(m[2]), 0)} mm · ` : ''}${Math.max(1, Math.round(blob.size / 1024))} kB`;
      const ris = G.valuta(st.libreria, st.radice, { seme: st.seme, penna: st.tratto.penna });
      const b = inquadroDi(ris, false, opz.margine);
      const quadro = tela.parentElement?.getBoundingClientRect();
      const k = Math.min(((quadro?.width ?? 500) - 20) / b.width, ((quadro?.height ?? 500) - 20) / b.height);
      disegnaInchiostro(tela, ris.strokes, b, st.tratto, Math.max(40, b.width * k), Math.max(40, b.height * k));
      infoPng.textContent = `${Math.round(b.width * opz.pxmm)} × ${Math.round(b.height * opz.pxmm)} px · ${nomePenna(st.tratto.penna)}`;
    }, 40);
  }

  function costruisci(st: Stato): void {
    const scelta = <T extends string | number | boolean>(valori: Array<[T, string]>, ora: T, quando: (v: T) => void) =>
      h('div', { class: 'banco-chips' }, ...valori.map(([v, t]) => bottone(t, () => { quando(v); firma = ''; ctx.ridisegnaAttrezzi(); }, `banco-chip${v === ora ? ' scelta' : ''}`)));
    attrezzi.replaceChildren(
      sezione('SVG', '#111214',
        scelta<'contorno' | 'spina'>([['contorno', 'contorno della penna'], ['spina', 'linee nude (spina)']], opz.svg, (v) => (opz.svg = v)),
        bottone('⤓ scarica SVG', () => scarica(`${st.radice}.svg`, new Blob([svgDelDisegno(store.get(), opz.svg, opz.margine, opz.sfondo)], { type: 'image/svg+xml' })), 'banco-tasto acceso grande')),
      sezione('PNG', '#111214',
        h('div', { class: 'banco-chips' }, h('span', { class: 'banco-muto' }, 'punti per mm')),
        scelta<number>([[4, '4'], [8, '8'], [12, '12'], [24, '24 (stampa)']], opz.pxmm, (v) => (opz.pxmm = v)),
        bottone('⤓ scarica PNG', () => {
          const s2 = store.get();
          const ris = G.valuta(s2.libreria, s2.radice, { seme: s2.seme, penna: s2.tratto.penna });
          const b = inquadroDi(ris, false, opz.margine);
          const c = document.createElement('canvas');
          disegnaInchiostro(c, ris.strokes, b, s2.tratto, b.width * opz.pxmm, b.height * opz.pxmm, 1);
          if (!opz.sfondo) {
            // Senza fondo: il bianco della carta diventa trasparente.
            const x = c.getContext('2d');
            if (x) {
              const img = x.getImageData(0, 0, c.width, c.height);
              for (let i = 0; i < img.data.length; i += 4) {
                const lum = (img.data[i] + img.data[i + 1] + img.data[i + 2]) / 3;
                img.data[i + 3] = Math.round(255 - lum);
                img.data[i] = img.data[i + 1] = img.data[i + 2] = 17;
              }
              x.putImageData(img, 0, 0);
            }
          }
          c.toBlob((bl) => bl && scarica(`${s2.radice}.png`, bl), 'image/png');
        }, 'banco-tasto acceso grande')),
      sezione('Foglio', '#111214',
        scelta<boolean>([[true, 'con il fondo della carta'], [false, 'senza fondo']], opz.sfondo, (v) => (opz.sfondo = v)),
        scelta<number>([[0, 'margine 0'], [3, '3 mm'], [6, '6 mm'], [12, '12 mm']], opz.margine, (v) => (opz.margine = v))),
      sezione('Dati', '#3b5bdb',
        bottone('⧉ copia i dati del disegno', () => {
          const testo = JSON.stringify(datiDelDisegno(store.get()), null, 2);
          void navigator.clipboard?.writeText(testo).catch(() => undefined);
          (window as unknown as { __BANCO_DATI__?: string }).__BANCO_DATI__ = testo;
        }, 'banco-tasto'),
        bottone('⤓ scarica i dati (JSON)', () => {
          const s2 = store.get();
          scarica(`${s2.radice}.json`, new Blob([JSON.stringify(datiDelDisegno(s2), null, 2)], { type: 'application/json' }));
        }, 'banco-link')),
    );
    void valutaInchiostro;
  }

  return {
    id: 'uscita',
    centro,
    attrezzi,
    aggiorna(st) {
      const f = JSON.stringify(opz);
      if (f !== firma) {
        firma = f;
        costruisci(st);
      }
      const chiave = JSON.stringify([opz, st.tratto, st.radice, st.seme]);
      if (chiave !== ultimo || (centro as unknown as { lib?: unknown }).lib !== st.libreria) {
        ultimo = chiave;
        (centro as unknown as { lib?: unknown }).lib = st.libreria;
        anteprime(st);
      }
    },
    ridisegna: () => {
      firma = '';
    },
  };
}
