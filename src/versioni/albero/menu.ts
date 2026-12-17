/**
 * Albero · un menu piccolo che si apre accanto a ciò che si tocca. Passando
 * sopra una voce si vede l'anteprima fantasma sul disegno (prima di cliccare).
 */

import { h } from '../../prove/kit';

export interface VoceMenu {
  testo: string;
  icona?: Node;
  scelta?: boolean;
  titolo?: string;
  /** Anteprima quando il mouse passa sopra la voce. */
  sopra?: () => void;
  fai: () => void;
}

let aperto: { el: HTMLElement; chiudi: () => void } | null = null;

export function chiudiMenu(): void {
  aperto?.chiudi();
}

/** Apre un menu sotto (o accanto a) un elemento o a un punto dello schermo. */
export function apriMenu(dove: Element | { x: number; y: number }, voci: Array<VoceMenu | string>, quandoChiude?: () => void): void {
  chiudiMenu();
  const el = h('div', { class: 'albero-menu', role: 'menu' });
  for (const v of voci) {
    if (typeof v === 'string') {
      el.append(h('div', { class: 'albero-menu-titolo' }, v));
      continue;
    }
    const voce = h('div', { class: `albero-menu-voce${v.scelta ? ' scelta' : ''}`, role: 'menuitem', tabindex: 0, title: v.titolo }, v.icona ?? null, v.testo);
    voce.addEventListener('pointerenter', () => v.sopra?.());
    voce.addEventListener('click', (ev) => {
      ev.stopPropagation();
      chiudi();
      v.fai();
    });
    voce.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        chiudi();
        v.fai();
      }
    });
    el.append(voce);
  }
  document.body.append(el);
  const r = 'getBoundingClientRect' in dove ? dove.getBoundingClientRect() : { left: dove.x, bottom: dove.y, top: dove.y, right: dove.x };
  const w = el.offsetWidth;
  const hh = el.offsetHeight;
  const x = Math.min(window.innerWidth - w - 8, r.left);
  const y = r.bottom + hh + 8 > window.innerHeight ? Math.max(8, r.top - hh - 4) : r.bottom + 4;
  el.style.left = `${Math.max(8, x)}px`;
  el.style.top = `${y}px`;
  const fuori = (ev: PointerEvent) => {
    if (!el.contains(ev.target as Node)) chiudi();
  };
  const esc = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') chiudi();
  };
  function chiudi(): void {
    if (!el.isConnected) return;
    el.remove();
    window.removeEventListener('pointerdown', fuori, true);
    window.removeEventListener('keydown', esc, true);
    aperto = null;
    quandoChiude?.();
  }
  setTimeout(() => {
    window.addEventListener('pointerdown', fuori, true);
    window.addEventListener('keydown', esc, true);
  }, 0);
  el.addEventListener('pointerleave', () => voci.forEach(() => undefined));
  aperto = { el, chiudi };
}
