/**
 * Due piccoli editor condivisi dalle tre interfacce di prova:
 *
 *  - la forma della linea: come nasce (punti messi a mano, oppure una famiglia
 *    di curve del registro, anche da equazione: #52) e i punti da trascinare;
 *  - lo spessore lungo la linea: un grafico con la continuità scelta a ogni
 *    punto e tra un punto e il successivo (regola 3 di CLAUDE.md, #26, #30).
 */

import {
  createDefaultEnvelope,
  ENVELOPE_CHANNEL_META,
  evaluateObject,
  evaluateParamEnvelope,
  getNodeBehavior,
  getNodeBehaviorDefaults,
  lineBehaviorFields,
  lineBehaviorProblem,
  lineBehaviors,
  lineBehaviorsAvailable,
  lineFamilies,
  lineFamilyFields,
  lineFamilyProblem,
  lineHasEditablePoints,
  linePoints,
  lineSource,
  moveLineBehavior,
  spineArcLength,
  spineThroughPoints,
  updateLine,
  withLineBehavior,
  withLineBehaviorChange,
  withLineFamily,
  withLineFamilyParam,
  withLinePoints,
  withoutLineBehavior,
  type CurveParamSchemaField,
  type EnvelopeKnot,
  type KnotContinuity,
  type ObjectLibrary,
  type ParamEnvelope,
  type PrimitiveObjectDef,
  type SpanInterpMode,
  type Vec2,
} from '../core';
import { bottone, h, marcaProv, s, type Controllo } from './controlli';
import { SENZA_VARIAZIONE } from './disegno';
import { DEFAULT_SIMPLE_PEN, simplePenPathD } from './penna';
import type { Store } from './stato';

/** Nomi in italiano delle famiglie note; una famiglia nuova nel registro usa il suo nome. */
const NOMI_FAMIGLIE: Record<string, string> = {
  'bezier-control': 'curva di Bézier (punti di controllo)',
  'hobby-spline': 'curva di Hobby (passa per i punti)',
  'catmull-rom': 'Catmull-Rom (passa per i punti)',
  'bspline-nurbs': 'B-spline / NURBS',
  'cesaro-curvature': 'da curvatura lungo la linea (Cesàro)',
  'parametric-equation': 'da equazione x(t), y(t)',
  'vector-field-streamline': 'lungo un campo di vettori',
  'pythagorean-hodograph': 'odografo pitagorico',
};

/** Nomi in italiano dei comportamenti noti; uno nuovo nel registro usa il suo nome. */
const NOMI_COMPORTAMENTI: Record<string, string> = {
  'tropism-vector': 'piega verso un lato',
  'vector-field-warp': 'segue un campo',
  'curve-transform': 'trasforma la linea',
};

/** Cosa fa ogni comportamento noto, in parole semplici (compare passando sopra). */
const DESCRIZIONI_COMPORTAMENTI: Record<string, string> = {
  'tropism-vector': 'Piega la linea verso un lato del foglio, sempre di più verso la fine. Riccioli e uncini restano tali.',
  'vector-field-warp': 'Sposta la linea come se la portasse un campo: vento e peso, un vortice, oppure una formula scritta da te.',
  'curve-transform': 'Taglia un pezzo della linea, la specchia, la ruota o la scala, attorno a un punto scelto.',
};

/** Spiegazioni in italiano dei parametri noti (compaiono passando sopra). */
const AIUTI_PARAMETRI: Record<string, string> = {
  'tropism-vector.tx': 'Da −1 (sinistra) a 1 (destra). Insieme al valore sotto dà la direzione verso cui la linea piega.',
  'tropism-vector.ty': 'Da −1 (giù) a 1 (su).',
  'tropism-vector.strength': 'Quanto piega: 0 niente, 1 molto, oltre 2 quasi del tutto.',
  'tropism-vector.falloffPower': 'Con 1 piega subito, con valori più alti piega soprattutto verso la fine.',
  'tropism-vector.preserveLength': 'Acceso: la linea piega ma resta lunga uguale. Spento: viene tirata e si allunga.',
  'tropism-vector.pinExit': 'Acceso: anche la fine della linea resta dov’è, piega solo il mezzo.',
  'vector-field-warp.preset': 'Quale campo sposta la linea.',
  'vector-field-warp.strengthMm': 'Di quanti millimetri si sposta la linea, al massimo.',
  'vector-field-warp.iterations': 'In quanti piccoli passi si fa lo spostamento: più passi, percorso più preciso.',
  'vector-field-warp.normalizeField': 'Acceso: il campo spinge ovunque con la stessa forza, conta solo la direzione.',
  'vector-field-warp.pinStart': 'L’inizio della linea non si muove.',
  'vector-field-warp.pinEnd': 'La fine della linea non si muove.',
  'vector-field-warp.a': 'Un numero che la formula o il campo scelto possono usare.',
  'vector-field-warp.b': 'Un numero che la formula o il campo scelto possono usare.',
  'vector-field-warp.c': 'Un numero che la formula o il campo scelto possono usare.',
  'vector-field-warp.exprVx': 'Spinta orizzontale in ogni punto (x, y) del foglio. Puoi usare a, b, c.',
  'vector-field-warp.exprVy': 'Spinta verticale in ogni punto (x, y) del foglio. Puoi usare a, b, c.',
  'curve-transform.uStart': 'Da 0 a 1: da che punto della linea si comincia a tenerla.',
  'curve-transform.uEnd': 'Da 0 a 1: fino a che punto della linea la si tiene.',
  'curve-transform.mirrorX': 'Ribalta la linea da destra a sinistra.',
  'curve-transform.mirrorY': 'Ribalta la linea dall’alto al basso.',
  'curve-transform.reverse': 'La linea si disegna dalla fine all’inizio.',
  'curve-transform.rotateDeg': 'Gradi, in senso antiorario.',
  'curve-transform.scale': '1 lascia la linea com’è. La scala non cambia mai da sola: solo se lo scrivi qui.',
  'curve-transform.pivot': 'Il punto che resta fermo mentre la linea ruota, si specchia o si scala.',
};

