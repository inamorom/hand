/**
 * Più nastri insieme (17/12): la regola del nastro di Gio (INTENTO #74) portata
 * a più linee. "Non si intersecano le linee molto. C'è una spazialità, una
 * sorta di offset tra le linee ben ragionato. Meno l'ordine specifico delle
 * piegature, che in realtà è randomico."
 *
 * Come è fatto, sempre uguale in tutte le composizioni:
 * - ogni nastro ha la sua strada (linea senza inchiostro) con le sue tappe;
 * - le strade sono la "spazialità ragionata": parallele, intrecciate, a
 *   ventaglio, a spirale. La distanza tra i nastri la decide la distanza tra
 *   le strade;
 * - ogni piega è una delle nove pieghe di Gio, scelta a caso, girata a caso, e
 *   finisce vicino alla prossima tappa della sua strada ("arriva a");
 * - i nastri crescono UN PASSO ALLA VOLTA tutti insieme (prima piega del primo,
 *   prima del secondo, ... poi la seconda di tutti): così nessuno si prende
 *   tutto lo spazio, e "non si toccano" li tiene lontani tra loro.
 *
 * Il motore attacca una regola per volta: per far crescere i nastri a turno
 * scrivo una regola per ogni passo di ogni nastro (le genera `fascio` qui
 * sotto), e ogni tappa è un gruppo di aperture suo (`t1`, `t2`, ...).
 *
 * Le strade sono numeri fissi dentro una composizione (devono restare
 * parallele, e il caso del motore cambia da copia a copia). Per non avere la
 * stessa strada a ogni seme, ogni composizione ha quattro versioni delle
 * strade, fatte qui con un generatore fisso, e il seme ne sceglie una.
 */

import { mulberry32 } from '../../../../core';
import type { Libreria, Linea, Parte, Regola } from '../../tipi';
import { NASTRO } from '../nastro';
import { PEZZI, fasce, lineaPiegata } from '../pezzi';

type P = { x: number; y: number };
const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
const PIEGHE = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));
// Le pieghe più raccolte (giri chiusi) e quelle più distese (gomiti).
const GIRI = PIEGHE.filter((n) => n.startsWith('Occhiello'));
const GOMITI = PIEGHE.filter((n) => n.startsWith('Gomito'));
// Tratti distesi: il nastro corre senza piegare. Tra due pieghe di Gio lasciano respirare.
const DISTESE = ['Distesa dritta', 'Distesa', 'Distesa curva', 'Distesa a S'];
/** Le pieghe di Gio: i giri chiusi pesano la metà dei gomiti. */
const PIEGATE: Array<[string, number]> = [...GIRI.map((n): [string, number] => [n, 0.5]), ...GOMITI.map((n): [string, number] => [n, 1])];
/** Solo tratti distesi (vicino al centro di un fiore, dove le linee corrono parallele). */
const LISCIO: Array<[string, number]> = DISTESE.map((n): [string, number] => [n, 1]);


// --- Strade ---------------------------------------------------------------------

/** Una strada: linea senza inchiostro, con le tappe t1..tN lungo di lei. */
function strada(nome: string, punti: P[], dove: number[]): Linea {
  return {
    tipo: 'linea',
    nome,
    punti,
    penna: 'nessuna',
    inizio: { direzione: 0 },
    fine: false,
    aperture: dove.map((u, j) => ({ etichetta: `t${j + 1}`, quante: 1, da: u * 100, a: u * 100 })),
  };
}

/** Onda: lungo x, su e giù. */
const onda = (L: number, amp: number, periodi: number, fase: number, n = 40): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const x = (L * i) / n;
    return { x, y: amp * Math.sin((2 * Math.PI * periodi * i) / n + fase) - amp * Math.sin(fase) };
  });

/** Arco di cerchio di raggio R, da a0 ad a1 gradi, attorno all'origine. */
const arco = (R: number, a0: number, a1: number, n = 48): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return { x: R * Math.cos(a), y: R * Math.sin(a) };
  });

