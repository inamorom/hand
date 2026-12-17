/**
 * Cascate astratte: cose che pendono e cadono, da una linea in alto o da un punto.
 *
 * Nessun fiore vero: catene di gesti che si attaccano uno alla fine dell'altro
 * (regole con `volte`), anse della linea stessa, grappoli che ricadono da un
 * arco invisibile, terrazze d'acqua con giunti a raggio variabile, fili lunghi
 * che in fondo si aprono in corone, una goccia che si sdoppia.
 * y va verso l'alto: cadere = −90°.
 *
 * Tutto 1:1, tranne la grandezza delle coroncine in «Fili con corone», scritta
 * apposta come Valore per ordine. Ogni composizione è una regola: con semi
 * diversi fa disegni diversi della stessa famiglia. Numeri scelti a occhio
 * dall'agente (composizioni astratte, giro 2, 17/12, dopo i tre giudici).
 */

import { fasce, grafico, type Libreria, type Regola } from '../../../core/grammatica';
import { PEZZI, lineaPiegata } from '../pezzi';

/** Un giunto che lascia cadere: la direzione è quella del foglio, verso il basso, più o meno. */
const GIU = (caso: number) => ({ rispettoA: 'foglio' as const, angolo: { fisso: -90, caso } });
/** Il peso: un passaggio di linea che tira verso il basso del foglio. */
const PESO = (forza: number) => ({ tipo: 'tira-verso-un-lato', valori: { verso: -90, forza } });

