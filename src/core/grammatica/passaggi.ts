/**
 * The open registry of steps ("Passaggi"), INTENTO #52.
 *
 * One registry, four places: a behaviour declares where it can act (a line,
 * the openings of a group, a joint, an object) and may act in more than one.
 * The Regola has no steps: it only chooses.
 *
 * The behaviours of `NodeBehaviorRegistry` that change a line's shape are
 * steps of a line as they are: their id is accepted as `tipo` and their
 * parameter schema becomes the list of Valori of the step.
 */

import {
  applyNodeBehaviorChain,
  createNodeBehaviorContext,
  getNodeBehavior,
  listNodeBehaviors,
} from '../nodeBehaviors';
import {
  allunga,
  campionaSpina,
  diLato,
  direzioneAlCapo,
  piega,
  spinaDa,
  tremolio,
  type PuntoLinea,
} from './forma';
import type { AperturaPosata, Grafico, Ingombro, Posto, Punto } from './tipi';
import { dadiDi, type Contesto } from './valore';

export interface SchemaValore {
  chiave: string;
  nome: string;
  /** mm, °, ×, %… written beside the number in the page. */
  unita: string;
  /** The starting value is the one that does nothing. */
  partenza: number | string | boolean;
  min?: number;
  max?: number;
  descrizione?: string;
}

export type ValoriPassaggio = Record<string, number | string | boolean>;

export interface AiutiPassaggio {
  ctx: Contesto;
  /** A stable random number (0…1) for this step, copy and key. */
  caso: (chiave: string) => number;
  grafici: Record<string, Grafico | undefined>;
  avvisa: (testo: string) => void;
}

/** The pose a joint gives to what attaches: a joint step may change it. */
export interface PosaDelGiunto {
  pos: Punto;
  /** Radians on the sheet. */
  dir: number;
}

export interface RicercaOggetto {
  /** How many reshuffles of a new part to try. */
  tentativi: number;
  /** 0 = fine. The lower the better. */
  costo: (nuovi: Ingombro[], vecchi: Ingombro[]) => number;
  /** Shown when the best attempt still costs something. */
  seResta: (costo: number) => string;
}

export interface DefPassaggio {
  tipo: string;
  nome: string;
  descrizione: string;
  posti: Posto[];
  valori: SchemaValore[];
  grafici?: Array<{ chiave: string; nome: string }>;
  /**
   * Coordinates of the line step: `linea` = the line's own frame (starts at
   * the origin, before the joint places it), `foglio` = on the sheet.
   */
  spazio?: 'linea' | 'foglio';
  linea?: (p: PuntoLinea[], v: ValoriPassaggio, aiuti: AiutiPassaggio) => PuntoLinea[];
  aperture?: (aperture: AperturaPosata[], v: ValoriPassaggio, aiuti: AiutiPassaggio) => AperturaPosata[];
  giunto?: (posa: PosaDelGiunto, v: ValoriPassaggio, aiuti: AiutiPassaggio) => PosaDelGiunto;
  oggetto?: (v: ValoriPassaggio, aiuti: AiutiPassaggio) => RicercaOggetto;
}

const registro = new Map<string, DefPassaggio>();

export function registraPassaggio(def: DefPassaggio): void {
  registro.set(def.tipo, def);
}

export function togliPassaggio(tipo: string): boolean {
  return registro.delete(tipo);
}

const FORMA_DELLA_LINEA = new Set(['geometry', 'field', 'custom']);