/** Etichette in italiano dei parametri noti (`comportamento.chiave`); gli altri tengono il nome del registro. */
const NOMI_PARAMETRI: Record<string, string> = {
  'tropism-vector.tx': 'Verso destra (−1 sinistra)',
  'tropism-vector.ty': 'Verso l’alto (−1 giù)',
  'tropism-vector.strength': 'Forza',
  'tropism-vector.falloffPower': 'Quanto tardi piega',
  'tropism-vector.preserveLength': 'Tiene la lunghezza',
  'tropism-vector.pinExit': 'Tiene ferma anche la fine',
  'vector-field-warp.preset': 'Campo',
  'vector-field-warp.strengthMm': 'Spostamento',
  'vector-field-warp.iterations': 'Passi',
  'vector-field-warp.normalizeField': 'Campo a forza costante',
  'vector-field-warp.pinStart': 'Tiene fermo l’inizio',
  'vector-field-warp.pinEnd': 'Tiene ferma la fine',
  'vector-field-warp.a': 'Valore a del campo',
  'vector-field-warp.b': 'Valore b del campo',
  'vector-field-warp.c': 'Valore c del campo',
  'curve-transform.uStart': 'Taglia dall’inizio',
  'curve-transform.uEnd': 'Taglia fino a',
  'curve-transform.mirrorX': 'Specchia in orizzontale',
  'curve-transform.mirrorY': 'Specchia in verticale',
  'curve-transform.reverse': 'Inverte il verso',
  'curve-transform.rotateDeg': 'Ruota',
  'curve-transform.scale': 'Scala (1 = uguale)',
  'curve-transform.pivot': 'Attorno a',
};
const NOMI_OPZIONI: Record<string, string> = {
  'vector-field-warp.preset.wind-gravity': 'vento e peso',
  'vector-field-warp.preset.curl-flow': 'flusso a riccioli',
  'vector-field-warp.preset.vortex-spiral': 'vortice',
  'vector-field-warp.preset.dipole': 'dipolo',
  'vector-field-warp.preset.radial-attractor': 'attrattore al centro',
  'vector-field-warp.preset.custom-field': 'formula Vx, Vy',
  'curve-transform.pivot.entry': 'inizio della linea',
  'curve-transform.pivot.origin': 'origine del foglio',
  'curve-transform.pivot.center': 'metà della linea',
};

/**
 * Valori con cui un comportamento parte in questa pagina quando quelli del
 * registro sono troppo forti per un tratto di pochi centimetri. Sono solo il
 * punto di partenza: ogni valore resta modificabile.
 */
const PARTENZE: Record<string, Record<string, unknown>> = {
  'vector-field-warp': { preset: 'wind-gravity', strengthMm: 5 },
};

/**
 * Costruisce i controlli per un elenco di parametri descritti da uno schema
 * (famiglie di curve e comportamenti usano lo stesso tipo di schema).
 */
