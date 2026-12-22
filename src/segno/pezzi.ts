/**
 * I pezzi con cui si scrive un segno. Sono oggetti della grammatica come tutti
 * gli altri: niente qui e' speciale per questa pagina, e qualunque oggetto della
 * libreria (anche i disegni di Gio, anche un segno salvato) puo' stare dove sta
 * uno di questi.
 */

import { CORONE, FIORI, lineaPiegata } from '../composition/disegni';
import { listCurveGenerators } from '../core/curveGenerators';
import { fasce, grafico, type Grafico, type Gruppo, type Libreria, type Oggetto } from '../core/grammatica';

/** Un occhiello a goccia: parte largo, stringe in cima, torna largo. */
export const GOCCIA: Grafico = fasce([0.15, 0.6, 1.4, 1.85, 1.85, 1.4, 0.6, 0.15]);

/** Ogni linea della libreria ha pronte le aperture lungo di se': spente (0) finche' non ci cresce qualcosa. */
const RAMI: Gruppo = {
  etichetta: 'rami',
  quante: 0,
  da: 15,
  a: 85,
  direzione: { turno: [55, -55] },
  giunto: { continuita: 'liscio' },
};

const anello = (nome: string, quante: number, distanza: number, cosa: string, ritocchi: Record<string, unknown>, caso = 0): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [
    {
      id: 'centro',
      oggetto: 'Centro',
      ritocchi: {
        'aperture/giro/quante': quante,
        'aperture/giro/direzione': { ordine: grafico([[0, 0], [1, 360]]), anello: true, caso },
      },
    },
  ],
  regole: [
    { nome: 'giro', dove: { parte: 'centro', etichetta: 'giro' }, cosa, come: { stacco: true, distanza }, ritocchi },
  ],
});

