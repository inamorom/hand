/**
 * Impronte (fingerprint) per i test di non-regressione.
 *
 * Un'impronta è una stringa corta calcolata da un valore qualsiasi (una scena,
 * l'uscita di un motore di penna, un buffer raster). Se il valore cambia, cambia
 * l'impronta. Serve a dire "questo refactor non ha cambiato il disegno" senza
 * salvare immagini in git.
 *
 * Uso tipico in un test Vitest:
 *
 *   expect(fingerprint(scene.strokes)).toMatchSnapshot();
 *
 * Le impronte attese vivono nei file `tests/__snapshots__/*.snap` (testo).
 * Quando un cambiamento è voluto si rigenerano con `npm run test:update`
 * e si spiega il perché nella PR.
 */
import { createHash } from 'node:crypto';

export interface FingerprintOptions {
  /**
   * Cifre decimali a cui arrotondare i numeri non interi prima di calcolare
   * l'impronta. Assorbe le differenze di ultimo bit tra macchine diverse.
   * Default 6 (un milionesimo di mm sulle geometrie).
   */
  decimals?: number;
  /** Lunghezza dell'impronta in caratteri esadecimali. Default 16. */
  length?: number;
}

type TypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array;

function isTypedArray(value: unknown): value is TypedArray {
  return ArrayBuffer.isView(value) && !(value instanceof DataView);
}

function formatNumber(value: number, decimals: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
  if (Number.isInteger(value)) return String(value);
  const rounded = Number(value.toFixed(decimals));
  // Evita che "-0" e "0" diano impronte diverse.
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function feed(
  hash: ReturnType<typeof createHash>,
  value: unknown,
  decimals: number,
  seen: Set<object>,
): void {
  if (value === null) {
    hash.update('null;');
    return;
  }
  switch (typeof value) {
    case 'undefined':
      hash.update('undef;');
      return;
    case 'number':
      hash.update(`n:${formatNumber(value, decimals)};`);
      return;
    case 'string':
      hash.update(`s:${value.length}:${value};`);
      return;
    case 'boolean':
      hash.update(value ? 'b:1;' : 'b:0;');
      return;
    case 'bigint':
      hash.update(`i:${value.toString()};`);
      return;
    case 'function':
    case 'symbol':
      // Funzioni e simboli non fanno parte dei dati: si ignorano.
      hash.update('skip;');
      return;
    default:
      break;
  }

  const obj = value as object;

  if (isTypedArray(obj)) {
    const name = obj.constructor.name;
    hash.update(`t:${name}:${obj.length}:`);
    if (obj instanceof Float32Array || obj instanceof Float64Array) {
      // I buffer float si arrotondano come i numeri sciolti.
      const parts: string[] = new Array(obj.length);
      for (let i = 0; i < obj.length; i++) parts[i] = formatNumber(obj[i], decimals);
      hash.update(parts.join(','));
    } else {
      hash.update(new Uint8Array(obj.buffer, obj.byteOffset, obj.byteLength));
    }
    hash.update(';');
    return;
  }

  if (seen.has(obj)) {
    throw new Error('fingerprint: il valore contiene un riferimento circolare');
  }
  seen.add(obj);

  if (Array.isArray(obj)) {
    hash.update(`a:${obj.length}[`);
    for (const item of obj) feed(hash, item, decimals, seen);
    hash.update(']');
  } else if (obj instanceof Map) {
    const entries = [...obj.entries()].sort((a, b) =>
      String(a[0]) < String(b[0]) ? -1 : String(a[0]) > String(b[0]) ? 1 : 0,
    );
    hash.update(`m:${entries.length}{`);
    for (const [k, v] of entries) {
      hash.update(`k:${String(k)}=`);
      feed(hash, v, decimals, seen);
    }
    hash.update('}');
  } else if (obj instanceof Set) {
    const items = [...obj.values()].map((v) => fingerprint(v, { decimals }));
    items.sort();
    hash.update(`S:${items.length}{${items.join(',')}}`);
  } else {
    // Oggetto semplice: chiavi in ordine alfabetico, i campi `undefined`
    // contano come assenti (come in JSON).
    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    hash.update(`o:${keys.length}{`);
    for (const k of keys) {
      hash.update(`k:${k}=`);
      feed(hash, record[k], decimals, seen);
    }
    hash.update('}');
  }

  seen.delete(obj);
}

/**
 * Calcola l'impronta di un valore qualsiasi (oggetti, array, numeri, stringhe,
 * typed array). Non dipende dall'ordine delle chiavi degli oggetti.
 */
export function fingerprint(value: unknown, options: FingerprintOptions = {}): string {
  const decimals = options.decimals ?? 6;
  const length = options.length ?? 16;
  const hash = createHash('sha256');
  feed(hash, value, decimals, new Set());
  return hash.digest('hex').slice(0, length);
}
