/**
 * Il disegno: lo stesso foglio per tutte e tre le interfacce di prova.
 * Valuta l'oggetto scelto con il motore degli oggetti (`objects.ts`) e lo
 * mostra con la penna semplice, nero su bianco.
 */

import {
  buildSpineArcLut,
  evalSpineAtArcLength,
  evaluateObject,
  type EvaluatedObjectResult,
  type ObjectLibrary,
  type Stroke,
  type Vec2,
} from '../core';
import { h, s } from './controlli';
import { simplePenPathD } from './penna';
import type { Selezione, Stato } from './stato';

export type Colpo =
  | {
      tipo: 'tratto';
      objectId: string;
      instancePath: string;
      /** La regola che ha attaccato questo tratto, e l'oggetto composto che la contiene. */
      regola?: { objectId: string; ruleId: string };
      puntoMm: Vec2;
    }
  | { tipo: 'vuoto'; puntoMm: Vec2 };

export interface Disegno {
  el: HTMLElement;
  svg: SVGSVGElement;
  /** Strato libero sopra il disegno, in mm, per le maniglie delle interfacce. */
  sopra: SVGGElement;
  aggiorna(stato: Stato): EvaluatedObjectResult;
  risultato(): EvaluatedObjectResult | null;
  suColpo(fn: ((c: Colpo, ev: MouseEvent) => void) | null): void;
  /** Da pixel dello schermo a mm del foglio (y verso l'alto). */
  aMm(ev: { clientX: number; clientY: number }): Vec2;
  /** Da mm del foglio a pixel dentro `el`. */
  aPixel(p: Vec2): { x: number; y: number };
  /** mm per pixel alla scala attuale. */
  mmPerPixel(): number;
  /** Tiene ferma l'inquadratura (durante un trascinamento sul foglio). */
  bloccaVista(blocca: boolean): void;
}

/** Variazione spenta: una linea guardata da sola si vede così com'è disegnata. */
export const SENZA_VARIAZIONE = {
  scale: { base: 1, mode: 'fixed' as const },
  lengthScale: { base: 1, mode: 'fixed' as const },
  bendDeg: { base: 0, mode: 'fixed' as const },
  controlPointWobbleMm: { base: 0, mode: 'fixed' as const },
  wobbleNormalMm: { base: 0, mode: 'fixed' as const },
  widthScale: { base: 1, mode: 'fixed' as const },
  sideScale: { base: 1, mode: 'fixed' as const },
};

function spinePathD(stroke: Stroke): string {
  let d = '';
  stroke.spine.forEach((c, i) => {
    if (i === 0) d += `M${c.p0.x.toFixed(3)} ${(-c.p0.y).toFixed(3)}`;
    d += `C${c.p1.x.toFixed(3)} ${(-c.p1.y).toFixed(3)} ${c.p2.x.toFixed(3)} ${(-c.p2.y).toFixed(3)} ${c.p3.x.toFixed(3)} ${(-c.p3.y).toFixed(3)}`;
  });
  return d;
}

/** Trova la regola che ha messo lì un'istanza, risalendo agli oggetti che la contengono. */
export function regolaDiIstanza(
  lib: ObjectLibrary,
  res: EvaluatedObjectResult,
  instancePath: string,
): { objectId: string; ruleId: string } | undefined {
  const conn = res.connections.find((c) => c.childInstancePath === instancePath);
  if (!conn?.viaRuleId) return undefined;
  let path: string | undefined = instancePath;
  while (path) {
    const inst = res.instances.find((i) => i.instancePath === path);
    const def = inst ? lib[inst.objectId] : undefined;
    if (def?.kind === 'composite' && def.rules.some((r) => r.id === conn.viaRuleId)) {
      return { objectId: def.id, ruleId: conn.viaRuleId };
    }
    const taglio = path.lastIndexOf('/');
    path = taglio > 0 ? path.slice(0, taglio) : undefined;
  }
  const radice = lib[res.rootId];
  if (radice?.kind === 'composite' && radice.rules.some((r) => r.id === conn.viaRuleId)) {
    return { objectId: radice.id, ruleId: conn.viaRuleId };
  }
  return undefined;
}

function evidenziato(sel: Selezione | null, lib: ObjectLibrary, stroke: Stroke, res: EvaluatedObjectResult): boolean {
  if (!sel) return false;
  const objectId = stroke.meta?.module;
  if (sel.tipo === 'oggetto' || sel.tipo === 'corona') return objectId === sel.objectId;
  const r = regolaDiIstanza(lib, res, stroke.meta?.groupId ?? '');
  return !!r && r.objectId === sel.objectId && r.ruleId === sel.ruleId;
}