function campiDaSchema<T>(
  campi: CurveParamSchemaField[],
  leggi: (t: T, f: CurveParamSchemaField) => unknown,
  scrivi: (chiave: string, valore: unknown) => void,
  prefisso = '',
): { els: HTMLElement[]; rinfresca: Array<(t: T) => void> } {
  const rinfresca: Array<(t: T) => void> = [];
  const els = campi.map((f) => {
    const etichetta = NOMI_PARAMETRI[`${prefisso}.${f.key}`] ?? f.label;
    const titolo = AIUTI_PARAMETRI[`${prefisso}.${f.key}`] ?? f.description ?? f.label;
    if (f.type === 'select') {
      const sel = h('select', { class: 'campo-sel', 'aria-label': etichetta },
        ...(f.options ?? []).map((o) =>
          h('option', { value: o.value }, NOMI_OPZIONI[`${prefisso}.${f.key}.${o.value}`] ?? o.label)));
      sel.addEventListener('change', () => scrivi(f.key, sel.value));
      rinfresca.push((t) => {
        if (document.activeElement !== sel) sel.value = String(leggi(t, f) ?? f.default);
      });
      return h('label', { class: 'campo', title: titolo }, h('span', { class: 'campo-nome' }, etichetta), sel);
    }
    if (f.type === 'boolean') {
      const box = h('input', { type: 'checkbox', 'aria-label': etichetta });
      box.addEventListener('change', () => scrivi(f.key, box.checked));
      rinfresca.push((t) => {
        box.checked = Boolean(leggi(t, f) ?? f.default);
      });
      return h('label', { class: 'campo interruttore', title: titolo }, box, h('span', {}, etichetta));
    }
    const numero = f.type === 'number' || f.type === 'range';
    const inp = h('input', {
      type: numero ? 'number' : 'text',
      class: `campo-testo ${numero ? 'campo-numero' : 'campo-formula'}`,
      'aria-label': etichetta,
      spellcheck: 'false',
      ...(numero && f.min !== undefined ? { min: f.min } : {}),
      ...(numero && f.max !== undefined ? { max: f.max } : {}),
      ...(numero ? { step: f.step ?? 'any' } : {}),
    });
    inp.addEventListener('input', () => {
      if (!numero) return scrivi(f.key, inp.value);
      const n = Number(inp.value);
      if (inp.value !== '' && Number.isFinite(n)) scrivi(f.key, n);
    });
    rinfresca.push((t) => {
      if (document.activeElement === inp) return;
      const v = leggi(t, f) ?? f.default;
      inp.value = typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v);
    });
    return h('label', { class: `campo ${numero ? '' : 'campo-largo'}`, title: titolo },
      h('span', { class: 'campo-nome' }, f.unit ? `${etichetta} (${f.unit})` : etichetta), inp);
  });
  return { els, rinfresca };
}

function linea(lib: ObjectLibrary, id: string): PrimitiveObjectDef | null {
  const d = lib[id];
  return d && d.kind === 'primitive' ? d : null;
}

/**
 * Trascinamento gestito sull'SVG (che resta fermo) e non sul singolo punto:
 * i punti vengono ridisegnati a ogni movimento e perderebbero la presa.
 */
export function trascinaSu(
  svg: SVGSVGElement,
  onMove: (indice: number, ev: PointerEvent, presa: Element) => void,
  onEnd?: () => void,
  onStart?: (indice: number, presa: Element) => void,
): () => void {
  let attivo: number | null = null;
  let presaAttiva: Element | null = null;
  const giu = (ev: PointerEvent) => {
    const presa = (ev.target as Element).closest?.('[data-i]');
    if (!presa || !svg.contains(presa)) return;
    attivo = Number(presa.getAttribute('data-i'));
    presaAttiva = presa;
    ev.preventDefault();
    svg.setPointerCapture(ev.pointerId);
    onStart?.(attivo, presa);
  };
  const muovi = (ev: PointerEvent) => {
    if (attivo === null || !presaAttiva) return;
    onMove(attivo, ev, presaAttiva);
  };
  const fine = (ev: PointerEvent) => {
    if (attivo === null) return;
    attivo = null;
    presaAttiva = null;
    if (svg.hasPointerCapture(ev.pointerId)) svg.releasePointerCapture(ev.pointerId);
    onEnd?.();
  };
  svg.addEventListener('pointerdown', giu);
  svg.addEventListener('pointermove', muovi);
  svg.addEventListener('pointerup', fine);
  svg.addEventListener('pointercancel', fine);
  return () => {
    svg.removeEventListener('pointerdown', giu);
    svg.removeEventListener('pointermove', muovi);
    svg.removeEventListener('pointerup', fine);
    svg.removeEventListener('pointercancel', fine);
  };
}

// ---------------------------------------------------------------------------
// Forma della linea
// ---------------------------------------------------------------------------

