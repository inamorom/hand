/**
 * Albero · i disegni fatti con questa versione, salvati come dati della
 * grammatica. Si aprono dalla scheda del Foglio (menu «disegno», gruppo
 * «fatti con Albero»).
 *
 * Tutti e due sono stati costruiti con l'interfaccia, col mouse e la tastiera
 * (prova scritta con Playwright, passi contati nel resoconto albero.md), e poi
 * copiati qui col tasto «⧉ copia i dati» della scheda del Foglio:
 *
 * - «Girandola» (inventato, 39 passi): un cuore quasi chiuso con una corona di
 *   12 aperture girate verso fuori; alle pari attacca a caso un ricciolo, un
 *   baffo dritto o niente; ogni ricciolo riparte dalla sua fine due volte di
 *   fila, a spigolo di 140°, sempre 1:1. Il ricciolo piega 250° ± 60° a caso e
 *   ha uno spessore che si gonfia a un terzo. Numeri scelti a occhio
 *   dall'agente, per giocare: niente botanica.
 * - «Fiore A» (21 passi): la regola A di Gio rifatta da zero, stelo → nodo →
 *   occhiello → nodo → giro, con il giunto del giro a spigolo.
 */

import type { Libreria } from '../../core/grammatica';

export const GIRANDOLA: Libreria = {
  "Cuore": {
    "tipo": "linea",
    "nome": "Cuore",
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
          "di": 1.3
        }
      },
      {
        "tipo": "piega",
        "valori": {
          "gradi": 330
        }
      }
    ],
    "aperture": [
      {
        "etichetta": "corona",
        "quante": 12,
        "direzione": -80
      }
    ]
  },
  "Ricciolo": {
    "tipo": "linea",
    "nome": "Ricciolo",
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
          "di": 1.8
        }
      },
      {
        "tipo": "piega",
        "valori": {
          "gradi": {
            "fisso": 250,
            "caso": 60
          }
        }
      }
    ],
    "lungo": {
      "width": {
        "grafico": [
          {
            "u": 0,
            "v": 1,
            "continuity": "C1"
          },
          {
            "u": 0.296,
            "v": 2.83,
            "continuity": "C1"
          },
          {
            "u": 1,
            "v": 1,
            "continuity": "C1"
          }
        ]
      }
    }
  },
  "Baffo dritto": {
    "tipo": "linea",
    "nome": "Baffo dritto",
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
          "di": 1.3
        }
      },
      {
        "tipo": "piega",
        "valori": {
          "gradi": 15
        }
      }
    ]
  },
  "Girandola": {
    "tipo": "oggetto",
    "nome": "Girandola",
    "parti": [
      {
        "id": "cuore",
        "oggetto": "Cuore"
      }
    ],
    "regole": [
      {
        "nome": "ricciolo",
        "dove": {
          "parte": "cuore",
          "etichetta": "corona",
          "quali": "pari"
        },
        "cosa": {
          "caso": [
            [
              "Ricciolo",
              1
            ],
            [
              "Baffo dritto",
              1
            ],
            [
              null,
              1
            ]
          ]
        }
      },
      {
        "nome": "ricciolo-2",
        "dove": {
          "parte": "ricciolo",
          "etichetta": "fine"
        },
        "cosa": "Ricciolo",
        "volte": 2,
        "come": {
          "continuita": "spigolo",
          "stacco": false,
          "angolo": 140
        }
      }
    ]
  }
};

export const FIORE_A: Libreria = {
  "Stelo A": {
    "tipo": "linea",
    "nome": "Stelo A",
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
          "gradi": -25
        }
      }
    ]
  },
  "Occhio A": {
    "tipo": "linea",
    "nome": "Occhio A",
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
        },
        "grafici": {
          "lungo": [
            {
              "u": 0,
              "v": 1,
              "continuity": "C1"
            },
            {
              "u": 0.245,
              "v": 1.86,
              "continuity": "C1"
            },
            {
              "u": 0.754,
              "v": 0.19,
              "continuity": "C1"
            },
            {
              "u": 1,
              "v": 1,
              "continuity": "C1"
            }
          ]
        }
      }
    ]
  },
  "Giro A": {
    "tipo": "linea",
    "nome": "Giro A",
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
        },
        "grafici": {
          "lungo": [
            {
              "u": 0,
              "v": 1,
              "continuity": "C1"
            },
            {
              "u": 0.245,
              "v": 1.86,
              "continuity": "C1"
            },
            {
              "u": 0.754,
              "v": 0.19,
              "continuity": "C1"
            },
            {
              "u": 1,
              "v": 1,
              "continuity": "C1"
            }
          ]
        }
      }
    ]
  },
  "Fiore A": {
    "tipo": "oggetto",
    "nome": "Fiore A",
    "parti": [
      {
        "id": "stelo-a",
        "oggetto": "Stelo A"
      }
    ],
    "regole": [
      {
        "nome": "occhio-a",
        "dove": {
          "parte": "stelo-a",
          "etichetta": "fine"
        },
        "cosa": "Occhio A"
      },
      {
        "nome": "giro-a",
        "dove": {
          "parte": "occhio-a",
          "etichetta": "fine"
        },
        "cosa": "Giro A",
        "come": {
          "continuita": "spigolo",
          "stacco": false,
          "angolo": -145
        }
      }
    ]
  }
};

export const DISEGNI_INVENTATI: Array<{ id: string; nome: string; radice: string; libreria: Libreria }> = [
  { id: 'albero-girandola', nome: 'Girandola (inventato con Albero)', radice: 'Girandola', libreria: GIRANDOLA },
  { id: 'albero-fiore-a', nome: 'Fiore A (regola A di Gio, rifatto con Albero)', radice: 'Fiore A', libreria: FIORE_A },
];
