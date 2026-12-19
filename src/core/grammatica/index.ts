/**
 * The one grammar of the sign editor: five things (Linea, Gruppo di aperture,
 * Giunto, Regola, Oggetto), one Valore, one address per variable, one
 * precedence. See `tipi.ts`.
 */
export * from './tipi';
export { caso01, fasce, grafico, leggiGrafico, pesiInPercento, scegli, tDi, val, type Contesto } from './valore';
export {
  elencoPassaggi,
  passaggio,
  registraPassaggio,
  togliPassaggio,
  PASSAGGI_DI_OGNI_LINEA,
  type AiutiPassaggio,
  type DefPassaggio,
  type PosaDelGiunto,
  type RicercaOggetto,
  type SchemaValore,
  type ValoriPassaggio,
} from './passaggi';
export { lunghezza, scartoDallaSpina, spinaDa, type PuntoLinea } from './forma';
export { COLORE_DI_PARTENZA, GIUNTO_DI_PARTENZA, PENNA_DI_PARTENZA, valuta, type Opzioni } from './valuta';
export { CHI_LA_PARTENZA, VARIABILI, chiInParole, variabile, type Chi, type CosaDellaMappa, type Variabile } from './variabili';