export const PEZZI_DEL_SEGNO: Libreria = {
  // Da dove parte la penna: non lascia inchiostro.
  Avvio: {
    tipo: 'linea',
    nome: 'Avvio',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 0.01, y: 0 }] },
    inizio: false,
  },
  Curva: lineaPiegata('Curva', 3, -40),
  'Occhiello a goccia': lineaPiegata('Occhiello a goccia', 5.5, 292, GOCCIA),
  // Come i petali di Gio: nasce a punta, si apre tondo, torna vicino a dove e' partito.
  'Petalo tondo': lineaPiegata('Petalo tondo', 5.2, 262, fasce([0.12, 0.35, 0.9, 1.35, 1.55, 1.55, 1.4, 1.2, 0.9, 0.65])),
  // Un occhiello largo e basso, non fatto col compasso.
  'Occhiello schiacciato': lineaPiegata('Occhiello schiacciato', 5.5, 335, fasce([0.3, 0.6, 1.5, 2.1, 1.2, 0.55, 0.45, 0.9, 1.9, 1.5, 0.7, 0.3])),
  Punto: {
    tipo: 'linea',
    nome: 'Punto',
    forma: { punti: [{ x: 0, y: 0 }, { x: 0.3, y: 0 }] },
  },
  // Un punto senza inchiostro con un ventaglio e un giro di aperture attorno.
  Centro: {
    tipo: 'linea',
    nome: 'Centro',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: 0.01, y: 0 }] },
    inizio: false,
    aperture: [
      { etichetta: 'giro', quante: 0, da: 50, a: 50, direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true } },
      { etichetta: 'ventaglio', quante: 0, da: 50, a: 50, direzione: { ordine: grafico([[0, -48], [1, 48]]) } },
    ],
  },
  'Baffo del ventaglio': { ...lineaPiegata('Baffo del ventaglio', 1.2, 24), fine: false },
  Baffi: {
    tipo: 'oggetto',
    nome: 'Baffi',
    parti: [{ id: 'centro', oggetto: 'Centro', ritocchi: { 'aperture/ventaglio/quante': 3 } }],
    regole: [
      {
        nome: 'baffi',
        dove: { parte: 'centro', etichetta: 'ventaglio' },
        cosa: 'Baffo del ventaglio',
        come: { stacco: true, distanza: 1.4 },
        ritocchi: { 'passaggi/allunga/di': { turno: [1.2, 1.05, 1.3] }, 'passaggi/piega/gradi': { ordine: grafico([[0, -30], [0.5, 12], [1, 30]]) } },
      },
    ],
  },

  // --- Teste da mettere in punta. Sono oggetti come gli altri: con questi si puo' riempire anche un ramo.
  Stella: {
    tipo: 'oggetto',
    nome: 'Stella',
    parti: [{ id: 'punto', oggetto: 'Punto' }, { id: 'raggi', oggetto: 'Raggiera' }],
    regole: [],
  },
  Raggiera: anello('Raggiera', 9, 1.8, 'Raggio della stella', { 'passaggi/allunga/di': { fisso: 0.95, caso: 0.25 }, 'passaggi/piega/gradi': { fisso: 0, caso: 26 } }, 6),
  'Raggio della stella': { ...lineaPiegata('Raggio della stella', 1, 0), fine: false },
  Rosetta: anello('Rosetta', 5, 0.6, 'Petalo', { 'passaggi/allunga/di': { fisso: 2.9, caso: 0.35 } }, 5),
  Petalo: { ...lineaPiegata('Petalo', 2.9, 236, GOCCIA), fine: false },
  Lobi: {
    tipo: 'oggetto',
    nome: 'Lobi',
    parti: [{ id: 'primo', oggetto: 'Petalo', ritocchi: { 'passaggi/allunga/di': { fisso: 4, caso: 0.4 } } }, { id: 'secondo', oggetto: 'Petalo', angolo: 0, ritocchi: { 'passaggi/allunga/di': { fisso: 3.5, caso: 0.4 }, 'oggetto/specchiato': true } }],
    regole: [],
  },
  Gomitolo: {
    tipo: 'oggetto',
    nome: 'Gomitolo',
    parti: [{ id: 'primo', oggetto: 'Giro del gomitolo' }],
    regole: [
      { nome: 'giri', dove: { parte: 'primo', etichetta: 'fine' }, cosa: 'Giro del gomitolo', volte: { fisso: 4, caso: 1, intero: true } },
    ],
  },
  'Giro del gomitolo': {
    ...lineaPiegata('Giro del gomitolo', 4.4, 318, fasce([0.55, 1.5, 0.7, 1.35, 0.9, 0.6])),
    passaggi: [
      { tipo: 'allunga', valori: { di: { fisso: 4.2, caso: 1.3 } } },
      { tipo: 'piega', valori: { gradi: { fisso: 318, caso: 30 } }, grafici: { lungo: fasce([0.55, 1.5, 0.7, 1.35, 0.9, 0.6]) } },
    ],
  },
  Colonna: {
    tipo: 'oggetto',
    nome: 'Colonna',
    parti: [{ id: 'primo', oggetto: 'Giro della colonna' }],
    regole: [
      { nome: 'giri', dove: { parte: 'primo', etichetta: 'fine' }, cosa: 'Giro della colonna', volte: 6 },
    ],
  },
  'Giro della colonna': {
    ...lineaPiegata('Giro della colonna', 2.6, 352, GOCCIA),
    passaggi: [
      { tipo: 'allunga', valori: { di: { fisso: 2.6, caso: 0.7 } } },
      { tipo: 'piega', valori: { gradi: { fisso: 356, caso: 14 } }, grafici: { lungo: fasce([0.05, 0.4, 1.7, 2, 2, 1.7, 0.4, 0.05]) } },
    ],
  },
};

/** Ogni famiglia di curve del registro aperto e' anche un pezzo da attaccare (#52). */
export const CURVE_DEL_REGISTRO: Libreria = Object.fromEntries(
  listCurveGenerators().map((g) => {
    const nome = g.name.replace(/[/§·.]/g, ' ');
    return [nome, { tipo: 'linea' as const, nome, forma: { famiglia: g.id } }];
  }),
);

/** Tutto quello che si puo' attaccare: i pezzi, e i disegni di Gio gia' scritti nella grammatica. */
export const LIBRERIA: Libreria = Object.fromEntries(
  Object.entries({ ...CORONE, ...FIORI, ...CURVE_DEL_REGISTRO, ...PEZZI_DEL_SEGNO }).map(([id, def]) => {
    if (def.tipo !== 'linea' || def.penna?.penna === 'nessuna' || def.aperture?.some((g) => g.etichetta === 'rami')) return [id, def];
    return [id, { ...def, aperture: [...(def.aperture ?? []), RAMI] }];
  }),
);

