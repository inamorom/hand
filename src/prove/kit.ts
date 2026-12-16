/**
 * Piccoli attrezzi per costruire la pagina: elementi HTML e SVG, bottoni.
 */

type Figlio = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | undefined> | null = null,
  ...figli: Figlio[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === false) continue;
      if (k === 'class') el.className = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const f of figli) {
    if (f === null || f === undefined || f === false) continue;
    el.append(f);
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | undefined> = {},
  ...figli: Array<Node | string | null>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined) el.setAttribute(k, String(v));
  }
  for (const f of figli) if (f !== null) el.append(f);
  return el;
}

export function bottone(testo: string, onClick: (ev: MouseEvent) => void, classe = '', titolo = ''): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `btn ${classe}`.trim(), title: titolo || undefined }, testo);
  b.addEventListener('click', onClick);
  return b;
}

/** Il punto di un evento del mouse nelle coordinate di un SVG. */
export function puntoIn(svg: SVGSVGElement, ev: { clientX: number; clientY: number }): { x: number; y: number } {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

/** Trascinamento col puntatore su un elemento; `muovi` riceve ogni spostamento. */
export function trascina(
  el: Element,
  inizia: (ev: PointerEvent) => boolean | void,
  muovi: (ev: PointerEvent) => void,
  fine?: (ev: PointerEvent) => void,
): void {
  el.addEventListener('pointerdown', (e) => {
    const ev = e as PointerEvent;
    if (ev.button !== 0) return;
    if (inizia(ev) === false) return;
    (el as Element & { setPointerCapture(id: number): void }).setPointerCapture(ev.pointerId);
    const su = (x: Event) => muovi(x as PointerEvent);
    const giu = (x: Event) => {
      el.removeEventListener('pointermove', su);
      el.removeEventListener('pointerup', giu);
      el.removeEventListener('pointercancel', giu);
      fine?.(x as PointerEvent);
    };
    el.addEventListener('pointermove', su);
    el.addEventListener('pointerup', giu);
    el.addEventListener('pointercancel', giu);
  });
}

/** Un numero come lo scrive la pagina: virgola, al più due decimali. */
export const num = (n: number, decimali = 2): string => {
  const f = 10 ** decimali;
  return (Math.round(n * f) / f).toString().replace('.', ',');
};

/** Legge un numero scritto con la virgola o col punto. */
export function leggiNumero(testo: string): number | null {
  const t = testo.trim().replace(',', '.');
  if (t === '' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