export function creaDisegno(): Disegno {
  const svg = s('svg', { class: 'foglio', role: 'img', 'aria-label': 'Il disegno' });
  const gSfondo = s('g');
  const gAloni = s('g', { class: 'aloni' });
  const gTratti = s('g', { class: 'tratti' });
  const gAperture = s('g', { class: 'aperture' });
  const gColpi = s('g', { class: 'colpi' });
  const sopra = s('g', { class: 'sopra' });
  svg.append(gSfondo, gAloni, gTratti, gAperture, gColpi, sopra);
  const avvisi = h('div', { class: 'foglio-avvisi' });
  const scala = h('div', { class: 'foglio-scala' });
  const el = h('div', { class: 'foglio-cornice' }, svg, scala, avvisi);

  let ultimo: EvaluatedObjectResult | null = null;
  let suColpo: ((c: Colpo, ev: MouseEvent) => void) | null = null;
  let vista = { x: -60, y: -60, w: 120, h: 120 };
  let vistaBloccata = false;

  const aMm = (ev: { clientX: number; clientY: number }): Vec2 => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };
  const aPixel = (p: Vec2) => {
    const ctm = svg.getScreenCTM();
    const r = el.getBoundingClientRect();
    if (!ctm) return { x: 0, y: 0 };
    const q = new DOMPoint(p.x, -p.y).matrixTransform(ctm);
    return { x: q.x - r.left, y: q.y - r.top };
  };
  const mmPerPixel = () => {
    const ctm = svg.getScreenCTM();
    return ctm && ctm.a > 0 ? 1 / ctm.a : 0.2;
  };

  svg.addEventListener('click', (ev) => {
    if (!suColpo || !ultimo) return;
    const t = ev.target as Element;
    const strokeId = t.getAttribute?.('data-stroke');
    const puntoMm = aMm(ev);
    if (strokeId) {
      const stroke = ultimo.strokes.find((x) => x.id === strokeId);
      if (stroke?.meta?.module) {
        suColpo(
          {
            tipo: 'tratto',
            objectId: stroke.meta.module,
            instancePath: stroke.meta.groupId ?? '',
            regola: regolaDiIstanza(statoCorrente!.libreria, ultimo, stroke.meta.groupId ?? ''),
            puntoMm,
          },
          ev,
        );
        return;
      }
    }
    if (t === svg || t.closest('.colpi, .tratti, .aloni') || t.hasAttribute('data-sfondo')) {
      suColpo({ tipo: 'vuoto', puntoMm }, ev);
    }
  });

  let statoCorrente: Stato | null = null;

  const aggiorna = (stato: Stato): EvaluatedObjectResult => {
    statoCorrente = stato;
    const daSola = stato.libreria[stato.radice]?.kind === 'primitive';
    const res = evaluateObject(stato.libreria, stato.radice, {
      seed: stato.seme,
      maxStrokes: 900,
      ...(daSola ? { rootVariationOverride: SENZA_VARIAZIONE } : {}),
    });
    ultimo = res;

    // Vista: il disegno intero con un margine, mai più stretta di 60 mm.
    const b = res.boundsMm;
    const margine = 10;
    const w = Math.max(60, b.width + margine * 2);
    const hh = Math.max(60, b.height + margine * 2);
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (!vistaBloccata) vista = { x: cx - w / 2, y: -(cy + hh / 2), w, h: hh };
    svg.setAttribute('viewBox', `${vista.x} ${vista.y} ${vista.w} ${vista.h}`);
    gSfondo.replaceChildren(
      s('rect', { x: vista.x, y: vista.y, width: vista.w, height: vista.h, fill: '#FFFFFF', 'data-sfondo': '1' }),
    );

    const aloni: SVGElement[] = [];
    const tratti: SVGElement[] = [];
    const colpi: SVGElement[] = [];
    for (const stroke of res.strokes) {
      const d = simplePenPathD(stroke, stato.penna);
      if (!d) continue;
      if (evidenziato(stato.selezione, stato.libreria, stroke, res)) {
        aloni.push(s('path', { d: spinePathD(stroke), class: 'alone' }));
      }
      tratti.push(s('path', { d, fill: stroke.inkColor || '#111214' }));
      const nome = stato.libreria[stroke.meta?.module ?? '']?.name;
      colpi.push(
        s('path', { d: spinePathD(stroke), class: 'colpo', 'data-stroke': stroke.id },
          nome ? s('title', {}, nome) : null),
      );
    }
    gAloni.replaceChildren(...aloni);
    gTratti.replaceChildren(...tratti);
    gColpi.replaceChildren(...colpi);

    // Aperture: i giunti con il numero dell'apertura a cui sono attaccati, e le aperture libere.
    const segni: SVGElement[] = [];
    if (stato.mostraAperture) {
      const r = Math.max(0.55, vista.w / 125);
      for (const conn of res.connections) {
        // Il numero dell'apertura sta sulla linea attaccata, poco dopo il suo inizio:
        // attorno a un puntino con tante aperture i numeri non si coprono.
        const figlio = res.strokes.find((x) => x.id === conn.childStrokeId);
        let q = conn.pos;
        if (figlio && figlio.spine.length > 0) {
          const lut = buildSpineArcLut(figlio.spine, 16);
          q = evalSpineAtArcLength(figlio.spine, lut, Math.min(lut.totalLen * 0.5, r * 5.5)).pos;
        }
        const pari = conn.targetOpeningIndex % 2 === 0;
        segni.push(
          s('circle', { cx: q.x, cy: -q.y, r, class: `apertura occupata ${pari ? 'pari' : 'dispari'}` }),
          s('text', { x: q.x, y: -q.y + r * 0.38, class: 'apertura-num', 'font-size': r * 1.15 }, String(conn.targetOpeningIndex)),
        );
      }
      for (const o of res.openings) {
        if (o.occupied) continue;
        segni.push(
          s('circle', { cx: o.pos.x, cy: -o.pos.y, r: r * 0.7, class: 'apertura libera' }, s('title', {}, `Apertura libera: ${o.label}`)),
        );
      }
    }
    gAperture.replaceChildren(...segni);

    scala.replaceChildren(h('span', { class: 'scala-barra' }), h('span', {}, '10 mm'));
    const barra = scala.firstElementChild as HTMLElement;
    requestAnimationFrame(() => {
      barra.style.width = `${(10 / mmPerPixel()).toFixed(1)}px`;
    });

    avvisi.replaceChildren(
      ...res.warnings.slice(0, 3).map((w) => h('div', { class: 'avviso' }, w)),
    );
    return res;
  };

  return {
    el,
    svg,
    sopra,
    aggiorna,
    risultato: () => ultimo,
    suColpo: (fn) => {
      suColpo = fn;
    },
    aMm,
    aPixel,
    mmPerPixel,
    bloccaVista: (b) => {
      vistaBloccata = b;
    },
  };
}
