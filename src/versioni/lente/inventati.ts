/**
 * I fiori fatti con la Lente, salvati come dati della grammatica.
 *
 * Tutti e due sono stati costruiti nella Lente, coi gesti (vedi
 * /mnt/project-files/interfaccia/versioni/lente.md), poi copiati qui dalla
 * libreria com'era alla fine. Si aprono dalla scena: sono gli ultimi due
 * disegni della fila.
 *
 * 1 · Fiore rifatto (regola A): stelo → nodo → Occhiello → nodo (spigolo,
 *     −145°) → Giro. Le linee Occhiello e Giro sono quelle di Gio
 *     (src/composition/disegni/fiori.ts), lo stelo è nuovo. 13 passi.
 * 2 · Girandola (inventato): uno stelo, un puntino con dieci aperture in
 *     tondo; alle aperture pari, a caso, un giro, un occhiello tondo o niente;
 *     alla prima apertura libera la stessa testa attaccata a se stessa, grande
 *     uguale (1:1, A + A = B, Gio #50). 12 passi, più i numeri messi a mano.
 */
import { grafico, type Libreria } from '../../core/grammatica';
import { lineaPiegata } from '../../composition/disegni/pezzi';

export const INVENTATI: Libreria = {
  // --- 1 · Il fiore della regola A, rifatto attaccando pezzi.
  'Stelo rifatto': { ...lineaPiegata('Stelo rifatto', 3, 20), inizio: false },
  'Fiore rifatto (regola A)': {
    tipo: 'oggetto',
    nome: 'Fiore rifatto (regola A)',
    parti: [{ id: 'stelo', oggetto: 'Stelo rifatto', angolo: 80 }],
    regole: [
      { nome: 'occhiello', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Occhiello' },
      { nome: 'giro', dove: { parte: 'occhiello', etichetta: 'fine' }, cosa: 'Giro', come: { continuita: 'spigolo', angolo: -145 } },
    ],
  },

  // --- 2 · Girandola: un fiore astratto inventato.
  'Stelo girandola': { ...lineaPiegata('Stelo girandola', 4.2, -24, grafico([[0, 0.2], [0.6, 1], [1, 1.6]])), inizio: false },
  'Testa girandola': {
    tipo: 'oggetto',
    nome: 'Testa girandola',
    parti: [{ id: 'stelo', oggetto: 'Stelo girandola', angolo: 84 }],
    regole: [
      {
        nome: 'puntino',
        dove: { parte: 'stelo', etichetta: 'fine' },
        cosa: 'Puntino',
        ritocchi: { 'aperture/corona/quante': 10 },
      },
      {
        nome: 'petali',
        dove: { parte: 'puntino', etichetta: 'corona', quali: 'pari' },
        // A caso: un giro, un occhiello tondo, oppure niente (l'apertura resta vuota).
        cosa: { caso: [['Giro', 3], ['Occhiello tondo', 2], [null, 1]] },
        come: { stacco: true, distanza: 2.5 },
        ritocchi: {
          'passaggi/allunga/di': { fisso: 3.4, caso: 0.9 },
          'passaggi/piega/gradi': { fisso: 330, caso: 40 },
        },
      },
    ],
  },
  Girandola: {
    tipo: 'oggetto',
    nome: 'Girandola',
    parti: [{ id: 'primo', oggetto: 'Testa girandola' }],
    // La testa attaccata a se stessa, grande uguale, alla prima apertura libera della corona.
    regole: [{ nome: 'secondo', dove: { parte: 'primo', etichetta: 'corona', quali: 'prima' }, cosa: 'Testa girandola' }],
  },
};

export const DISEGNI_INVENTATI: Array<{ id: string; nome: string; radice: string }> = [
  { id: 'rifatto-a', nome: 'Fiore rifatto (regola A)', radice: 'Fiore rifatto (regola A)' },
  { id: 'girandola', nome: 'Girandola (inventato)', radice: 'Girandola' },
];