export function formaLinea(store: Store, objectId: string, altezza = 150): Controllo {
  const svg = s('svg', { class: 'forma', height: altezza });
  const nota = h('div', { class: 'nota' });
  // Come nasce la linea: le voci sono le famiglie del registro aperto, non un elenco scritto qui.
  const selNasce = h('select', { class: 'campo-sel', 'aria-label': 'Nasce da' });
  const rigaNasce = h('label', { class: 'campo', title: 'Come nasce la forma della linea: punti messi a mano, oppure una famiglia di curve (anche da equazione).' },
    h('span', { class: 'campo-nome' }, 'Nasce da'), selNasce);
  marcaProv(rigaNasce, 'user-explicit', '#52: "voglio anche avere diversi modi per generare curve, non soltanto curve bezier o le altre ozpioni ma anche equazioni matematiche con vettori".');
  const parametri = h('div', { class: 'famiglia-parametri' });
  marcaProv(parametri, 'agent-math-infra', 'I parametri di ogni famiglia vengono dal registro delle curve (curveGenerators.ts), con i nomi che hanno lì. Gio ha chiesto più modi di generare curve (#52); quali parametri servono l’ha deciso l’agente.');
  const errore = h('div', { class: 'errore' });
  // Comportamenti della linea: passaggi presi dal registro aperto, applicati a ogni copia sul foglio.
  const selAggiungi = h('select', { class: 'campo-sel', 'aria-label': 'Aggiungi un comportamento' });
  const rigaComportamenti = h('label', { class: 'campo', title: 'Un comportamento è un passaggio sulla linea: la piega, la deforma, la trasforma. Vale per ogni copia dell’oggetto, sul foglio, e l’estremo attaccato non si sposta. Per ora qui stanno solo i comportamenti che cambiano la linea; quelli per giunti e aperture non hanno ancora un posto.' },
    h('span', { class: 'campo-nome' }, 'Comportamenti'), selAggiungi);
  marcaProv(rigaComportamenti, 'user-explicit', '#52: "sviluppa un architettura flessibile ti farò aggiungere feature del comportamento nei nodi durante lo svliluppo".');
  const elencoPassi = h('div', { class: 'passi' });
  marcaProv(elencoPassi, 'agent-sota-expansion', 'Proposta dell’agente: Gio ha chiesto un’architettura a cui aggiungere comportamenti (#52), non questi tre. Sono esempi presi dal registro (nodeBehaviors.ts). Il posto oggi c’è solo sulla linea: per giunti e aperture non ancora.');
  const comportamenti = h('div', { class: 'comportamenti' }, rigaComportamenti, elencoPassi);
  const el = h('div', { class: 'forma-box', title: 'La forma della linea.' }, rigaNasce, svg, parametri, errore, comportamenti, nota);
  marcaProv(svg, 'user-explicit', '#1, #2: un disegno è fatto di linee; qui si disegna la linea base dell’oggetto.');
  let firmaParametri = '';
  let rinfrescaParametri: Array<(l: PrimitiveObjectDef) => void> = [];

  selNasce.addEventListener('change', () =>
    store.modifica((lib) => updateLine(lib, objectId, (l) => withLineFamily(l, selNasce.value || null))));

  const scriviParametro = (chiave: string, valore: unknown) =>
    store.modifica(
      (lib) => updateLine(lib, objectId, (l) => withLineFamilyParam(l, chiave, valore)),
      `${objectId}/famiglia/${chiave}`,
    );

  /** I controlli dei parametri si ricostruiscono solo se cambia la famiglia o l'elenco dei parametri. */
  const disegnaParametri = (def: PrimitiveObjectDef) => {
    const campi = lineFamilyFields(def).filter((f) => f.key !== 'waypoints');
    const firma = `${lineSource(def)?.generatorId ?? ''}|${campi.map((f) => f.key).join(',')}`;
    if (firma !== firmaParametri) {
      firmaParametri = firma;
      const fatti = campiDaSchema<PrimitiveObjectDef>(
        campi,
        (l, f) => lineSource(l)?.params[f.key],
        scriviParametro,
      );
      rinfrescaParametri = fatti.rinfresca;
      parametri.replaceChildren(...fatti.els);
    }
    for (const r of rinfrescaParametri) r(def);
  };
  selAggiungi.addEventListener('change', () => {
    const id = selAggiungi.value;
    selAggiungi.value = '';
    if (!id) return;
    store.modifica((lib) =>
      updateLine(lib, objectId, (l) => {
        const con = withLineBehavior(l, id);
        const nuovo = lineBehaviors(con)[lineBehaviors(con).length - 1];
        return PARTENZE[id] ? withLineBehaviorChange(con, nuovo.id, { params: PARTENZE[id] }) : con;
      }));
  });

  let firmaPassi = '';
  /** I passaggi già visti: uno appena aggiunto si apre da solo, gli altri restano come sono. */
  let passiVisti: Set<string> | null = null;
  let rinfrescaPassi: Array<(l: PrimitiveObjectDef) => void> = [];

  /** L'elenco dei passaggi si ricostruisce solo se cambiano i passaggi o i loro parametri visibili. */
  const disegnaComportamenti = (def: PrimitiveObjectDef) => {
    const passi = lineBehaviors(def);
    const firma = passi.map((p) => `${p.id}:${lineBehaviorFields(p).map((f) => f.key).join(',')}`).join('|');
    if (firma !== firmaPassi) {
      firmaPassi = firma;
      rinfrescaPassi = [];
      const aperti = new Set(
        Array.from(elencoPassi.querySelectorAll<HTMLDetailsElement>('details[open]')).map((d) => d.dataset.passo ?? ''),
      );
      for (const p of passi) if (passiVisti && !passiVisti.has(p.id)) aperti.add(p.id);
      passiVisti = new Set(passi.map((p) => p.id));
      elencoPassi.replaceChildren(
        ...passi.map((passo, i) => {
          const descr = getNodeBehavior(passo.behaviorId);
          const trova = (l: PrimitiveObjectDef) => lineBehaviors(l).find((b) => b.id === passo.id);
          const cambia = (change: (l: PrimitiveObjectDef) => PrimitiveObjectDef, chiave?: string) =>
            store.modifica((lib) => updateLine(lib, objectId, change), chiave);
          const acceso = h('input', { type: 'checkbox', 'aria-label': 'Acceso', title: 'Acceso o spento' });
          acceso.addEventListener('change', () => cambia((l) => withLineBehaviorChange(l, passo.id, { enabled: acceso.checked })));
          const fatti = campiDaSchema<PrimitiveObjectDef>(
            lineBehaviorFields(passo),
            (l, f) => trova(l)?.params[f.key] ?? getNodeBehaviorDefaults(passo.behaviorId)[f.key],
            (chiave, valore) =>
              cambia((l) => withLineBehaviorChange(l, passo.id, { params: { [chiave]: valore } }), `${objectId}/passo/${passo.id}/${chiave}`),
            passo.behaviorId,
          );
          const problema = h('div', { class: 'errore' });
          rinfrescaPassi.push((l) => {
            const p = trova(l);
            if (!p) return;
            acceso.checked = p.enabled !== false;
            problema.textContent = lineBehaviorProblem(l, p) ?? '';
          });
          rinfrescaPassi.push(...fatti.rinfresca);
          return h('details', { class: 'passo', 'data-passo': passo.id, ...(aperti.has(passo.id) ? { open: '' } : {}) },
            h('summary', { class: 'passo-testa', title: DESCRIZIONI_COMPORTAMENTI[passo.behaviorId] ?? descr?.description ?? '' },
              acceso,
              h('span', { class: 'passo-nome' }, `${i + 1}. ${NOMI_COMPORTAMENTI[passo.behaviorId] ?? descr?.name ?? passo.behaviorId}`),
              bottone('↑', () => cambia((l) => moveLineBehavior(l, passo.id, -1)), 'btn-mini', 'Applica prima'),
              bottone('↓', () => cambia((l) => moveLineBehavior(l, passo.id, 1)), 'btn-mini', 'Applica dopo'),
              bottone('✕', () => cambia((l) => withoutLineBehavior(l, passo.id)), 'btn-mini', 'Togli questo comportamento')),
            h('div', { class: 'famiglia-parametri' }, ...fatti.els),
            problema);
        }),
      );
    }
    passiVisti ??= new Set(passi.map((p) => p.id));
    for (const r of rinfrescaPassi) r(def);
  };

  let vista = { x: -5, y: -15, w: 50, h: 30 };
  let inTrascinamento = false;

  const aMm = (ev: { clientX: number; clientY: number }): Vec2 => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };

  const scriviPunti = (punti: Vec2[]) =>
    store.modifica(
      (lib) => updateLine(lib, objectId, (l) => withLinePoints(l, punti)),
      `${objectId}/forma`,
    );

  const aggiorna = (lib: ObjectLibrary) => {
    const def = linea(lib, objectId);
    if (!def) return;
    // Come nasce: l'elenco si rilegge dal registro a ogni giro, così una famiglia nuova compare da sola.
    const famiglie = lineFamilies();
    const attuale = lineSource(def)?.generatorId ?? '';
    if (document.activeElement !== selNasce) {
      selNasce.replaceChildren(
        h('option', { value: '' }, 'punti messi a mano'),
        ...famiglie.map((f) => h('option', { value: f.id, title: f.description }, NOMI_FAMIGLIE[f.id] ?? f.name)),
      );
      selNasce.value = attuale;
    }
    disegnaParametri(def);
    errore.textContent = lineFamilyProblem(def) ?? '';
    // Un puntino non ha una forma da piegare: lì i comportamenti non si mostrano.
    comportamenti.hidden = spineArcLength(def.spine) < 2 && lineBehaviors(def).length === 0;
    if (document.activeElement !== selAggiungi) {
      selAggiungi.replaceChildren(
        h('option', { value: '' }, '＋ aggiungi…'),
        ...lineBehaviorsAvailable().map((b) => h('option', { value: b.id, title: DESCRIZIONI_COMPORTAMENTI[b.id] ?? b.description }, NOMI_COMPORTAMENTI[b.id] ?? b.name)),
      );
      selAggiungi.value = '';
    }
    disegnaComportamenti(def);
    const modificabile = lineHasEditablePoints(def);
    nota.textContent = modificabile
      ? 'Trascina i punti. Doppio clic sul foglio aggiunge un punto, doppio clic su un punto lo toglie.'
      : 'Questa linea nasce dai valori qui sotto. Per trascinare i punti scegli «punti messi a mano»: la forma resta quella che vedi.';
    const punti = modificabile ? linePoints(def) : [];
    const res = evaluateObject(lib, objectId, {
      seed: 'forma',
      rootVariationOverride: SENZA_VARIAZIONE,
      includeUnexposedOpenings: true,
    });
    // Con i comportamenti accesi la linea disegnata non è più quella dei punti: entrano tutte e due nel riquadro.
    const conPassi = lineBehaviors(def).some((b) => b.enabled !== false);
    const ingombro = [
      ...punti,
      ...spineThroughPoints(def.spine),
      ...(conPassi ? res.strokes.flatMap((st) => spineThroughPoints(st.spine)) : []),
    ];
    if (!inTrascinamento) {
      const xs = ingombro.map((p) => p.x);
      const ys = ingombro.map((p) => p.y);
      const minX = Math.min(...xs, 0);
      const maxX = Math.max(...xs, 0);
      const minY = Math.min(...ys, 0);
      const maxY = Math.max(...ys, 0);
      const m = Math.max(4, (maxX - minX) * 0.12);
      const w = Math.max(16, maxX - minX + m * 2);
      const hh = Math.max(12, maxY - minY + m * 2);
      vista = { x: (minX + maxX) / 2 - w / 2, y: -((minY + maxY) / 2 + hh / 2), w, h: hh };
      svg.setAttribute('viewBox', `${vista.x} ${vista.y} ${vista.w} ${vista.h}`);
    }
    const r = vista.w / 60;
    // Un puntino è troppo piccolo per leggerci attorno i numeri: le frecce si allungano.
    const puntino = spineArcLength(def.spine) < 2;
    const freccia = puntino ? vista.w * 0.28 : r * 3.2;
    const figli: SVGElement[] = [
      s('rect', { x: vista.x, y: vista.y, width: vista.w, height: vista.h, class: 'forma-sfondo' }),
    ];
    if (conPassi && def.spine.length > 0) {
      // La linea di partenza, prima dei comportamenti: è quella che i punti muovono.
      const d = def.spine.map((g, i) =>
        `${i === 0 ? `M${g.p0.x} ${-g.p0.y}` : ''}C${g.p1.x} ${-g.p1.y} ${g.p2.x} ${-g.p2.y} ${g.p3.x} ${-g.p3.y}`).join('');
      figli.push(s('path', { d, class: 'forma-base' }, s('title', {}, 'La linea prima dei comportamenti')));
    }
    for (const st of res.strokes) {
      figli.push(s('path', { d: simplePenPathD(st, { ...DEFAULT_SIMPLE_PEN, widthMm: Math.max(0.3, r * 0.5) }), fill: '#111214' }));
    }
    // Aperture numerate dell'oggetto: è la numerazione che leggono "pari" e "dispari".
    for (const o of res.openings) {
      const a = { x: o.pos.x + o.tangent.x * freccia, y: o.pos.y + o.tangent.y * freccia };
      figli.push(
        s('line', { x1: o.pos.x, y1: -o.pos.y, x2: a.x, y2: -a.y, class: 'forma-freccia' }),
        s('circle', { cx: a.x, cy: -a.y, r: r * 1.5, class: `forma-apertura ${o.index % 2 === 0 ? 'pari' : 'dispari'}` },
          s('title', {}, `Apertura ${o.index}: ${o.label}`)),
        s('text', { x: a.x, y: -a.y + r * 0.6, class: 'forma-num', 'font-size': r * 1.7 }, String(o.index)),
      );
    }
    punti.forEach((p, i) => {
      const c = s('circle', { cx: p.x, cy: -p.y, r: r * 1.3, class: 'forma-punto', 'data-i': i }, s('title', {}, `Punto ${i + 1}`));
      c.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        const cur = linea(store.get().libreria, objectId);
        if (!cur || !lineHasEditablePoints(cur)) return;
        const pts = linePoints(cur);
        if (pts.length <= 2) return;
        pts.splice(i, 1);
        scriviPunti(pts);
      });
      figli.push(c);
    });
    svg.replaceChildren(...figli);
  };

  trascinaSu(
    svg,
    (i, ev) => {
      inTrascinamento = true;
      const q = aMm(ev);
      const cur = linea(store.get().libreria, objectId);
      if (!cur || !lineHasEditablePoints(cur)) return;
      const pts = linePoints(cur);
      if (!pts[i]) return;
      pts[i] = { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 };
      scriviPunti(pts);
    },
    () => {
      inTrascinamento = false;
      aggiorna(store.get().libreria);
    },
  );

  svg.addEventListener('dblclick', (ev) => {
    const cur = linea(store.get().libreria, objectId);
    if (!cur || !lineHasEditablePoints(cur)) return;
    const q = aMm(ev);
    const pts = linePoints(cur);
    // Il punto nuovo entra tra i due vicini più prossimi, così la linea non torna indietro.
    let migliore = pts.length;
    let dMin = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      const d = Math.hypot(mx - q.x, my - q.y);
      if (d < dMin) {
        dMin = d;
        migliore = i + 1;
      }
    }
    const dFine = Math.hypot(pts[pts.length - 1].x - q.x, pts[pts.length - 1].y - q.y);
    if (dFine < dMin) migliore = pts.length;
    pts.splice(migliore, 0, { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 });
    scriviPunti(pts);
  });

  aggiorna(store.get().libreria);
  return { el, aggiorna };
}

