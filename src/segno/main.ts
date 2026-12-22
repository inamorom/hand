/** Si accende la pagina: bottoni e campi portano alle azioni, il lavoro si salva da solo. */

import './segno.css';
import { PROVENANCE_MAP } from '../studio/provenance';
import { apriLavoro, fai, scritto } from './azioni';
import './mani';
import { avviso, chiedi, mano, palco, q, radice, riprendi, riscrivi, vista, viste } from './pagina';
import { maniglie, presa } from './palco';
import { leggiLavoro } from './stato';
import { F, S, ascolta, doc, memoria, mossa, storia, ui } from './ui';
import { X, Y, esc } from './vista';

const file = q<HTMLInputElement>('input[type=file]');

radice.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-fa]');
  if (!b || (b as HTMLButtonElement).disabled) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  fai(b.dataset.fa ?? '');
});

radice.addEventListener('input', (e) => {
  const i = e.target as HTMLInputElement;
  if (i.type !== 'range') return;
  const id = i.dataset.in ?? '';
  const fn = scritto(id, i.value);
  if (!fn) return;
  mano.ferma = true;
  storia.segue(fn);
  const o = i.parentElement?.querySelector('output');
  if (o) o.textContent = id === 'diversi' || id === 'varia' ? `${Math.round(Number(i.value) * 100)}%` : `${Math.round(Number(i.value) * 100) / 100}`;
});
radice.addEventListener('change', (e) => {
  const i = e.target as HTMLInputElement;
  if (i === file) return;
  if (i.type === 'range') {
    mano.ferma = false;
    storia.fissa();
    chiedi('tutto');
    return;
  }
  const fn = scritto(i.dataset.in ?? '', i.value);
  if (fn) storia.cambia(fn);
  // Un numero che non si legge torna com'era, non resta li' a mentire.
  riscrivi();
  chiedi('tutto');
});

function apriTesto(t: string): void {
  try {
    apriLavoro(leggiLavoro(t));
  } catch (e) {
    avviso((e as Error).message);
  }
  chiedi('tutto');
}
file.addEventListener('change', async () => {
  const f = file.files?.[0];
  file.value = '';
  if (f) apriTesto(await f.text());
});
radice.addEventListener('dragover', (e) => e.preventDefault());
radice.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f) apriTesto(await f.text());
});

// --- Salvare da solo ----------------------------------------------------------------------

const salvato = q<HTMLElement>('.salvato');
let daSalvare = 0;
function salva(): void {
  clearTimeout(daSalvare);
  daSalvare = 0;
  const si = memoria.salva(doc());
  if (!si && salvato.textContent !== 'non salvato') avviso('Qui non riesco a salvare da solo: usa "Salva come file" nel menu.');
  salvato.textContent = si ? 'salvato' : 'non salvato';
}
ascolta((fermo) => {
  chiedi(fermo ? 'tutto' : 'palco');
  if (fermo) {
    clearTimeout(daSalvare);
    daSalvare = window.setTimeout(salva, 400);
  }
});
window.addEventListener('pagehide', () => {
  if (daSalvare) salva();
});
// Lo stesso lavoro aperto in due schede: qui arriva quello che si e' fatto di la', e Annulla lo toglie.
window.addEventListener('storage', (e) => {
  if (e.key !== `hand.lavoro.${doc().id}` || !e.newValue || mano.ferma || daSalvare) return;
  const l = memoria.apri(doc().id);
  if (l && JSON.stringify(l) !== JSON.stringify(doc())) {
    storia.cambia(() => l);
    clearTimeout(daSalvare);
    daSalvare = 0;
    avviso('Aggiornato da un\'altra scheda.');
  }
});

// --- Chi ha chiesto cosa --------------------------------------------------------------------

const perche = q<HTMLElement>('.perche');
radice.addEventListener('pointerover', (e) => {
  const b = ui.provenienza ? (e.target as Element).closest<HTMLElement>('[data-prov]') : null;
  perche.hidden = !b;
  if (!b) return;
  const s = PROVENANCE_MAP[b.dataset.prov as keyof typeof PROVENANCE_MAP];
  perche.innerHTML = `<b style="color:${s.color}">${esc(s.label)}</b> ${esc(b.dataset.provReason ?? '')}`;
});

let misura = 0;
new ResizeObserver(() => {
  // Il pannello che cresce non sposta il disegno, se il disegno ci sta ancora. Si riparte solo se cambia la finestra.
  if (misura !== window.innerWidth) viste.clear();
  else riprendi();
  misura = window.innerWidth;
  chiedi('tutto');
}).observe(palco);
chiedi('tutto');

/** Per le prove automatiche. */
Object.assign(window, {
  __SEGNO__: {
    doc, storia, S, F, ui, vista,
    maniglie: () => maniglie(vista(), palco.clientWidth, palco.clientHeight),
    presa: (id: string) => {
      const m = mossa(id);
      const p = m && presa(m);
      const v = vista();
      return p ? { x: X(v, p.x), y: Y(v, p.y) } : null;
    },
  },
});