/** A behaviour of `NodeBehaviorRegistry` seen as a step of a line, on the sheet. */
function dalRegistroDeiNodi(tipo: string): DefPassaggio | undefined {
  const def = getNodeBehavior(tipo);
  if (!def || !FORMA_DELLA_LINEA.has(def.category)) return undefined;
  return {
    tipo,
    nome: def.name,
    descrizione: def.description,
    posti: ['linea'],
    spazio: 'foglio',
    valori: def.paramSchema.map((campo) => ({
      chiave: campo.key,
      nome: campo.label,
      unita: campo.unit ?? '',
      partenza: campo.default,
      min: campo.min,
      max: campo.max,
      descrizione: campo.description,
    })),
    linea: (p, v, aiuti) => {
      if (p.length < 2) return p;
      const applica = (pezzo: PuntoLinea[], quale: number): PuntoLinea[] => {
        const prima = pezzo[0];
        const dopo = applyNodeBehaviorChain(
          createNodeBehaviorContext({
            nodeId: aiuti.ctx.percorso,
            seed: `${aiuti.ctx.seme}|${dadiDi(aiuti.ctx)}|${tipo}|${aiuti.ctx.tentativo}${quale > 0 ? `|${quale}` : ''}`,
            instanceIndex: aiuti.ctx.ord.k,
            spine: spinaDa(pezzo),
            lockedSockets: { entry: true, exit: false },
          }),
          [{ id: tipo, behaviorId: tipo, enabled: true, params: v }],
        );
        for (const w of dopo.warnings) aiuti.avvisa(w);
        const q = campionaSpina(dopo.spine);
        if (q.length < 2 || q.some((r) => !Number.isFinite(r.x) || !Number.isFinite(r.y))) {
          aiuti.avvisa(`«${def.name}» ha restituito una linea vuota: la linea tiene la forma che aveva.`);
          return pezzo;
        }
        // The attached end never moves.
        const dx = prima.x - q[0].x;
        const dy = prima.y - q[0].y;
        return q.map((r) => ({ ...r, x: r.x + dx, y: r.y + dy }));
      };
      const spigoli: number[] = [];
      for (let i = 1; i < p.length - 1; i++) if (p[i].spigolo) spigoli.push(i);
      if (spigoli.length === 0) return applica(p, 0);
      // A behaviour works on a smooth run and would round a corner away. So a line with corners
      // is worked one run at a time, from corner to corner: each run starts where the one before
      // ended, turned as much as that one turned at its end, and the corner keeps its angle.
      const limiti = [0, ...spigoli, p.length - 1];
      const fuori: PuntoLinea[] = [];
      let giro = 0;
      let inizio = { x: p[0].x, y: p[0].y };
      for (let r = 0; r < limiti.length - 1; r++) {
        const pezzo = p.slice(limiti[r], limiti[r + 1] + 1);
        const o = pezzo[0];
        const c = Math.cos(giro);
        const z = Math.sin(giro);
        const messo = pezzo.map((q) => ({
          x: inizio.x + (q.x - o.x) * c - (q.y - o.y) * z,
          y: inizio.y + (q.x - o.x) * z + (q.y - o.y) * c,
        }));
        const dopo = applica(messo, r);
        giro += direzioneAlCapo(dopo, true) - direzioneAlCapo(messo, true);
        if (fuori.length > 0) {
          fuori[fuori.length - 1].spigolo = true;
          fuori.push(...dopo.slice(1));
        } else fuori.push(...dopo);
        inizio = { x: fuori[fuori.length - 1].x, y: fuori[fuori.length - 1].y };
      }
      return fuori;
    },
  };
}

export function passaggio(tipo: string): DefPassaggio | undefined {
  return registro.get(tipo) ?? dalRegistroDeiNodi(tipo);
}

/** Every step that can act in a place: the grammar's own and, on a line, the node behaviours. */
export function elencoPassaggi(posto?: Posto): DefPassaggio[] {
  const tutti = [...registro.values()];
  for (const b of listNodeBehaviors()) {
    if (registro.has(b.id)) continue;
    const def = dalRegistroDeiNodi(b.id);
    if (def) tutti.push(def);
  }
  return posto ? tutti.filter((d) => d.posti.includes(posto)) : tutti;
}

/** The four steps every line has, in this order when they are not written out. */
export const PASSAGGI_DI_OGNI_LINEA = ['allunga', 'piega', 'di-lato', 'tremolio'] as const;

const num = (v: ValoriPassaggio, chiave: string, partenza: number): number =>
  typeof v[chiave] === 'number' && Number.isFinite(v[chiave] as number) ? (v[chiave] as number) : partenza;

registraPassaggio({
  tipo: 'allunga',
  nome: 'Allunga',
  descrizione: 'Allunga o accorcia la linea lungo il suo asse.',
  posti: ['linea'],
  spazio: 'linea',
  valori: [{ chiave: 'di', nome: 'di', unita: '×', partenza: 1 }],
  linea: (p, v) => allunga(p, num(v, 'di', 1)),
});

registraPassaggio({
  tipo: 'piega',
  nome: 'Piega',
  descrizione:
    'La linea gira poco alla volta: quanto gira in tutto e, con il grafico, dove gira stretto o largo.',
  posti: ['linea'],
  spazio: 'linea',
  valori: [{ chiave: 'gradi', nome: 'quanto gira', unita: '°', partenza: 0 }],
  grafici: [
    { chiave: 'lungo', nome: 'dove gira (in % della lunghezza)' },
    { chiave: 'spigoli', nome: 'spigoli: dove gira di colpo, e di quanti gradi' },
  ],
  linea: (p, v, aiuti) => piega(p, num(v, 'gradi', 0), aiuti.grafici.lungo, aiuti.grafici.spigoli),
});

