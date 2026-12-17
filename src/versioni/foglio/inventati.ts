/**
 * I fiori fatti con la versione Foglio (17/12/2026), salvati come dati della
 * grammatica. Si aprono dal bottone "disegni" del Foglio, accanto a quelli di Gio.
 */
import type { Libreria } from '../../core/grammatica';

export interface Inventato {
  id: string;
  nome: string;
  radice: string;
  libreria: Libreria;
  /** Come è nato: rifatto da una regola di Gio, o inventato. */
  come: string;
}

// Salvati dal Foglio (__FOGLIO__.store.get()), tenendo solo le cose che il disegno usa.
export const INVENTATI: Inventato[] = [
  {
    "id": "fiore-rifatto",
    "nome": "Fiore rifatto (regola A)",
    "radice": "Disegno nuovo",
    "libreria": {
      "Occhiello": {
        "tipo": "linea",
        "nome": "Occhiello",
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
              "di": 6.6
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 467
            },
            "grafici": {
              "lungo": [
                {
                  "u": 0.03125,
                  "v": 0.21,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.09375,
                  "v": 0.55,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.15625,
                  "v": 2.47,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.21875,
                  "v": 1.69,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.28125,
                  "v": 1.54,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.34375,
                  "v": 1.16,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.40625,
                  "v": 0.68,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.46875,
                  "v": 0.59,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.53125,
                  "v": 0.71,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.59375,
                  "v": 0.74,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.65625,
                  "v": 0.77,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.71875,
                  "v": 0.8,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.78125,
                  "v": 1.04,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.84375,
                  "v": 1.59,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.90625,
                  "v": 1.14,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.96875,
                  "v": 0.21,
                  "continuity": "C0",
                  "spanMode": "linear"
                }
              ]
            }
          }
        ]
      },
      "Giro": {
        "tipo": "linea",
        "nome": "Giro",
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
              "di": 7.6
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 352
            },
            "grafici": {
              "lungo": [
                {
                  "u": 0.03125,
                  "v": 0.76,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.09375,
                  "v": 0.97,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.15625,
                  "v": 0.73,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.21875,
                  "v": 0.88,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.28125,
                  "v": 1.17,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.34375,
                  "v": 1.55,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.40625,
                  "v": 1.03,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.46875,
                  "v": 0.91,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.53125,
                  "v": 0.72,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.59375,
                  "v": 0.53,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.65625,
                  "v": 0.54,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.71875,
                  "v": 0.73,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.78125,
                  "v": 0.99,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.84375,
                  "v": 1.18,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.90625,
                  "v": 2,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.96875,
                  "v": 1.31,
                  "continuity": "C0",
                  "spanMode": "linear"
                }
              ]
            }
          }
        ]
      },
      "Linea": {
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
              "di": 3
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": -20
            }
          }
        ]
      },
      "Disegno nuovo": {
        "tipo": "oggetto",
        "nome": "Fiore rifatto",
        "parti": [
          {
            "id": "linea",
            "oggetto": "Linea",
            "angolo": 90
          }
        ],
        "regole": [
          {
            "nome": "occhiello",
            "dove": {
              "parte": "linea",
              "etichetta": "fine"
            },
            "cosa": "Occhiello",
            "come": {
              "continuita": "liscio"
            }
          },
          {
            "nome": "giro",
            "dove": {
              "parte": "occhiello",
              "etichetta": "fine"
            },
            "cosa": "Giro",
            "come": {
              "continuita": "spigolo",
              "angolo": {
                "fisso": -145,
                "caso": 50
              }
            }
          }
        ]
      }
    },
    "come": "Rifatto dalla regola A di Gio (#69): stelo → nodo liscio → Occhiello → nodo a spigolo (−145° ± 50°) → Giro. Fatto sul Foglio in 16 passi da un foglio nuovo."
  },
  {
    "id": "girandola",
    "nome": "Girandola (inventato)",
    "radice": "Disegno nuovo su Disegno nuovo",
    "libreria": {
      "Viticcio": {
        "tipo": "linea",
        "nome": "Viticcio",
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
              "di": 2.4
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 120
            },
            "grafici": {
              "lungo": [
                {
                  "u": 0.05,
                  "v": 0.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.15,
                  "v": 0.5,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.25,
                  "v": 1.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.35,
                  "v": 1.2,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.45,
                  "v": 0.7,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.55,
                  "v": -0.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.65,
                  "v": -0.8,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.75,
                  "v": -1.2,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.85,
                  "v": -1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.95,
                  "v": -0.5,
                  "continuity": "C0",
                  "spanMode": "linear"
                }
              ]
            }
          }
        ],
        "lungo": {
          "width": {
            "grafico": [
              {
                "u": 0,
                "v": 1.15,
                "continuity": "C0",
                "spanMode": "linear"
              },
              {
                "u": 0.25,
                "v": 1,
                "continuity": "C0",
                "spanMode": "linear"
              },
              {
                "u": 1,
                "v": 0.8,
                "continuity": "C0",
                "spanMode": "linear"
              }
            ]
          }
        }
      },
      "Ansa": {
        "tipo": "linea",
        "nome": "Ansa",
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
              "di": 5
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": 215
            },
            "grafici": {
              "lungo": [
                {
                  "u": 0.05,
                  "v": -0.3,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.15,
                  "v": 0.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.25,
                  "v": 0.5,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.35,
                  "v": 1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.45,
                  "v": 2.2,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.55,
                  "v": 2.4,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.65,
                  "v": 1.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.75,
                  "v": 0.5,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.85,
                  "v": 0.3,
                  "continuity": "C0",
                  "spanMode": "linear"
                },
                {
                  "u": 0.95,
                  "v": 0.1,
                  "continuity": "C0",
                  "spanMode": "linear"
                }
              ]
            }
          }
        ],
        "lungo": {
          "width": {
            "grafico": [
              {
                "u": 0,
                "v": 1.15,
                "continuity": "C0",
                "spanMode": "linear"
              },
              {
                "u": 0.25,
                "v": 1,
                "continuity": "C0",
                "spanMode": "linear"
              },
              {
                "u": 1,
                "v": 0.8,
                "continuity": "C0",
                "spanMode": "linear"
              }
            ]
          }
        }
      },
      "Linea": {
        "tipo": "linea",
        "nome": "Linea",
        "forma": {
          "famiglia": "cesaro-curvature",
          "parametri": {}
        },
        "passaggi": [
          {
            "tipo": "allunga",
            "valori": {
              "di": 3
            }
          },
          {
            "tipo": "piega",
            "valori": {
              "gradi": -20
            }
          }
        ],
        "aperture": [
          {
            "etichetta": "aperture",
            "quante": 6
          }
        ]
      },
      "Disegno nuovo": {
        "tipo": "oggetto",
        "nome": "Disegno nuovo",
        "parti": [
          {
            "id": "linea",
            "oggetto": "Linea",
            "angolo": 90
          }
        ],
        "regole": [
          {
            "nome": "ansa",
            "dove": {
              "parte": "linea",
              "etichetta": "aperture",
              "quali": "pari"
            },
            "cosa": {
              "caso": [
                [
                  "Ansa",
                  1
                ],
                [
                  "Viticcio",
                  1
                ]
              ]
            },
            "come": {
              "continuita": "spigolo",
              "angolo": 55
            }
          }
        ]
      },
      "Disegno nuovo su Disegno nuovo": {
        "tipo": "oggetto",
        "nome": "Girandola",
        "parti": [
          {
            "id": "base",
            "oggetto": "Disegno nuovo"
          }
        ],
        "regole": [
          {
            "nome": "su se stesso",
            "dove": {
              "parte": "base",
              "etichetta": "fine"
            },
            "cosa": "Disegno nuovo",
            "come": {
              "continuita": "liscio",
              "angolo": 120
            }
          }
        ]
      }
    },
    "come": "Inventato sul Foglio: una linea che nasce da una spirale di Cesàro, sei aperture lungo la linea, alle pari un'Ansa o un Viticcio a caso; poi l'oggetto attaccato a se stesso alle sue «fine» (B = A + A, 1:1). 20 passi."
  }
];
