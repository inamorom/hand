// Fase 2: quali variabili usano davvero i disegni scritti finora, e con quale Valore.
// Uso: npx vite-node inventario-uso.ts
import { CORONE } from '/home/user/hand/src/prove/grammatica/disegni/corone';
import { FIORI } from '/home/user/hand/src/prove/grammatica/disegni/fiori';
import { INVENTATI } from '/home/user/hand/src/prove/grammatica/disegni/inventati';
import { NASTRO } from '/home/user/hand/src/prove/grammatica/disegni/nastro';
import { PRATO } from '/home/user/hand/src/prove/grammatica/disegni/prato';
import type { Libreria } from '/home/user/hand/src/prove/grammatica/tipi';

const disegni: Record<string, Libreria> = { fiori: FIORI, corone: CORONE, nastro: NASTRO, prato: PRATO, inventati: INVENTATI };
const conta = new Map<string, Set<string>>(); // variabile → disegni che la usano
const modi = new Map<string, Map<string, number>>(); // variabile → modo del Valore → quante volte
const visto = new Set<unknown>();
const segna = (variabile: string, disegno: string, v?: unknown) => {
  if (!conta.has(variabile)) conta.set(variabile, new Set());
  conta.get(variabile)!.add(disegno);
  if (v === undefined) return;
  const modo = typeof v !== 'object' || v === null ? 'fisso' : 'turno' in v ? 'a turno' : 'posizione' in v ? 'per ordine' : Array.isArray((v as { caso?: unknown }).caso) ? 'a caso (scelta)' : 'fisso';
  const caso = typeof v === 'object' && v !== null && typeof (v as { caso?: unknown }).caso === 'number' ? ' ± a caso' : '';
  if (!modi.has(variabile)) modi.set(variabile, new Map());
  const m = modi.get(variabile)!;
  m.set(modo + caso, (m.get(modo + caso) ?? 0) + 1);
};
const ritocchi = (r: Record<string, unknown> | undefined, d: string) => {
  for (const [indirizzo, v] of Object.entries(r ?? {})) {
    // l'ultima parte dell'indirizzo è la variabile: parte/x/passaggi/allunga/di → passaggi/allunga/di
    const corto = indirizzo.replace(/^(parte\/[^/]+\/|regole\/[^/]+\/cosa\/)+/, '').replace(/^regole\/[^/]+\//, 'regola/').replace(/^aperture\/[^/]+\//, 'aperture/');
    segna('ritocco: ' + corto, d, v);
  }
};
for (const [d, lib] of Object.entries(disegni)) {
  for (const def of Object.values(lib)) {
    if (visto.has(def)) continue; // i pezzi comuni si contano dove nascono
    visto.add(def);
    if (def.tipo === 'linea') {
      for (const p of def.passaggi ?? []) segna('linea: passaggio ' + p.tipo, d);
      if (def.passaggi?.some((p) => p.tipo === 'piega' && p.lungo)) segna('linea: grafico lungo la linea', d);
      if (def.punti.length > 2) segna('linea: forma con punti messi a mano', d);
      if (def.spessore) segna('linea: spessore lungo la linea', d);
      if (def.penna) segna('linea: penna nessuna (costruzione)', d);
      if (def.etichette) segna('etichette', d);
      for (const g of def.aperture ?? []) for (const [k, v] of Object.entries(g)) if (k !== 'etichetta') segna('aperture: ' + k, d, k === 'giunto' ? undefined : v);
      if (def.fine && def.fine.attacchi) segna('aperture: attacchi', d);
    } else {
      if (def.nonSiToccano) segna(def.nonSiToccano.linee ? 'oggetto: tiene le distanze (linee)' : 'oggetto: tiene le distanze (etichetta)', d);
      for (const p of def.parti) {
        if (p.x || p.y) segna('parte: posizione x, y', d);
        if (p.angolo) segna('parte: angolo', d);
        ritocchi(p.ritocchi, d);
      }
      for (const r of def.regole) {
        segna('regola: dove (parte, etichetta)', d);
        if (r.dove.quali) segna('regola: quali', d, typeof r.dove.quali === 'string' ? r.dove.quali : 'elenco');
        segna('regola: cosa', d, r.cosa);
        if (r.volte !== undefined) segna('regola: quante volte', d, r.volte);
        if (r.arrivaA) segna(r.arrivaA.entroMm === undefined ? 'regola: arriva a (esatto)' : 'regola: arriva a (entro N mm)', d);
        if (r.singoli) segna('regola: ritocchi di una singola apertura', d);
        for (const [k, v] of Object.entries(r.come ?? {})) segna('giunto: ' + k, d, v);
        ritocchi(r.ritocchi, d);
      }
    }
  }
}
const righe = [...conta.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
for (const [variabile, dove] of righe) {
  const m = modi.get(variabile);
  const come = m ? [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', ') : '';
  console.log(`${dove.size}/5  ${variabile.padEnd(48)} ${[...dove].join(', ').padEnd(40)} ${come}`);
}