export const CASCATE: Libreria = {
  ...PEZZI,

  // --- Gesti -----------------------------------------------------------------

  // Serpe: una S simmetrica: esce nel verso in cui è entrata.
  Serpe: lineaPiegata('Serpe', 4, 0, fasce([0.6, 1.2, 0.6, -0.6, -1.2, -0.6])),
  // Ansa: la linea stessa fa un occhiello allungato, come nella cascata di Gio (tavola 4):
  // parte dritta, gira stretta, si distende, chiude larga ed esce nel verso in cui è entrata.
  Ansa: lineaPiegata('Ansa', 6, 360, fasce([0.15, 0.5, 2.3, 1.7, 1.3, 0.9, 0.7, 0.7, 0.9, 1.3, 1.1, 0.2])),
  // Ricciolo: quasi dritto, poi si avvolge in punta, sempre più stretto.
  Ricciolo: lineaPiegata('Ricciolo', 4, 520, fasce([0.05, 0.1, 0.2, 0.4, 0.7, 1.1, 1.7, 2.5, 3.4, 4.4])),
  'Ansa piccola': lineaPiegata('Ansa piccola', 1.8, 360, fasce([0.15, 0.5, 2.3, 1.7, 1.3, 0.9, 0.7, 0.7, 0.9, 1.3, 1.1, 0.2])),
  Ricciolino: lineaPiegata('Ricciolino', 1.3, 480, fasce([0.05, 0.1, 0.2, 0.4, 0.7, 1.1, 1.7, 2.5, 3.4, 4.4])),
  // Bacca: un anello chiuso, piccolo.
  Bacca: lineaPiegata('Bacca', 1.1, 330, fasce([0.7, 1, 1.1, 1.1, 1, 0.9])),
  // Ciglio: un tratto corto appena piegato, per le corone.
  Ciglio: lineaPiegata('Ciglio', 0.4, 25),

  // --- 1 · Pioggia di anse --------------------------------------------------------
  Architrave: {
    tipo: 'linea',
    nome: 'Architrave',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 130, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'ganci', quante: { fisso: 6, caso: 1.6, intero: true }, da: 0, a: 100, irregolarita: 35, direzione: -90 }],
  },
  // Un filo: una testa, poi alcune onde (quante: a caso per filo), poi anse della linea stessa,
  // sempre più corte, a destra e a sinistra a turno. Una linea sola, senza staccare la penna.
  Filo: {
    tipo: 'oggetto',
    nome: 'Filo',
    // Il verso delle anse è del filo: tutte dalla stessa parte, come una molla che scende.
    specchiato: { caso: [[true, 1], [false, 1]] },
    etichette: ['filo'],
    // Il posto che il filo occupa per «non si toccano»: un cerchio attorno al suo centro.
    ingombro: 9,
    parti: [
      {
        id: 'testa',
        oggetto: 'Serpe',
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3, caso: 1 },
          'passaggi/piega/gradi': { fisso: 40, caso: 30 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
    regole: [
      {
        nome: 'onde',
        dove: { parte: 'testa', etichetta: 'fine' },
        cosa: 'Serpe',
        // Il punto in cui il filo smette di ondeggiare e comincia ad arricciarsi: a caso per filo.
        volte: { fisso: 1.5, caso: 1.5, intero: true },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 4, caso: 1 },
          'passaggi/piega/gradi': { fisso: 70, caso: 30 },
          'oggetto/specchiato': { turno: [false, true] },
        },
      },
      {
        nome: 'anse',
        dove: { parte: 'onde', etichetta: 'fine' },
        cosa: 'Ansa',
        volte: { fisso: 3, caso: 1.6, intero: true },
        ritocchi: {
          // Sempre più corte (a passi).
          'passaggi/allunga/di': { passi: { da: 5.5, passo: -0.8, min: 2.6 }, caso: 0.5 },
          'passaggi/piega/gradi': { fisso: 360, caso: 12 },
        },
      },
    ],
  },
  'Pioggia di anse': {
    tipo: 'oggetto',
    nome: 'Pioggia di anse',
    parti: [{ id: 'trave', oggetto: 'Architrave' }],
    // Due fili vicini non si toccano: un filo che tocca il vicino viene rimescolato.
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'filo', margine: 0, tentativi: 10 } }],
    regole: [
      {
        nome: 'fili',
        dove: { parte: 'trave', etichetta: 'ganci' },
        cosa: { caso: [['Filo', 7], [null, 1]] },
        come: { stacco: true, ...GIU(6) },
        ritocchi: {
          // Lungo la trave i fili si allungano verso il centro (per ordine): l'orlo fa una V.
          'parte/testa/passaggi/allunga/di': { ordine: grafico([[0, 1.5], [0.5, 5], [1, 1.5]]), caso: 0.8 },
          'regole/anse/volte': { ordine: grafico([[0, 2], [0.5, 5], [1, 2]]), caso: 0.8, intero: true },
        },
      },
    ],
  },

  // --- 2 · Terrazze d'acqua (rifatta) -----------------------------------------------
  // Salto: una linea che parte dove dice il giunto e il peso la fa ricadere: esce di lato
  // e si piega giù da sola, da qualunque parte parta. Sul bordo pende un velo di gocce.
  Salto: {
    tipo: 'linea',
    nome: 'Salto',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [{ tipo: 'allunga', valori: { di: 2.6 } }, { tipo: 'piega', valori: { gradi: 0 } }, PESO(1.1)],
    aperture: [
      { etichetta: 'velo', quante: { fisso: 3, caso: 2, intero: true }, da: 20, a: 65, irregolarita: 50, direzione: -90 },
      // Dal fondo del salto, accanto al giunto, può uscire un fiore.
      { etichetta: 'bordo', quante: 1, da: 100, a: 100, direzione: { fisso: 0, caso: 50 } },
    ],
  },
  // Goccia: un filo che cade ondeggiando.
  Goccia: lineaPiegata('Goccia', 1, 50, fasce([0.6, 1, 0.2, -0.8, -1, -0.2, 0.7, 0.9, 0.1, -0.6])),
  Coroncina: {
    tipo: 'oggetto',
    nome: 'Coroncina',
    parti: [
      {
        id: 'cuore',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 6, caso: 2, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -75], [1, 75]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'raggi',
        dove: { parte: 'cuore', etichetta: 'corona' },
        cosa: { caso: [['Ciglio', 5], ['Bacca', 1]] },
        come: { stacco: true, distanza: 1.2 },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 0.45, caso: 0.15 },
          'passaggi/piega/gradi': { fisso: 0, caso: 40 },
        },
      },
    ],
  },
  "Terrazze d'acqua": {
    tipo: 'oggetto',
    nome: "Terrazze d'acqua",
    parti: [
      {
        id: 'cima',
        oggetto: 'Salto',
        angolo: 0,
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 1 } },
      },
    ],
    regole: [
      {
        nome: 'terrazze',
        dove: { parte: 'cima', etichetta: 'fine' },
        cosa: 'Salto',
        // Quante terrazze: a caso.
        volte: { fisso: 5, caso: 2.4, intero: true },
        come: {
          // Quasi sempre un raccordo liscio, ogni tanto uno spigolo.
          continuita: { caso: [['liscio', 3], ['spigolo', 1]] },
          // Il raggio del raccordo: la penna non si stacca, il motore curva il tratto tra i due capi.
          distanza: { fisso: 3, caso: 2.6 },
          // Dove riparte: una volta di qua e una di là, ma di quanto lo decide il caso.
          // Ogni salto riparte verso lo stesso lato dell'oggetto, sempre più inclinato in giù
          // (deriva laterale per ordine): la cascata scende in diagonale e non torna sopra di sé.
          rispettoA: 'oggetto',
          angolo: { ordine: grafico([[0, -20], [1, -60]]), caso: 12 },
        },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3, caso: 1.3 },
          'passaggi/piega/gradi': { fisso: 0, caso: 25 },
          'passaggi/tira-verso-un-lato/forza': { fisso: 1.1, caso: 0.4 },
        },
      },
      {
        nome: 'gocce',
        dove: { parte: 'terrazze', etichetta: 'velo' },
        cosa: { caso: [['Goccia', 5], ['Bacca', 1], [null, 2]] },
        come: { stacco: true, distanza: 1.4, ...GIU(4) },
        ritocchi: {
          // Lunghezza a caso, più spesso corte.
          'passaggi/allunga/di': { fisso: 1.5, caso: 1.1, tendenza: -0.3 },
          'passaggi/piega/gradi': { fisso: 50, caso: 30 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'fiori',
        dove: { parte: 'terrazze', etichetta: 'bordo' },
        cosa: { caso: [['Ansa piccola', 2], ['Coroncina', 2], ['Ricciolino', 1], [null, 3]] },
        come: { stacco: { caso: [[true, 1], [false, 1]] }, distanza: 1.2 },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // --- 3 · Anse dall'arco (rifatta) -------------------------------------------------
  // Un arco disegnato, tremolante e mai uguale (curva, lunghezza e inclinazione a caso);
  // ne pendono pochi gesti grandi: anse che scendono, riccioli, piccoli scoppi.
  Perno: {
    tipo: 'linea',
    nome: 'Perno',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }] },
    inizio: false,
    // Inclinazione dell'arco: a caso.
    fine: { direzione: { fisso: 70, caso: 22 } },
  },
  Arco: {
    ...lineaPiegata('Arco', 11, -130, fasce([0.5, 1, 1.4, 1.1, 0.8, 0.6])),
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'pendenti', quante: { fisso: 5, caso: 1.4, intero: true }, da: 12, a: 88, irregolarita: 45, direzione: -90 }],
  },
  Peduncolo: lineaPiegata('Peduncolo', 2, 0, fasce([0.4, 1, 0.4])),
  // Un peduncolo e due-tre anse grandi, tutte dalla stessa parte, sempre più piccole.
  'Anse pendenti': {
    tipo: 'oggetto',
    nome: 'Anse pendenti',
    specchiato: { caso: [[true, 1], [false, 1]] },
    parti: [{ id: 'peduncolo', oggetto: 'Peduncolo' }],
    regole: [
      {
        nome: 'anse',
        dove: { parte: 'peduncolo', etichetta: 'fine' },
        cosa: 'Ansa',
        volte: { fisso: 2, caso: 1.4, intero: true },
        ritocchi: {
          'passaggi/allunga/di': { passi: { da: 4, passo: -1.2, min: 2 }, caso: 0.5 },
          'passaggi/piega/gradi': { fisso: 360, caso: 15 },
        },
      },
    ],
  },
  // Un peduncolo che finisce in un ricciolo grande.
  'Ricciolo pendente': {
    tipo: 'oggetto',
    nome: 'Ricciolo pendente',
    specchiato: { caso: [[true, 1], [false, 1]] },
    parti: [{ id: 'peduncolo', oggetto: 'Peduncolo' }],
    regole: [
      {
        nome: 'ricciolo',
        dove: { parte: 'peduncolo', etichetta: 'fine' },
        cosa: 'Ricciolo',
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.2, caso: 0.8 }, 'passaggi/piega/gradi': { fisso: 520, caso: 60 } },
      },
    ],
  },
  // Un peduncolo, un nodo, e un piccolo scoppio di raggi lunghi che si piegano.
  'Scoppio pendente': {
    tipo: 'oggetto',
    nome: 'Scoppio pendente',
    parti: [{ id: 'peduncolo', oggetto: 'Peduncolo' }],
    regole: [
      {
        nome: 'nodo',
        dove: { parte: 'peduncolo', etichetta: 'fine' },
        cosa: 'Puntino',
        come: { stacco: true, distanza: 1.5 },
        ritocchi: {
          'aperture/corona/quante': { fisso: 6, caso: 1.5, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, -80], [1, 80]]), caso: 8 },
        },
      },
      {
        nome: 'raggi',
        dove: { parte: 'nodo', etichetta: 'corona' },
        cosa: 'Ciglio',
        come: { stacco: true, distanza: 2 },
        ritocchi: {
          // I raggi di mezzo più lunghi (per ordine), ognuno piegato un po' a caso.
          'passaggi/allunga/di': { ordine: grafico([[0, 0.7], [0.5, 1.4], [1, 0.7]]), caso: 0.25 },
          'passaggi/piega/gradi': { fisso: 0, caso: 70 },
        },
      },
    ],
  },
  "Anse dall'arco": {
    tipo: 'oggetto',
    nome: "Anse dall'arco",
    parti: [{ id: 'perno', oggetto: 'Perno' }],
    regole: [
      {
        nome: 'arco',
        dove: { parte: 'perno', etichetta: 'fine' },
        cosa: 'Arco',
        ritocchi: {
          // Curva, lunghezza e tremolio dell'arco a caso: mai una parabola perfetta.
          'passaggi/piega/gradi': { fisso: -130, caso: 45 },
          'passaggi/allunga/di': { fisso: 12, caso: 3 },
          'passaggi/tremolio/mm': { fisso: 2.2, caso: 1.2 },
          'passaggi/tremolio/onda': { fisso: 28, caso: 10 },
        },
      },
      {
        nome: 'pendenti',
        dove: { parte: 'arco', etichetta: 'pendenti' },
        cosa: { caso: [['Anse pendenti', 4], ['Ricciolo pendente', 2], ['Scoppio pendente', 2], [null, 1]] },
        come: { stacco: true, distanza: 1.5, ...GIU(8) },
        ritocchi: {
          // Al centro dell'arco pendono più lunghi.
          'parte/peduncolo/passaggi/allunga/di': { ordine: grafico([[0, 1], [0.5, 3.2], [1, 1]]), caso: 0.8 },
          'parte/peduncolo/passaggi/piega/gradi': { fisso: 0, caso: 20 },
        },
      },
    ],
  },

  // --- 4 · Fili con corone ----------------------------------------------------------
  // Il ventaglio: un arco piccolissimo che non lascia segno; i fili escono lungo il suo bordo.
  // Quanto è aperto (i gradi dell'arco) e quanti fili: a caso.
  Ventaglio: {
    ...lineaPiegata('Ventaglio', 0.3, -190, fasce([1])),
    penna: { penna: 'nessuna' },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'fili', quante: { fisso: 12, caso: 4, intero: true }, da: 0, a: 100, direzione: 90 }],
  },
  'Filo lungo': {
    tipo: 'linea',
    nome: 'Filo lungo',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [
      { tipo: 'allunga', valori: { di: 6 } },
      { tipo: 'piega', valori: { gradi: 20 }, grafici: { lungo: fasce([0.6, 1, 0.5, -0.4, -1, -0.6, 0.3, 0.9]) } },
      // Il peso: escono di lato e poi ricadono, come un salice.
      PESO(0.5),
    ],
  },
  // Lo stesso filo che in fondo si arriccia.
  'Filo a ricciolo': {
    tipo: 'linea',
    nome: 'Filo a ricciolo',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [
      { tipo: 'allunga', valori: { di: 6 } },
      PESO(0.5),
      { tipo: 'piega', valori: { gradi: 420 }, grafici: { lungo: fasce([0, 0, 0, 0, 0, 0, 0.1, 0.4, 1.5, 3.5]) } },
    ],
  },
  'Fili con corone': {
    tipo: 'oggetto',
    nome: 'Fili con corone',
    parti: [
      {
        id: 'ventaglio',
        oggetto: 'Ventaglio',
        angolo: -85,
        ritocchi: { 'passaggi/piega/gradi': { fisso: -190, caso: 70 } },
      },
      { id: 'cuore', oggetto: 'Puntino' },
    ],
    regole: [
      {
        nome: 'fili',
        dove: { parte: 'ventaglio', etichetta: 'fili' },
        cosa: { caso: [['Filo lungo', 6], ['Filo a ricciolo', 1]] },
        come: { stacco: true, distanza: 2.6 },
        ritocchi: {
          // I fili di mezzo sono i più lunghi.
          'passaggi/allunga/di': { ordine: grafico([[0, 5], [0.5, 10], [1, 5]]), caso: 2.2 },
          'passaggi/tira-verso-un-lato/forza': { fisso: 0.5, caso: 0.25 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
      {
        nome: 'corone',
        dove: { parte: 'fili', etichetta: 'fine' },
        cosa: { caso: [['Coroncina', 6], [null, 1]] },
        come: { stacco: true, distanza: 1.6 },
        ritocchi: {
          // Grandezza scritta apposta (regola 7): le corone crescono verso il centro del ventaglio.
          'oggetto/grandezza': { ordine: grafico([[0, 0.8], [0.5, 2.2], [1, 0.8]]), caso: 0.2 },
        },
      },
    ],
  },

  // --- 5 · Goccia che si sdoppia ------------------------------------------------------
  // Una forcella: una linea appena curva che in fondo ha due aperture, una a sinistra e una a destra.
  Forcella: {
    ...lineaPiegata('Forcella', 2, 0, fasce([0.5, 1, 0.5])),
    etichette: ['ramo'],
    ingombro: 2.6,
    fine: false,
    aperture: [{ etichetta: 'rami', quante: 2, da: 100, a: 100, direzione: { turno: [38, -38], caso: 10 } }],
  },
  'Goccia che si sdoppia': {
    tipo: 'oggetto',
    nome: 'Goccia che si sdoppia',
    parti: [
      {
        id: 'radice',
        oggetto: 'Forcella',
        angolo: -90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.4, caso: 1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 20 } },
      },
    ],
    // I rami non si toccano: un ramo nuovo che ne tocca un altro viene rimescolato.
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'ramo', margine: 0.3, tentativi: 20 } }],
    regole: [
      // Quattro generazioni: a ogni generazione i rami sono più corti, più piegati, e si fermano più spesso.
      ...[
        { da: 'radice', fermati: 0, lungo: 2.8, gradi: 10 },
        { da: 'g1', fermati: 1, lungo: 2.3, gradi: 30 },
        { da: 'g2', fermati: 3, lungo: 1.8, gradi: 50 },
        { da: 'g3', fermati: 6, lungo: 1.4, gradi: 70 },
      ].map(
        (g, i): Regola => ({
          nome: `g${i + 1}`,
          dove: { parte: g.da, etichetta: 'rami' },
          cosa: { caso: [['Forcella', 10], [null, g.fermati]] },
          come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: -90, forza: { fisso: 0.18, caso: 0.1 } } }] },
          ritocchi: {
            'passaggi/allunga/di': { fisso: g.lungo, caso: 0.5 },
            'passaggi/piega/gradi': { fisso: g.gradi, caso: 15 },
          },
          // Il ramo di sinistra (aperture dispari) gira a sinistra, quello di destra a destra.
          singoli: Object.fromEntries(Array.from({ length: 2 ** (i + 1) }, (_, j) => [j + 1, { 'oggetto/specchiato': j % 2 === 1 }])),
        }),
      ),
      {
        nome: 'gocce',
        dove: { parte: 'g4', etichetta: 'rami' },
        cosa: { caso: [['Ricciolo', 3], ['Ansa piccola', 2], [null, 2]] },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 1.5, caso: 0.4 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },

  // --- 6 · Goccia che sboccia (giro 4) ---------------------------------------------------
  // La goccia che si sdoppia, più audace: scende, si apre largo, e all'ultima generazione
  // il peso si rovescia: i rami risalgono come un candelabro e finiscono in anse grandi.
  'Forcella larga': {
    ...lineaPiegata('Forcella larga', 2, 0, fasce([0.5, 1, 0.5])),
    fine: false,
    aperture: [{ etichetta: 'rami', quante: 2, da: 100, a: 100, direzione: { turno: [55, -55], caso: 15 } }],
  },
  'Goccia che sboccia': {
    tipo: 'oggetto',
    nome: 'Goccia che sboccia',
    parti: [
      {
        id: 'radice',
        oggetto: 'Forcella larga',
        angolo: -90,
        ritocchi: { 'passaggi/allunga/di': { fisso: 3.6, caso: 1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 25 } },
      },
    ],
    regole: [
      // Tre generazioni: le prime due cadono, la terza sale (il verso del peso cambia per generazione).
      ...[
        { da: 'radice', fermati: 0, lungo: 3, gradi: 20, verso: -90, forza: 0.25 },
        { da: 'g1', fermati: 1, lungo: 2.4, gradi: 40, verso: -90, forza: 0.15 },
        { da: 'g2', fermati: 2, lungo: 3, gradi: 25, verso: 90, forza: 0.8 },
      ].map(
        (g, i): Regola => ({
          nome: `g${i + 1}`,
          dove: { parte: g.da, etichetta: 'rami' },
          cosa: { caso: [['Forcella larga', 10], [null, g.fermati]] },
          ritocchi: {
            'passaggi/allunga/di': { fisso: g.lungo, caso: 0.6 },
            'passaggi/piega/gradi': { fisso: g.gradi, caso: 20 },
          },
          come: { passaggi: [{ tipo: 'tira-verso-un-lato', valori: { verso: g.verso, forza: { fisso: g.forza, caso: 0.1 } } }] },
          singoli: Object.fromEntries(Array.from({ length: 2 ** (i + 1) }, (_, j) => [j + 1, { 'oggetto/specchiato': j % 2 === 1 }])),
        }),
      ),
      {
        nome: 'fiori',
        // Un solo occhiello per forcella: solo sul ramo di sinistra (aperture dispari).
        dove: { parte: 'g3', etichetta: 'rami', quali: 'dispari' },
        cosa: { caso: [['Ansa', 4], ['Ricciolo', 1], [null, 1]] },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 2, caso: 0.6 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },

  // --- 7 · Fontana (giro 4) --------------------------------------------------------------
  // Da un punto in basso partono getti verso l'alto; il peso li piega e li fa ricadere.
  // I getti di mezzo salgono di più (per ordine); dove ricadono si apre qualcosa.
  Getto: {
    tipo: 'linea',
    nome: 'Getto',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [{ tipo: 'allunga', valori: { di: 6 } }, { tipo: 'piega', valori: { gradi: 0 } }, PESO(0.9)],
  },
  Fontana: {
    tipo: 'oggetto',
    nome: 'Fontana',
    parti: [
      {
        id: 'bocca',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 8, caso: 2, intero: true },
          // Il ventaglio verso l'alto: quanto è aperto cambia da fontana a fontana.
          'aperture/corona/direzione': { ordine: grafico([[0, 55], [1, 125]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'getti',
        dove: { parte: 'bocca', etichetta: 'corona' },
        cosa: 'Getto',
        come: { stacco: true, distanza: 2.5 },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 6], [0.5, 11], [1, 6]]), caso: 1.5 },
          // Il getto gira verso l'esterno (lato del ventaglio, per ordine) e il peso lo fa ricadere.
          'passaggi/piega/gradi': { ordine: grafico([[0, -100], [0.5, 0], [1, 100]]), caso: 25 },
          'passaggi/tira-verso-un-lato/forza': { fisso: 1.6, caso: 0.4 },
        },
      },
      {
        nome: 'ricadute',
        dove: { parte: 'getti', etichetta: 'fine' },
        cosa: { caso: [['Coroncina', 3], ['Ricciolino', 2], ['Ansa piccola', 2], ['Goccia', 2], [null, 1]] },
        come: { stacco: { caso: [[true, 1], [false, 1]] }, distanza: 1.2 },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // --- 8 · Gomitolo che si scioglie (giro 4) ------------------------------------------------
  // Una linea sola, senza steli: solo giri, anse e onde, uno attaccato alla fine dell'altro.
  // In alto piccoli e stretti, in basso sempre più larghi (a passi): il gomitolo si srotola cadendo.
  // Giro ovale: un giro intero che stringe due volte, quindi allungato, mai un cerchio.
  'Giro ovale': lineaPiegata('Giro ovale', 3, 360, fasce([0.2, 1.9, 0.5, 0.4, 2.1, 0.8, 0.3])),
  'Gomitolo che si scioglie': {
    tipo: 'oggetto',
    nome: 'Gomitolo che si scioglie',
    parti: [{ id: 'capo', oggetto: 'Serpe', angolo: -90, ritocchi: { 'passaggi/allunga/di': 1.5, 'passaggi/piega/gradi': { fisso: 0, caso: 60 } } }],
    regole: [
      {
        nome: 'giri',
        dove: { parte: 'capo', etichetta: 'fine' },
        cosa: { caso: [['Giro ovale', 3], ['Ansa', 3]] },
        volte: { fisso: 11, caso: 3, intero: true },
        // Un po' di peso a ogni nodo: il gomitolo si srotola verso il basso.
        come: { passaggi: [PESO(0.35)] },
        ritocchi: {
          'passaggi/allunga/di': { passi: { da: 2, passo: 0.45, max: 6.5 }, caso: 0.6 },
          'passaggi/piega/gradi': { fisso: 360, caso: 25 },
          // Ogni giro schiacciato di traverso e un po' tremante, ognuno a modo suo.
          'passaggi/di-lato/di': { fisso: 0.9, caso: 0.2 },
          'passaggi/tremolio/mm': { fisso: 0.6, caso: 0.4 },
          'passaggi/tremolio/onda': { fisso: 7, caso: 3 },
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },

  // --- 9 · Fontana nel vento (giro 6) --------------------------------------------------------
  // La Fontana con un vento: un secondo «tira verso un lato» sui getti. Verso e forza del vento
  // sono valori con un nome: letti una volta per fontana, uguali per tutti i suoi getti.
  'Getto nel vento': {
    tipo: 'linea',
    nome: 'Getto nel vento',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
    passaggi: [
      { tipo: 'allunga', valori: { di: 6 } },
      { tipo: 'piega', valori: { gradi: 0 } },
      PESO(0.9),
    ],
  },
  'Fontana nel vento': {
    tipo: 'oggetto',
    nome: 'Fontana nel vento',
    valori: {
      // Verso dove spinge il vento (0° = destra, 180° = sinistra) e quanto: tutto il ventaglio si piega.
      vento: { valore: { fisso: 90, caso: 75 }, a: ['giunto/passaggi/vento/verso'] },
      forza: { valore: { fisso: 0.5, caso: 0.25 }, a: ['giunto/passaggi/vento/forza'] },
    },
    parti: [
      {
        id: 'bocca',
        oggetto: 'Puntino',
        ritocchi: {
          'aperture/corona/quante': { fisso: 8, caso: 2, intero: true },
          'aperture/corona/direzione': { ordine: grafico([[0, 55], [1, 125]]), caso: 8 },
        },
      },
    ],
    regole: [
      {
        nome: 'getti',
        dove: { parte: 'bocca', etichetta: 'corona' },
        cosa: 'Getto nel vento',
        // Il vento sul giunto: ogni getto parte girato verso il vento.
        come: { stacco: true, distanza: 2.5, passaggi: [{ tipo: 'tira-verso-un-lato', nome: 'vento', valori: { verso: 90, forza: 0 } }] },
        ritocchi: {
          'passaggi/allunga/di': { ordine: grafico([[0, 6], [0.5, 11], [1, 6]]), caso: 1.5 },
          'passaggi/piega/gradi': { ordine: grafico([[0, -100], [0.5, 0], [1, 100]]), caso: 25 },
          'passaggi/tira-verso-un-lato/forza': { fisso: 1.6, caso: 0.4 },
        },
      },
      {
        nome: 'ricadute',
        dove: { parte: 'getti', etichetta: 'fine' },
        cosa: { caso: [['Coroncina', 3], ['Ricciolino', 2], ['Ansa piccola', 2], ['Goccia', 2], [null, 1]] },
        come: { stacco: { caso: [[true, 1], [false, 1]] }, distanza: 1.2 },
        ritocchi: { 'oggetto/specchiato': { caso: [[true, 1], [false, 1]] } },
      },
    ],
  },

  // --- 10 · Coriandoli (giro 6) ----------------------------------------------------------------
  // Niente fili: da una linea in alto che non lascia segno cadono gesti staccati, ognuno a una
  // quota diversa (la distanza del giunto, a caso) e girato a caso. Al centro cadono più in basso
  // (per ordine). I coriandoli non si toccano.
  'Cielo': {
    tipo: 'linea',
    nome: 'Cielo',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 110, y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'ganci', quante: { fisso: 17, caso: 4, intero: true }, da: 0, a: 100, irregolarita: 70, direzione: -90 }],
  },
  'C ansa': { ...lineaPiegata('C ansa', 3.2, 360, fasce([0.15, 0.5, 2.3, 1.7, 1.3, 0.9, 0.7, 0.7, 0.9, 1.3, 1.1, 0.2])), etichette: ['coriandolo'] },
  'C ricciolo': { ...lineaPiegata('C ricciolo', 2.6, 480, fasce([0.05, 0.1, 0.2, 0.4, 0.7, 1.1, 1.7, 2.5, 3.4, 4.4])), etichette: ['coriandolo'] },
  'C onda': { ...lineaPiegata('C onda', 2.6, 110, fasce([0.6, 1.2, 0.6, -0.6, -1.2, -0.6])), etichette: ['coriandolo'] },
  'C giro': { ...lineaPiegata('C giro', 1.9, 330, fasce([0.7, 1, 1.1, 1.1, 1, 0.9])), etichette: ['coriandolo'] },
  'C scoppio': { tipo: 'oggetto', nome: 'C scoppio', etichette: ['coriandolo'], parti: [{ id: 'c', oggetto: 'Coroncina' }], regole: [] },
  Coriandoli: {
    tipo: 'oggetto',
    nome: 'Coriandoli',
    parti: [{ id: 'cielo', oggetto: 'Cielo' }],
    passaggi: [{ tipo: 'non-si-toccano', valori: { etichetta: 'coriandolo', margine: 1, tentativi: 16 } }],
    regole: [
      {
        nome: 'cadono',
        dove: { parte: 'cielo', etichetta: 'ganci' },
        cosa: { caso: [['C ansa', 3], ['C ricciolo', 3], ['C onda', 2], ['C giro', 2], ['C scoppio', 2], [null, 1]] },
        come: {
          stacco: true,
          // Quanto in basso cade: a caso, e più in basso al centro.
          distanza: { ordine: grafico([[0, 15], [0.5, 70], [1, 15]]), caso: 28 },
          // Girato come capita.
          rispettoA: 'foglio',
          angolo: { fisso: -90, caso: 180 },
        },
        ritocchi: {
          'oggetto/specchiato': { caso: [[true, 1], [false, 1]] },
        },
      },
    ],
  },
};