// ---------------------------------------------------------------------------
// Spessore lungo la linea
// ---------------------------------------------------------------------------

const SEGNI: Record<KnotContinuity, string> = { step: '■', C0: '◆', C1: '●', C2: '◎' };
const NOMI_NODO: Array<{ v: KnotContinuity; t: string }> = [
  { v: 'step', t: '■ a gradino' },
  { v: 'C0', t: '◆ a spigolo' },
  { v: 'C1', t: '● liscio' },
  { v: 'C2', t: '◎ liscio, curvatura continua' },
];
const NOMI_TRATTO: Array<{ v: SpanInterpMode; t: string }> = [
  { v: 'auto', t: 'automatico' },
  { v: 'linear', t: 'dritto' },
  { v: 'smooth', t: 'morbido' },
  { v: 'step', t: 'a gradino' },
];

function leggiSpessore(def: PrimitiveObjectDef): ParamEnvelope {
  const env = def.envelopes?.channels.width;
  if (env && env.mode === 'manual' && env.knots.length >= 2) return env;
  const base = createDefaultEnvelope('width', 'manual');
  return { ...base, knots: [{ u: 0, v: 1, continuity: 'C1' }, { u: 1, v: 1, continuity: 'C1' }] };
}

export function graficoSpessore(store: Store, objectId: string): Controllo {
  const W = 260;
  const H = 96;
  const P = 10;
  const meta = ENVELOPE_CHANNEL_META.width;
  const svg = s('svg', { class: 'grafico', viewBox: `0 0 ${W} ${H}` });
  const selNodo = h('select', { class: 'campo-sel', 'aria-label': 'Continuità in questo punto' },
    ...NOMI_NODO.map((o) => h('option', { value: o.v }, o.t)));
  const selTratto = h('select', { class: 'campo-sel', 'aria-label': 'Andamento fino al punto successivo' },
    ...NOMI_TRATTO.map((o) => h('option', { value: o.v }, o.t)));
  const rigaNodo = h('div', { class: 'grafico-riga' },
    h('label', { class: 'campo', title: 'Come passa il grafico per il punto scelto: a gradino, a spigolo (C0), liscio (C1), liscio con curvatura continua (C2).' },
      h('span', { class: 'campo-nome' }, 'Nel punto'), selNodo),
    h('label', { class: 'campo', title: 'Come va il grafico dal punto scelto a quello dopo.' },
      h('span', { class: 'campo-nome' }, 'fino al prossimo'), selTratto));
  const nota = h('div', { class: 'nota' }, 'Trascina i punti: in alto la linea è più spessa. Doppio clic aggiunge o toglie un punto.');
  const el = h('div', { class: 'grafico-box', title: 'Lo spessore lungo la linea, dall’inizio (sinistra) alla fine (destra).' }, svg, rigaNodo, nota);
  marcaProv(el, 'user-explicit', '#26: "a graph that is controllable over the line"; #30: "let me specify the kind of continuity between the points".');
  let scelto = 0;

  const xDi = (u: number) => P + u * (W - 2 * P);
  const yDi = (v: number) => H - P - ((v - meta.min) / (meta.max - meta.min)) * (H - 2 * P);
  const uDi = (x: number) => Math.max(0, Math.min(1, (x - P) / (W - 2 * P)));
  const vDi = (y: number) =>
    Math.max(meta.min, Math.min(meta.max, meta.min + ((H - P - y) / (H - 2 * P)) * (meta.max - meta.min)));
  const locale = (ev: { clientX: number; clientY: number }) => {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const scrivi = (change: (knots: EnvelopeKnot[]) => EnvelopeKnot[]) =>
    store.modifica(
      (lib) =>
        updateLine(lib, objectId, (l) => {
          const env = leggiSpessore(l);
          const knots = change(env.knots.map((k) => ({ ...k })))
            .sort((a, b) => a.u - b.u);
          return {
            ...l,
            envelopes: {
              ...(l.envelopes ?? { channels: {} }),
              channels: { ...(l.envelopes?.channels ?? {}), width: { ...env, mode: 'manual', mix: 1, knots } },
            },
          };
        }),
      `${objectId}/spessore`,
    );

  selNodo.addEventListener('change', () =>
    scrivi((ks) => ks.map((k, i) => (i === scelto ? { ...k, continuity: selNodo.value as KnotContinuity, handleMode: 'auto' } : k))));
  selTratto.addEventListener('change', () =>
    scrivi((ks) => ks.map((k, i) => (i === scelto ? { ...k, spanMode: selTratto.value as SpanInterpMode } : k))));

  const aggiorna = (lib: ObjectLibrary) => {
    const def = linea(lib, objectId);
    if (!def) return;
    const env = leggiSpessore(def);
    const L = Math.max(1, spineArcLength(def.spine));
    scelto = Math.max(0, Math.min(env.knots.length - 1, scelto));
    const figli: SVGElement[] = [
      s('rect', { x: 0, y: 0, width: W, height: H, class: 'grafico-sfondo' }),
      s('line', { x1: P, y1: yDi(1), x2: W - P, y2: yDi(1), class: 'grafico-uno' }),
      s('text', { x: W - P, y: yDi(1) - 3, class: 'grafico-testo', 'text-anchor': 'end' }, 'spessore della penna'),
      s('text', { x: P, y: H - 1, class: 'grafico-testo' }, 'inizio'),
      s('text', { x: W - P, y: H - 1, class: 'grafico-testo', 'text-anchor': 'end' }, 'fine'),
    ];
    let d = '';
    const N = 120;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const v = evaluateParamEnvelope(env, u, L).value;
      d += `${i === 0 ? 'M' : 'L'}${xDi(u).toFixed(2)} ${yDi(v).toFixed(2)}`;
    }
    figli.push(s('path', { d, class: 'grafico-curva' }));
    env.knots.forEach((k, i) => {
      const g = s('g', { class: `grafico-nodo${i === scelto ? ' scelto' : ''}`, transform: `translate(${xDi(k.u)} ${yDi(k.v)})`, 'data-i': i },
        s('circle', { r: 9, class: 'grafico-presa' }),
        s('text', { class: 'grafico-segno', y: 4, 'text-anchor': 'middle' }, SEGNI[k.continuity ?? 'C1']),
        s('title', {}, `Punto ${i + 1}: spessore ×${k.v.toFixed(2)}`));
      g.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        if (env.knots.length <= 2 || i === 0 || i === env.knots.length - 1) return;
        scelto = Math.max(0, i - 1);
        scrivi((ks) => ks.filter((_, j) => j !== i));
      });
      figli.push(g);
    });
    svg.replaceChildren(...figli);
    const k = env.knots[scelto];
    if (document.activeElement !== selNodo) selNodo.value = k?.continuity ?? 'C1';
    if (document.activeElement !== selTratto) selTratto.value = k?.spanMode ?? 'auto';
  };

  trascinaSu(svg, (i, ev) => {
    const p = locale(ev);
    const def = linea(store.get().libreria, objectId);
    if (!def) return;
    const cur = leggiSpessore(def).knots;
    const n = cur.length;
    if (!cur[i]) return;
    const uMin = (cur[i - 1]?.u ?? 0) + 0.02;
    const uMax = (cur[i + 1]?.u ?? 1) - 0.02;
    const u = i === 0 ? 0 : i === n - 1 ? 1 : Math.max(uMin, Math.min(uMax, uDi(p.x)));
    const v = Math.round(vDi(p.y) * 100) / 100;
    scrivi((ks) => ks.map((kk, j) => (j === i ? { ...kk, u, v } : kk)));
  }, undefined, (i) => {
    scelto = i;
    aggiorna(store.get().libreria);
  });

  svg.addEventListener('dblclick', (ev) => {
    const p = locale(ev);
    const u = uDi(p.x);
    const v = Math.round(vDi(p.y) * 100) / 100;
    if (u <= 0.02 || u >= 0.98) return;
    scrivi((ks) => {
      const next = [...ks, { u, v, continuity: 'C1' as KnotContinuity }].sort((a, b) => a.u - b.u);
      scelto = next.findIndex((k) => k.u === u);
      return next;
    });
  });

  aggiorna(store.get().libreria);
  return { el, aggiorna };
}