registraPassaggio({
  tipo: 'di-lato',
  nome: 'Di lato',
  descrizione: 'Allarga o stringe la linea di traverso. Sotto zero la specchia.',
  posti: ['linea'],
  spazio: 'linea',
  valori: [{ chiave: 'di', nome: 'di', unita: '×', partenza: 1 }],
  linea: (p, v) => diLato(p, num(v, 'di', 1)),
});

registraPassaggio({
  tipo: 'tremolio',
  nome: 'Tremolio della forma',
  descrizione: 'Sposta la linea di lato con un\'onda irregolare e morbida. La partenza resta ferma.',
  posti: ['linea'],
  spazio: 'linea',
  valori: [
    { chiave: 'mm', nome: 'quanto', unita: 'mm', partenza: 0, min: 0 },
    { chiave: 'onda', nome: 'lunghezza dell\'onda', unita: 'mm', partenza: 9, min: 0.2 },
  ],
  linea: (p, v, aiuti) => tremolio(p, num(v, 'mm', 0), num(v, 'onda', 9), (i) => aiuti.caso(`onda/${i}`)),
});

const versoIl = (dir: number, verso: number, forza: number): number => {
  const delta = Math.atan2(Math.sin(verso - dir), Math.cos(verso - dir));
  return dir + delta * Math.max(0, Math.min(1, forza));
};

/**
 * One behaviour, three places: on a line it is the registry's tropism; on a
 * group of openings and on a joint it turns the direction towards a side of
 * the sheet by a share of the way.
 */
registraPassaggio({
  tipo: 'tira-verso-un-lato',
  nome: 'Tira verso un lato',
  descrizione: 'Tira verso una direzione del foglio (90° = verso l\'alto).',
  posti: ['linea', 'aperture', 'giunto'],
  spazio: 'foglio',
  valori: [
    { chiave: 'verso', nome: 'verso', unita: '°', partenza: 90 },
    { chiave: 'forza', nome: 'forza', unita: '×', partenza: 0, min: 0 },
  ],
  linea: (p, v, aiuti) => {
    const forza = num(v, 'forza', 0);
    const tropismo = dalRegistroDeiNodi('tropism-vector');
    if (forza === 0 || !tropismo?.linea) return p;
    const a = (num(v, 'verso', 90) * Math.PI) / 180;
    return tropismo.linea(p, { tx: Math.cos(a), ty: Math.sin(a), strength: forza, preserveLength: true }, aiuti);
  },
  aperture: (aperture, v) => {
    const a = (num(v, 'verso', 90) * Math.PI) / 180;
    return aperture.map((ap) => ({ ...ap, dir: versoIl(ap.dir, a, num(v, 'forza', 0)) }));
  },
  giunto: (posa, v) => ({
    ...posa,
    dir: versoIl(posa.dir, (num(v, 'verso', 90) * Math.PI) / 180, num(v, 'forza', 0)),
  }),
});

/** Object step: the parts with this label do not touch (INTENTO #1). */
registraPassaggio({
  tipo: 'non-si-toccano',
  nome: 'Non si toccano',
  descrizione:
    'Le parti con questa etichetta non si sovrappongono: una parte nuova che ne tocca un\'altra viene rimescolata.',
  posti: ['oggetto'],
  valori: [
    { chiave: 'etichetta', nome: 'etichetta', unita: '', partenza: 'testa' },
    { chiave: 'margine', nome: 'margine', unita: 'mm', partenza: 1, min: 0 },
    { chiave: 'tentativi', nome: 'tentativi', unita: '', partenza: 24, min: 1 },
  ],
  oggetto: (v) => {
    const etichetta = String(v.etichetta ?? 'testa');
    const margine = num(v, 'margine', 1);
    return {
      tentativi: Math.max(1, Math.round(num(v, 'tentativi', 24))),
      costo: (nuovi, vecchi) => {
        let somma = 0;
        for (const a of nuovi) {
          if (a.etichetta !== etichetta) continue;
          for (const b of vecchi) {
            if (b.etichetta !== etichetta) continue;
            const d = Math.hypot(a.centro.x - b.centro.x, a.centro.y - b.centro.y);
            somma += Math.max(0, a.raggio + b.raggio + margine - d);
          }
        }
        return somma;
      },
      seResta: (costo) => `una parte «${etichetta}» tocca ancora le altre (${costo.toFixed(1)} mm).`,
    };
  },
});