/** Sposta e gira una lista di punti (le strade sono messe sul foglio già al loro posto). */
const posa = (p: P[], dx: number, dy: number, gradi = 0): P[] => {
  const c = Math.cos((gradi * Math.PI) / 180);
  const z = Math.sin((gradi * Math.PI) / 180);
  return p.map((q) => ({ x: dx + q.x * c - q.y * z, y: dy + q.x * z + q.y * c }));
};

// --- Il fascio: più nastri che crescono a turno ----------------------------------------

interface Corsia {
  /** Punti della strada, già al loro posto sul foglio. */
  punti: P[];
  /** Grandezza delle pieghe lungo la strada (t da 0 a 1). */
  grandezza: (t: number) => number;
  /**
   * Quali pezzi può usare questo nastro al passo j, con i pesi; può cambiare lungo la
   * strada (t da 0 a 1). Se manca: una piega ogni `ritmo` passi, distesa negli altri.
   */
  pieghe?: (t: number, j: number) => Array<[string, number]>;
  /** Coda alla fine. */
  coda?: boolean;
}

interface Fascio {
  corsie: Corsia[];
  margineMm: number;
  tentativi: number;
  entroMm: number;
  /**
   * Passo tra le tappe, in mm per ogni unità di grandezza delle pieghe: le tappe si
   * infittiscono dove le pieghe sono piccole, così ogni piega arriva alla sua.
   */
  passo: number;
  /** Peso dello spigolo (la punta che torna indietro) contro il liscio, che pesa 8. */
  spigolo?: number;
  /** Quanto le pieghe cambiano di grandezza a caso (± frazione). */
  casoGrandezza?: number;
  /** Etichetta da dare ai giri: allora non si toccano neanche gli ingombri dei giri, tra nastri diversi. */
  etichetta?: string;
  /**
   * Una piega ogni quanti passi (gli altri sono distesi). Va deciso e non lasciato al caso:
   * "non si toccano" preferirebbe sempre il tratto disteso, che non disturba nessuno.
   */
  ritmo?: number;
  /** Schiaccia le pieghe di traverso (1 = come sono): pieghe più lunghe che alte. */
  schiaccia?: number;
  /** Un puntino da solo in questo punto (il "nodo" del mazzo): attorno resta il vuoto. */
  puntino?: P;
}

