/**
 * Fiori fatti col Banco, salvati come dati della grammatica e apribili dal
 * Banco (menu «apri», gruppo «fatti col Banco»).
 *
 * Tutti e due sono stati fatti con i clic sul Banco (Playwright, i passi sono
 * contati nel resoconto) e poi copiati con «copia i dati del disegno».
 *
 * - «Fiore a occhielli rifatto»: la regola A di Gio (#69) rifatta da zero,
 *   stelo → nodo liscio → occhiello → nodo con rientranza → giro, con i numeri
 *   di `src/composition/disegni/fiori.ts` (3,2 / 6,4 e 460° / 7,4 e 345°, giro
 *   a spigolo girato di −145°).
 * - «Germogli in croce»: inventato. Un petalo a uncino con cinque aperture,
 *   attaccato a se stesso alle aperture pari (a caso: se stesso 2, niente 1),
 *   due volte, 1:1; quattro germogli che crescono da un punto.
 */
import type { Libreria } from '../../core/grammatica';

export interface Inventato {
  id: string;
  nome: string;
  radice: string;
  libreria: Libreria;
}

export const INVENTATI: Inventato[] = [
  {
    id: 'banco-fiore-a-occhielli-rifatto',
    nome: 'Fiore a occhielli rifatto (regola A)',
    radice: "Fiore a occhielli rifatto",
    libreria: {
      "Fiore a occhielli rifatto": {
        "tipo": "oggetto",
        "nome": "Fiore a occhielli rifatto",
        "parti": [
          {
            "id": "base",
            "oggetto": "Stelo mio"
          }
        ],
        "regole": [
          {
            "nome": "occhiello",
            "dove": {
              "etichetta": "fine"
            },
            "cosa": "Occhiello mio",
            "come": {
              "angolo": 0,
              "continuita": "liscio"
            }
          },
          {
            "nome": "giro",
            "dove": {
              "etichetta": "fine",
              "parte": "occhiello"
            },
            "cosa": "Giro mio",
            "come": {
              "angolo": -145,
              "continuita": "spigolo"
            }
          }
        ]
      },
      "Stelo mio": {
        "tipo": "linea",
        "nome": "Stelo mio",
        "forma": {
          "punti": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 10,
              "y": 0
            }
          ]
        },
        "passaggi": [
          {
            "tipo": "allunga",
            "valori": {
              "di": 3.2
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 20
            }
          }
        ]
      },
      "Occhiello mio": {
        "tipo": "linea",
        "nome": "Occhiello mio",
        "forma": {
          "punti": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 10,
              "y": 0
            }
          ]
        },
        "passaggi": [
          {
            "tipo": "allunga",
            "valori": {
              "di": 6.4
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 460
            }
          }
        ]
      },
      "Giro mio": {
        "tipo": "linea",
        "nome": "Giro mio",
        "forma": {
          "punti": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 10,
              "y": 0
            }
          ]
        },
        "passaggi": [
          {
            "tipo": "allunga",
            "valori": {
              "di": 7.4
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 345
            }
          }
        ]
      }
    },
  },
  {
    id: 'banco-germogli-in-croce',
    nome: 'Germogli in croce (inventato)',
    radice: "Germogli in croce",
    libreria: {
      "Centro": {
        "tipo": "linea",
        "nome": "Centro",
        "penna": {
          "penna": "nessuna"
        },
        "forma": {
          "punti": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 0.3,
              "y": 0
            }
          ]
        },
        "inizio": false,
        "fine": false,
        "aperture": [
          {
            "etichetta": "raggi",
            "quante": 4,
            "da": 50,
            "a": 50,
            "direzione": {
              "ordine": [
                {
                  "u": 0,
                  "v": 0,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 1,
                  "v": 360,
                  "continuity": "C0",
                  "spanMode": "linear"
                }
              ],
              "anello": true
            }
          }
        ]
      },
      "Germoglio astratto": {
        "tipo": "oggetto",
        "nome": "Germoglio astratto",
        "parti": [
          {
            "id": "base",
            "oggetto": "Petalo con aperture"
          }
        ],
        "regole": [
          {
            "nome": "su se stesso",
            "dove": {
              "parte": "base",
              "etichetta": "aperture",
              "quali": "pari"
            },
            "cosa": {
              "caso": [
                [
                  "Petalo con aperture",
                  2
                ],
                [
                  null,
                  1
                ]
              ]
            },
            "volte": 2
          }
        ]
      },
      "Petalo con aperture": {
        "tipo": "oggetto",
        "nome": "Petalo con aperture",
        "parti": [
          {
            "id": "base",
            "oggetto": "Petalo"
          }
        ],
        "regole": []
      },
      "Petalo": {
        "tipo": "linea",
        "nome": "Petalo",
        "forma": {
          "punti": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 10,
              "y": 0
            }
          ]
        },
        "passaggi": [
          {
            "tipo": "allunga",
            "valori": {
              "di": 2.2
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 210
            }
          }
        ],
        "aperture": [
          {
            "etichetta": "aperture",
            "quante": 5,
            "direzione": 60
          }
        ]
      },
      "Germogli in croce": {
        "tipo": "oggetto",
        "nome": "Germogli in croce",
        "parti": [
          {
            "id": "centro",
            "oggetto": "Centro",
            "x": 60,
            "y": 0
          }
        ],
        "regole": [
          {
            "nome": "cresce da centro",
            "dove": {
              "parte": "centro",
              "etichetta": "raggi"
            },
            "cosa": "Germoglio astratto"
          }
        ]
      }
    },
  },
];