/** Scrive le linee-strada e l'oggetto con una regola per ogni passo di ogni nastro. */
function fascio(nome: string, f: Fascio): Libreria {
  const lib: Libreria = {};
  // Le tappe di ogni strada: un passo lungo quanto le pieghe che ci vanno.
  const tappe = f.corsie.map((c) => {
    const L = lunghezza(c.punti);
    const u: number[] = [];
    let s = 0;
    for (;;) {
      s += f.passo * c.grandezza(s / L);
      if (s > L + f.passo * c.grandezza(1) * 0.4) break;
      u.push(Math.min(1, s / L));
    }
    return u;
  });
  const parti: Parte[] = f.corsie.map((c, i) => {
    const s = `${nome} · strada ${i + 1}`;
    lib[s] = strada(s, c.punti, tappe[i]);
    return { id: `strada${i + 1}`, oggetto: s, x: c.punti[0].x, y: c.punti[0].y };
  });
  if (f.puntino) parti.push({ id: 'puntino', oggetto: 'Puntino', x: f.puntino.x, y: f.puntino.y, ritocchi: { 'aperture/corona/quante': 0 } });
  const regole: Regola[] = [];
  const passi = Math.max(...tappe.map((u) => u.length));
  for (let j = 1; j <= passi; j++) {
    f.corsie.forEach((c, i) => {
      const n = tappe[i].length;
      if (j > n) return;
      const t = tappe[i][j - 1];
      const g = c.grandezza(t);
      const ritmo = f.ritmo ?? 2;
      const sfasato = (j + i) % ritmo === 0;
      const pieghe = (c.pieghe ?? (() => (sfasato ? PIEGATE : LISCIO)))(t, j).map(([n, w]): [string, number] => [f.etichetta && PIEGHE.includes(n) ? `${n} ·${f.etichetta}` : n, w]);
      regole.push({
        nome: `n${i + 1}.${j}`,
        dove: j === 1 ? { parte: `strada${i + 1}`, etichetta: 'inizio' } : { parte: `n${i + 1}.${j - 1}`, etichetta: 'fine' },
        arrivaA: { parte: `strada${i + 1}`, etichetta: `t${j}`, entroMm: f.entroMm * g },
        cosa: { caso: pieghe },
        come: {
          continuita: { caso: [['liscio', 8], ['spigolo', f.spigolo ?? 0]] },
          angolo: { fisso: j % 2 ? 143 : -143, caso: 25 },
        },
        ritocchi: {
          'oggetto/grandezza': { fisso: g, caso: g * (f.casoGrandezza ?? 0.15) },
          'oggetto/specchiato': A_CASO,
          ...(f.schiaccia ? { 'passaggi/di-lato/di': f.schiaccia } : {}),
        },
      });
      if (j === n && c.coda) {
        regole.push({
          nome: `coda${i + 1}`,
          dove: { parte: `n${i + 1}.${j}`, etichetta: 'fine' },
          cosa: 'Coda (ricalco)',
          ritocchi: {
            'passaggi/piega/gradi': { fisso: 0, caso: 70 },
            'oggetto/grandezza': { fisso: g * 0.9, caso: g * 0.2 },
            'oggetto/specchiato': A_CASO,
          },
        });
      }
    });
  }
  lib[nome] = {
    tipo: 'oggetto',
    nome,
    parti,
    regole,
    nonSiToccano: { linee: true, margineMm: f.margineMm, tentativi: f.tentativi, ...(f.etichetta ? { etichetta: f.etichetta } : {}) },
  };
  return lib;
}

/**
 * Quattro versioni di una composizione (strade diverse, fatte da un generatore fisso):
 * il seme ne sceglie una. Così le strade cambiano da seme a seme e restano ragionate.
 */
function versioni(nome: string, fai: (caso: () => number, v: number) => Fascio, quante = 4): Libreria {
  const lib: Libreria = { ...ORIGINE };
  const nomi: string[] = [];
  for (let v = 0; v < quante; v++) {
    const n = `${nome} (${v + 1})`;
    Object.assign(lib, fascio(n, fai(mulberry32(1000 + v * 7919 + nome.length * 31), v)));
    nomi.push(n);
  }
  lib[nome] = {
    tipo: 'oggetto',
    nome,
    parti: [{ id: 'o', oggetto: 'Origine' }],
    regole: [
      {
        nome: 'versione',
        dove: { parte: 'o', etichetta: 'fine' },
        cosa: { caso: nomi.map((n): [string, number] => [n, 1]) },
        come: { continuita: 'spigolo', angolo: 0 },
      },
    ],
  };
  return lib;
}

/** Il punto di partenza di una composizione: non lascia inchiostro. */
const ORIGINE: Libreria = {
  Origine: { tipo: 'linea', nome: 'Origine', punti: [{ x: 0, y: 0 }, { x: 0.1, y: 0 }], penna: 'nessuna', inizio: false },
};

/** Le pieghe con un'etichetta: servono a "non si toccano" con l'ingombro. */
function pieghetichettate(etichetta: string): Libreria {
  const lib: Libreria = {};
  for (const n of PIEGHE) {
    const d = NASTRO[n] as Linea;
    lib[`${n} ·${etichetta}`] = { ...d, nome: `${n} ·${etichetta}`, etichette: [etichetta] };
  }
  return lib;
}

const lunghezza = (p: P[]): number => p.reduce((s, q, i) => (i ? s + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);

const tra = (caso: () => number, a: number, b: number): number => a + (b - a) * caso();

/** Offset vero di una linea: ogni punto si sposta di `d` mm sulla sua normale (sinistra se d > 0). */
function offset(p: P[], d: number, chiusa = false): P[] {
  return p.map((q, i) => {
    const a = p[i > 0 ? i - 1 : chiusa ? p.length - 2 : 0];
    const b = p[i < p.length - 1 ? i + 1 : chiusa ? 1 : p.length - 1];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: q.x - ((b.y - a.y) / l) * d, y: q.y + ((b.x - a.x) / l) * d };
  });
}

// --- Le composizioni ------------------------------------------------------------------

export const INTRECCI: Libreria = {
  ...NASTRO,
  ...PEZZI,
  ...pieghetichettate('giro'),
  // Tratti distesi: dritto, appena curvo, curvo (per tornare sulla strada dopo una piega),
  // e "a S", che si incurva da una parte e poi dall'altra.
  'Distesa dritta': lineaPiegata('Distesa dritta', 2.6, 4),
  Distesa: lineaPiegata('Distesa', 2.6, 30),
  'Distesa curva': lineaPiegata('Distesa curva', 2.6, 75),
  'Distesa a S': lineaPiegata('Distesa a S', 2.6, 30, fasce([1, 0.6, -0.6, -1])),

  // 1 · Tre corsie: tre nastri sulla stessa onda, spostata in su: un'eco. La distanza tra le
  // strade (36–40 mm) è quella che tiene i nastri separati; le pieghe di ognuno sono a caso.
  ...versioni('Tre corsie', (caso) => {
    const L = tra(caso, 170, 210);
    const amp = tra(caso, 6, 14);
    const per = tra(caso, 0.5, 1.1);
    const fase = tra(caso, 0, 6.28);
    const passo = tra(caso, 38, 42);
    return {
      corsie: [0, 1, 2].map((i) => ({ punti: posa(onda(L, amp, per, fase), 0, i * passo), grandezza: () => (i === 1 ? 0.45 : 0.55) })),
      margineMm: 3,
      tentativi: 24,
      entroMm: 7,
      passo: 34,
      spigolo: 0.4,
    };
  }),

  // 2 · Mazzo di nastri: cinque nastri partono attorno a un puntino, lasciando un vuoto di
  // 12 mm, e si aprono a ventaglio verso l'alto. In basso corrono distesi; salendo piegano.
  ...versioni('Mazzo di nastri', (caso) => {
    const n = 5;
    const apertura = tra(caso, 100, 140);
    const piega = tra(caso, -25, 25);
    return {
      corsie: Array.from({ length: n }, (_, i) => {
        const a = 90 - apertura / 2 + (apertura * i) / (n - 1);
        const L = tra(caso, 110, 150) * (1 - 0.25 * Math.abs(i / (n - 1) - 0.5));
        const punti = Array.from({ length: 21 }, (_, k) => {
          const u = k / 20;
          const ang = (a * Math.PI) / 180 + (piega * u * u * Math.PI) / 180;
          const r = 12 + L * u;
          return { x: r * Math.cos(ang), y: r * Math.sin(ang) };
        });
        return {
          punti,
          grandezza: (t: number) => 0.3 + 0.35 * t,
          pieghe: (t: number, j: number) => (t < 0.3 || j % 2 ? LISCIO : PIEGATE),
          coda: caso() < 0.5,
        };
      }),
      puntino: { x: 0, y: 0 },
      margineMm: 3,
      tentativi: 20,
      entroMm: 8,
      passo: 34,
      spigolo: 0.3,
    };
  }),

  // 3 · Righe: nastri orizzontali impilati come righe di scrittura (asemica). Interlinea
  // larga (28 mm); le pieghe sono schiacciate, più lunghe che alte, come lettere.
  // L'ultima riga è più corta, come un paragrafo che finisce.
  ...versioni('Righe', (caso) => {
    const n = Math.round(tra(caso, 4, 5));
    const L = tra(caso, 150, 180);
    const interlinea = tra(caso, 27, 30);
    return {
      corsie: Array.from({ length: n }, (_, i) => {
        const lung = i === n - 1 ? L * tra(caso, 0.35, 0.6) : L * tra(caso, 0.85, 1);
        const rientro = i === 0 ? tra(caso, 10, 22) : 0;
        const p = onda(lung - rientro, tra(caso, 0.5, 1.5), tra(caso, 0.5, 1.5), tra(caso, 0, 6), 20);
        return { punti: posa(p, rientro, -i * interlinea, tra(caso, -1.2, 1.2)), grandezza: () => 0.36 };
      }),
      schiaccia: 0.5,
      ritmo: 3,
      margineMm: 2.4,
      tentativi: 20,
      entroMm: 7,
      passo: 30,
      spigolo: 0.8,
      casoGrandezza: 0.25,
    };
  }),

  // 4 · Anelli: tre nastri su tre cerchi uno dentro l'altro (32 mm tra un cerchio e
  // l'altro), aperti ognuno in un punto diverso. I giri hanno l'etichetta: oltre alle linee,
  // non si toccano neanche gli ingombri dei giri di anelli diversi.
  ...versioni('Anelli', (caso) => {
    const r0 = tra(caso, 30, 34);
    return {
      corsie: [0, 1, 2].map((i) => {
        const a0 = tra(caso, 0, 360);
        return { punti: arco(r0 + i * 32, a0, a0 + tra(caso, 260, 320)), grandezza: () => 0.45 + 0.06 * i };
      }),
      margineMm: 3,
      tentativi: 20,
      entroMm: 7,
      passo: 34,
      spigolo: 0.3,
      etichetta: 'giro',
    };
  }),

  // 5 · Fasci a petalo: cinque fasci da tre nastri paralleli (offset di 7 mm), che escono da
  // un cuore vuoto e ci rientrano, a goccia. Vicino al cuore corrono lisci e vicini; piegano
  // solo in punta. 20° di vuoto tra un fascio e l'altro.
  ...versioni('Fasci a petalo', (caso) => {
    const fasci = 5;
    const cuore = tra(caso, 12, 16);
    const corsie: Corsia[] = [];
    const L0 = tra(caso, 55, 75);
    for (let f = 0; f < fasci; f++) {
      const phi = (360 * f) / fasci + tra(caso, -4, 4) + 90;
      const w = (360 / fasci - 20) / 2;
      const L = L0 * tra(caso, 0.85, 1.15);
      // La goccia: dal bordo del cuore esce, gira in punta e rientra. Va in senso antiorario.
      const goccia: P[] = Array.from({ length: 61 }, (_, k) => {
        const u = k / 60;
        const th = ((phi - w + 2 * w * u) * Math.PI) / 180;
        const r = cuore + L * Math.pow(Math.sin(Math.PI * u), 0.6);
        return { x: r * Math.cos(th), y: r * Math.sin(th) };
      });
      for (let i = 0; i < 3; i++) {
        corsie.push({
          // Offset verso dentro la goccia (a sinistra, d > 0), così i tre nastri restano annidati.
          punti: offset(goccia, i * 7).slice(i * 2, 61 - i * 2),
          grandezza: (t) => 0.3 + 0.12 * Math.sin(Math.PI * t),
          // Lisci vicino al cuore, pieghe solo in punta (t attorno a 0,5).
          pieghe: (t, j) => (i === 0 && Math.abs(t - 0.5) < 0.2 && j % 2 === 0 ? PIEGATE : LISCIO),
        });
      }
    }
    return { corsie, margineMm: 2.2, tentativi: 20, entroMm: 6, passo: 28, spigolo: 0 };
  }),
};
