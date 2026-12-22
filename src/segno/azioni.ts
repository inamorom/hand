/** Che cosa succede quando si decide qualcosa: ogni bottone (`data-fa`) e ogni numero (`data-in`) finisce qui. */

import type { Grafico, Oggetto, Quali } from '../core/grammatica';
import type { KnotContinuity, SpanInterpMode } from '../core/envelopes';
import type { PaperKind, PaperSheetTone, PenParams, PenStrategyId } from '../core/types';
import { buildScenePngFile, buildSceneSvgFile, rasterPxPerMmForDpi, workFileStem } from '../pen/exportScene';
import { inkModeAfterToneChange } from '../pen/inkRules';
import { TASTI } from './cose';
import { ESEMPI } from './esempi';
import { richiesta, scarica, svgLinee } from './esporta';
import { POSATE } from './foglio';
import { inchiostra, larghezzaPenna } from './inchiostro';
import {
  SCHIACCIATO, type ComeVaria,
  aggiungi, casoDeiRami, casoVero, conAttacco, conComeVaria, conCaso, conCasoDeiRami, conFerma, conForma, conGrafico, conGrandezza, conPassaggio, conRami, conScelte, conValore, conValoreAlGiunto, conVolte, daElenco, dividi,
  graficoDi, leggiValore, mosse, numero, riunisci, separa, specchiata, togli, type Corsia, type Modo, type Mossa, type MossaNuova, type Passaggio4, type Pesata, type Rami,
} from './modello';
import { avviso, chiedi, lasciaVista, palco, chiaveVista, q, riprendi, riquadroFoglio, riquadroTela, seguiNumeri, viste, vivo } from './pagina';
import { VALORI_PENNA } from './pannelli';
import { nodiDi } from './partitura';
import { LIBRERIA } from './pezzi';
import { FOGLI, accogli, eVuoto, foglioNuovo, lavoroNuovo, nomeLibero, quantoVaria, rinomina, scrivi, usatoDa, type Lavoro } from './stato';
import { F, S, doc, eLinea, lib, memoria, mossa, segno, storia, ui, type Ambito, type Fase, type Scheda } from './ui';
import { riquadro, type Riquadro } from './vista';

// --- Cambiare il lavoro ---------------------------------------------------------------

export const mettiSegno = (d: Lavoro, s: Oggetto | null | undefined): Lavoro => (s && s !== d.oggetti[d.aperto] ? { ...d, oggetti: { ...d.oggetti, [d.aperto]: s } } : d);
export const cambiaSegno = (fn: (s: Oggetto) => Oggetto | null | undefined): void => storia.cambia((d) => mettiSegno(d, fn(d.oggetti[d.aperto])));
const cambiaFoglio = (fn: (f: Lavoro['foglio']) => Lavoro['foglio']): void => storia.cambia((d) => ({ ...d, foglio: fn(d.foglio) }));
const cambiaInchiostro = (fn: (i: Lavoro['inchiostro']) => Lavoro['inchiostro']): void => storia.cambia((d) => ({ ...d, inchiostro: fn(d.inchiostro) }));
/** Una modifica alla mossa toccata. */
const suMossa = (fn: (s: Oggetto, m: Mossa) => Oggetto | null | undefined): void => {
  const m = mossa();
  if (m) cambiaSegno((s) => fn(s, m));
};

/** Quali copie cambiano quando ne tocchi una, e quanto. */
export function chiCambia(k: number, n: number, ambito: Ambito = ui.ambito): Map<number, number> {
  const m = new Map<number, number>();
  if (k >= POSATE) return m.set(k, 1);
  for (let i = 0; i < n; i++) {
    const w = ambito === 'tutti' ? 1 : ambito === 'alterni' ? (Math.abs(i - k) % 2 === 0 ? 1 : 0) : ambito === 'solo' ? (i === k ? 1 : 0) : Math.max(0, 1 - Math.abs(i - k) / 2.5);
    if (w > 0) m.set(i, w);
  }
  return m;
}

export function scegli(id: string | null, scheda: Scheda = 'forma'): void {
  if (id !== ui.mossa) ui.nodo = null;
  ui.mossa = id;
  ui.ramo = null;
  ui.punta = false;
  // Chi sta guardando un valore della penna continua a guardarlo passando da una linea all'altra.
  if (!(ui.scheda === 'grafico' && scheda === 'forma' && id && eLinea(mossa(id)))) {
    ui.scheda = scheda;
    if (scheda !== 'grafico') ui.corsia = null;
  }
}

function apriOggetto(nome: string, da?: string): void {
  if (!(nome in doc().oggetti)) return;
  if (da) ui.strada.push(da);
  scegli(null);
  if (nome !== doc().aperto) storia.cambia((d) => ({ ...d, aperto: nome, foglio: d.foglio.insieme.length ? d.foglio : { ...d.foglio, insieme: eVuoto(d.oggetti[d.aperto]) ? [] : [d.aperto] } }));
}

const vaiA = (f: Fase): void => {
  ui.messaggio = '';
  ui.fase = f;
  ui.cassetto = null;
  ui.copia = null;
  ui.posa = null;
  ui.grande = false;
  // Un petalo tirato si porta dietro gli altri; un fiore spostato sulla tela si sposta da solo.
  ui.ambito = f === 'tela' ? 'solo' : 'tutti';
};

const conPeso = (s: Pesata[], nome: string | null): Pesata[] => s.map(([k, w]): Pesata => [k, k === nome ? (w % 3) + 1 : w]);
const conTolta = (s: Pesata[], nome: string | null): Pesata[] => (s.some(([k]) => k === nome) ? s.filter(([k]) => k !== nome) : [...s, [nome, 1]]);
/** Uno solo, li' dove il dito ha toccato la linea. */
const ramiNuovi = (nome: string | null): Rami => {
  const u = Math.round(ui.u * 100);
  return { quante: 1, scelte: [[nome, 1]], quali: 'tutte', angolo: 55, alterni: true, da: u, a: u, grandezza: 1, modo: 'caso', distanza: 0, casoA: null, casoK: null };
};

const nomeDelPezzo = (): string => nomeLibero('Pezzo 1', doc().oggetti);
const oggettoVuoto = (nome: string): Oggetto => ({ ...Object.values(lavoroNuovo().oggetti)[0], nome });
/** Un pezzo nuovo: nasce vuoto, gia' attaccato al suo posto, e si apre per disegnarlo. */
function pezzoNuovo(attacca: (s: Oggetto, nome: string) => Oggetto): void {
  const nome = nomeDelPezzo();
  const da = doc().aperto;
  storia.cambia((d) => {
    const c = mettiSegno({ ...d, oggetti: { ...d.oggetti, [nome]: oggettoVuoto(nome) } }, attacca(d.oggetti[d.aperto], nome));
    return { ...c, foglio: c.foglio.insieme.length ? c.foglio : { ...c.foglio, insieme: [da] }, aperto: nome };
  });
  ui.strada.push(da);
  scegli(null);
  avviso(`Disegna «${nome}»: è già attaccato a «${da}».`);
}

/** Tornando indietro da un pezzo rimasto vuoto, il suo attacco si toglie: non resta un buco che non si vede. */
function senzaVuoti(d: Lavoro, vuoto: string, dove: string): Lavoro {
  let s = d.oggetti[dove];
  if (!s) return d;
  for (const m of mosse(LIBRERIA, s)) {
    const [mie, rami] = [m.scelte.filter(([k]) => k !== vuoto), m.rami?.scelte.filter(([k]) => k !== vuoto)];
    if (m.rami && rami && rami.length < m.rami.scelte.length) s = conRami(s, m, rami.length ? { ...m.rami, scelte: rami } : null);
    if (mie.length < m.scelte.length) s = mie.length ? conScelte(s, m, mie) : togli(s, m);
  }
  const oggetti = { ...d.oggetti, [dove]: s };
  delete oggetti[vuoto];
  return { ...d, oggetti, aperto: d.aperto === vuoto ? dove : d.aperto };
}

/** Un pezzo pronto diventa mio: una copia col suo nome, al posto di quello. */
function faiMio(nome: string): string {
  const def = LIBRERIA[nome];
  const o = def?.tipo === 'oggetto' ? structuredClone(def) : daElenco([{ cosa: nome }]);
  let mio = nome;
  storia.cambia((d) => {
    const r = accogli(d, { [nome]: o });
    mio = r.nomi[nome];
    // Il nome dentro la copia e' quello del pezzo pronto: li' resta com'era.
    r.d.oggetti[mio] = { ...o, nome: mio };
    const m = mossa();
    if (!m || ui.fase !== 'oggetto') return r.d;
    const cambia = (l: Pesata[]): Pesata[] => l.map(([k, w]) => [k === nome ? mio : k, w]);
    const s = r.d.oggetti[d.aperto];
    return mettiSegno(r.d, ui.scheda === 'cosa' || !m.rami ? conScelte(s, m, cambia(m.scelte)) : conRami(s, m, { ...m.rami, scelte: cambia(m.rami.scelte) }));
  });
  return mio;
}

export const AZIONI: Record<string, (a: string) => void> = {
  annulla: () => storia.annulla(),
  ripeti: () => storia.ripeti(),
  fase: (a) => vaiA(a as Fase),
  inquadra: () => lasciaVista(),
  cassetto: (a) => {
    ui.cassetto = (a || null) as typeof ui.cassetto;
  },
  provenienza: () => {
    ui.provenienza = !ui.provenienza;
  },
  vera: () => {
    ui.vera = !ui.vera;
  },
  // L'oggetto che varia
  ferma: () => {
    ui.ferma = !ui.ferma;
  },
  'altro-modo': () => {
    ui.ferma = true;
    vivo.avanti();
  },
  grande: () => {
    ui.grande = !ui.grande;
  },
  // Oggetto
  esempio: (a) => {
    const e = ESEMPI.find((x) => x.nome === a);
    if (!e) return;
    const vuoto = eVuoto(segno()) && usatoDa(doc(), doc().aperto).length === 0 ? doc().aperto : null;
    storia.cambia((d) => {
      const { d: n, nomi } = accogli(d, e.oggetti());
      const oggetti = { ...n.oggetti };
      if (vuoto) delete oggetti[vuoto];
      return { ...n, oggetti, aperto: nomi[a] };
    });
    ui.strada = [];
    vaiA('oggetto');
    scegli(null);
    lasciaVista();
  },
  scheda: (a) => {
    ui.scheda = a as Scheda;
    ui.corsia = null;
    ui.nodo = ui.ramo = null;
  },
  corsia: (a) => {
    ui.scheda = 'grafico';
    ui.corsia = a as Corsia;
    ui.nodo = ui.ramo = null;
  },
  punta: () => {
    const su = !ui.punta;
    scegli(null);
    ui.punta = su;
  },
  mossa: (a) => {
    const t = TASTI.find((x) => x.id === a);
    if (!t) return;
    const elenco = S().mosse;
    const vuoto = elenco.length === 0;
    const r = aggiungi(segno(), null, t.regola(elenco[elenco.length - 1]?.g ?? 0));
    cambiaSegno(() => r.segno);
    // Niente resta scelto: si continua a comporre dalla punta, e per cambiare un pezzo lo si tocca.
    scegli(null);
    if (vuoto) viste.set(chiaveVista(), { k: 4, ox: palco.clientWidth / 2, oy: palco.clientHeight * 0.74 });
    else riprendi();
  },
  togli: () => {
    suMossa((s, m) => togli(s, m));
    scegli(null);
  },
  specchia: () => suMossa((s, m) => specchiata(lib(), s, m)),
  volte: (a) => suMossa((s, m) => conVolte(s, m, m.volte + Number(a))),
  fermo: () => suMossa((s, m) => conFerma(s, m, !m.bloccata)),
  'caso-via': () => suMossa((s, m) => conCaso(lib(), s, m, { l: null, g: null, k: null, a: null, p: null })),
  'come-varia': (a) => suMossa((s, m) => conComeVaria(lib(), s, m, a as ComeVaria, quantoVaria(doc(), doc().aperto))),
  'caso-zero': () => suMossa((s, m) => conCaso(lib(), s, m, eLinea(m) ? { l: 0, g: 0 } : { k: 0 })),
  dividi: () => {
    const m = mossa();
    const r = m && dividi(lib(), segno(), m, Math.max(0.1, Math.min(0.9, ui.u)));
    if (!r) return avviso('Questa curva ha un suo grafico: non si divide senza cambiare forma.');
    cambiaSegno(() => r.segno);
    scegli(r.id);
  },
  valori: () => {
    ui.cassetto = 'valori';
  },
  'valore-via': (a) => suMossa((s, m) => conValore(s, m, a, undefined)),
  passaggio: (a) => suMossa((s, m) => conPassaggio(s, m, a as Passaggio4)),
  'valore-giunto': (a) => {
    const c = ui.corsia;
    if (c && c !== 'piega') suMossa((s, m) => conValoreAlGiunto(s, m, c, a as 'libero'));
  },
  piatto: () => {
    const c = ui.corsia;
    if (c) suMossa((s, m) => conGrafico(s, m, c, undefined));
    ui.nodo = null;
  },
  nodo: (a) => cambiaNodo((n) => ({ ...n, continuity: a as KnotContinuity, ...(a === 'C2' || a === 'step' ? { handleMode: 'auto' as const, slope: undefined, outSlope: undefined } : a === 'C1' ? { outSlope: undefined } : {}) })),
  tratto: (a) => cambiaNodo((n) => ({ ...n, spanMode: a as SpanInterpMode })),
  'nodo-togli': () => {
    const m = mossa();
    const c = ui.corsia;
    const g = m && c && graficoDi(lib(), segno(), m, c);
    const i = ui.nodo;
    if (!m || !c || !g || i === null || i === 0 || i === g.length - 1) return;
    cambiaSegno((s) => conGrafico(s, m, c, g.filter((_, j) => j !== i)));
    ui.nodo = null;
  },
  // Cosa si attacca
  'in-punta': (a) => {
    const nuova: MossaNuova = { cosa: a, come: { continuita: 'liscio' } };
    const r = aggiungi(segno(), null, nuova);
    cambiaSegno(() => r.segno);
    scegli(r.id, 'cosa');
  },
  'in-punta-nuovo': () => pezzoNuovo((s, nome) => aggiungi(s, null, { cosa: nome, come: { continuita: 'liscio' } }).segno),
  cosa: (a) =>
    suMossa((s, m) => {
      const nuove = conTolta(m.scelte, a || null);
      return nuove.some(([k]) => k !== null) ? conScelte(s, m, nuove) : null;
    }),
  'cosa-peso': (a) => suMossa((s, m) => conScelte(s, m, conPeso(m.scelte, a || null))),
  'cosa-nuovo': () => {
    const m = mossa();
    if (m) pezzoNuovo((s, nome) => conScelte(s, m, [...m.scelte, [nome, 1]]));
  },
  modo: (a) => suMossa((s, m) => conScelte(s, m, m.scelte, a as Modo)),
  rami: (a) =>
    suMossa((s, m) => {
      if (!m.rami) return conRami(s, m, ramiNuovi(a || null));
      const nuove = conTolta(m.rami.scelte, a || null);
      return conRami(s, m, nuove.some(([k]) => k !== null) ? { ...m.rami, scelte: nuove } : null);
    }),
  'rami-nuovo': () => {
    const m = mossa();
    if (m) pezzoNuovo((s, nome) => conRami(s, m, m.rami ? { ...m.rami, scelte: [...m.rami.scelte, [nome, 1]] } : ramiNuovi(nome)));
  },
  'rami-peso': (a) => rami((r) => ({ ...r, scelte: conPeso(r.scelte, a || null) })),
  'rami-modo': (a) => rami((r) => ({ ...r, modo: a as Modo })),
  // Da uno a tanti: si spargono lungo la linea, non uno sull'altro.
  'rami-quante': (a) => rami((r) => ({ ...r, quante: Math.max(1, r.quante + Number(a)), ...(r.da === r.a && Number(a) > 0 ? { da: 15, a: 90 } : {}) })),
  'rami-quali': (a) => rami((r) => ({ ...r, quali: a === '3' ? { ogni: 3, da: 1 } : (a as Quali) })),
  'rami-alterni': () => rami((r) => ({ ...r, alterni: !r.alterni })),
  'togli-rami': () => {
    const corona = mossa()?.tipo === 'corona';
    suMossa((s, m) => (corona ? togli(s, m) : conRami(s, m, null)));
    if (corona) scegli(null);
    ui.ramo = null;
  },
  // Togliere un ramo solo (o i suoi vicini) lascia i numeri degli altri come sono.
  'ramo-via': () => {
    const m = mossa();
    const k = ui.ramo;
    if (!m?.rami || k === null) return;
    if (ui.ambito === 'tutti') return AZIONI['togli-rami']('');
    const via = chiCambia(k - 1, m.rami.quante);
    const restano = puntiPresi(m.rami).filter((n) => (via.get(n - 1) ?? 0) < 0.5);
    rami((r) => ({ ...r, quali: restano }));
    ui.ramo = null;
  },
  ramo: () => {
    ui.ramo = null;
  },
  ambito: (a) => {
    ui.ambito = a as Ambito;
  },
  separa: () => {
    const m = mossa();
    if (!m) return;
    const nome = nomeDelPezzo();
    const r = separa(segno(), m, nome);
    if (!r) return;
    storia.cambia((d) => ({ ...d, varia: { ...d.varia, [nome]: quantoVaria(d, d.aperto) }, oggetti: { ...d.oggetti, [d.aperto]: r.resto, [nome]: r.pezzo } }));
    avviso(`«${nome}» adesso è un pezzo tuo: lo trovi anche altrove.`);
  },
  riunisci: () => {
    const m = mossa();
    const s = m && riunisci(segno(), m, doc().oggetti[m.cosa]);
    if (!s) return avviso('Questo pezzo non si può sciogliere in mosse.');
    cambiaSegno(() => s);
    scegli(null);
  },
  // Passare da un oggetto all'altro
  apri: (a) => {
    ui.strada = [];
    vaiA('oggetto');
    apriOggetto(a);
  },
  entra: (a) => {
    const da = ui.fase === 'tela' ? '§tela' : doc().aperto;
    const nome = a in doc().oggetti ? a : faiMio(a);
    if (ui.fase !== 'oggetto') vaiA('oggetto');
    apriOggetto(nome, da);
  },
  esci: () => {
    const a = ui.strada.pop();
    const da = doc().aperto;
    if (a === '§tela') return vaiA('tela');
    if (!a) return;
    if (eVuoto(segno())) {
      storia.cambia((d) => senzaVuoti(d, da, a));
      return scegli(null);
    }
    apriOggetto(a);
    const m = S().mosse.find((x) => x.scelte.some(([k]) => k === da) || x.rami?.scelte.some(([k]) => k === da));
    if (m) scegli(m.id, m.rami?.scelte.some(([k]) => k === da) ? 'cresce' : 'cosa');
  },
  nuovo: () => {
    storia.cambia((d) => {
      const nome = nomeLibero('Segno', d.oggetti);
      return { ...d, aperto: nome, oggetti: { ...d.oggetti, [nome]: oggettoVuoto(nome) }, foglio: { ...d.foglio, insieme: d.foglio.insieme.length || eVuoto(d.oggetti[d.aperto]) ? d.foglio.insieme : [d.aperto] } };
    });
    ui.strada = [];
    vaiA('oggetto');
    scegli(null);
  },
  duplica: () => {
    storia.cambia((d) => {
      const nome = nomeLibero(d.aperto, d.oggetti);
      return { ...d, aperto: nome, varia: { ...d.varia, [nome]: quantoVaria(d, d.aperto) }, oggetti: { ...d.oggetti, [nome]: { ...structuredClone(d.oggetti[d.aperto]), nome } } };
    });
    avviso('Fatto: questo è uno nuovo, quello di prima non cambia.');
  },
  elimina: () => {
    const d = doc();
    const usi = usatoDa(d, d.aperto);
    if (usi.length) return avviso(`È usato in ${usi.join(', ')}: prima toglilo da lì.`);
    memoria.dimentica(d.aperto);
    storia.cambia((e) => {
      const { [e.aperto]: _via, ...resto } = e.oggetti;
      const nomi = Object.keys(resto);
      const foglio = { ...e.foglio, insieme: e.foglio.insieme.filter((n) => n !== e.aperto), copie: Object.fromEntries(Object.entries(e.foglio.copie).filter(([, c]) => c.posata?.oggetto !== e.aperto)) };
      const nuovo = lavoroNuovo();
      return { ...e, foglio, ...(nomi.length ? { oggetti: resto, aperto: nomi[nomi.length - 1] } : { oggetti: nuovo.oggetti, aperto: nuovo.aperto }) };
    });
    ui.strada = [];
    scegli(null);
  },
  // Tela
  posa: (a) => {
    ui.posa = ui.posa === a ? null : a;
    ui.copia = null;
  },
  quante: (a) => cambiaFoglio((f) => ({ ...f, quante: Math.max(0, Math.min(200, f.quante + Number(a))) })),
  dado: () => cambiaFoglio((f) => ({ ...f, seme: f.seme + 1 })),
  insieme: (a) =>
    cambiaFoglio((f) => {
      const ora = f.insieme.length ? f.insieme : [doc().aperto];
      const nuovo = ora.includes(a) ? ora.filter((n) => n !== a) : [...ora, a];
      return nuovo.length ? { ...f, insieme: nuovo } : f;
    }),
  scansa: () => cambiaFoglio((f) => ({ ...f, siScansano: !f.siScansano })),
  specchi: () => cambiaFoglio((f) => ({ ...f, specchi: !(f.specchi ?? true) })),
  dentro: () => cambiaFoglio((f) => ({ ...f, dentro: !f.dentro })),
  fascia: () => cambiaFoglio((f) => ({ ...f, terra: { ...f.terra, alto: f.terra.alto > 0 ? 0 : 35 } })),
  rimetti: () => cambiaFoglio((f) => ({ ...f, copie: Object.fromEntries(Object.entries(f.copie).filter(([k]) => Number(k) >= POSATE)) })),
  copia: () => {
    ui.copia = null;
  },
  'copia-via': () => {
    const k = ui.copia;
    if (k !== null)
      cambiaFoglio((f) => {
        const { [k]: questa, ...altre } = f.copie;
        return { ...f, copie: k >= POSATE ? altre : { ...altre, [k]: { ...questa, via: true } } };
      });
    ui.copia = null;
  },
  'copia-dado': () => copie((c) => ({ ...c, seme: (c.seme ?? 0) + 1 })),
  'copia-regola': () => {
    const k = ui.copia;
    if (k === null) return;
    const chi = chiCambia(k, doc().foglio.quante);
    cambiaFoglio((f) => ({ ...f, copie: Object.fromEntries(Object.entries(f.copie).filter(([i]) => !chi.has(Number(i)))) }));
  },
  senza: () => cambiaFoglio((f) => ({ ...f, senza: !f.senza })),
  centra: () => {
    F();
    const r = riquadroTela();
    if (r) cambiaFoglio((f) => ({ ...f, senza: false, x: (r.x0 + r.x1 - f.larghezza) / 2, y: (r.y0 + r.y1 - f.altezza) / 2 }));
  },
  formato: (a) => {
    const n = FOGLI.find((x) => x.nome === a);
    if (n) misuraFoglio(n.l, n.a);
  },
  'gira-foglio': () => misuraFoglio(doc().foglio.altezza, doc().foglio.larghezza),
  // Inchiostro
  gruppo: (a) => {
    ui.gruppoPenne = a;
  },
  penna: (a) => cambiaInchiostro((i) => ({ ...i, penna: a as PenStrategyId })),
  carta: (a) => cambiaInchiostro((i) => ({ ...i, carta: a as PaperKind })),
  // Sulla carta scura il nero non si vedrebbe: si passa al colore della penna (regola 2), e tornando alla carta chiara il nero torna.
  tono: (a) =>
    cambiaInchiostro((i) => {
      const m = inkModeAfterToneChange({ monochromeBlack: i.nero, suspendedByDarkPaper: i.neroSospeso ?? false }, a as PaperSheetTone);
      return { ...i, tono: a as PaperSheetTone, nero: m.monochromeBlack, neroSospeso: m.suspendedByDarkPaper };
    }),
  nero: () => cambiaInchiostro((i) => ({ ...i, nero: !i.nero, neroSospeso: false })),
  rompi: () => cambiaInchiostro((i) => ({ ...i, rotta: !i.rotta })),
  'penna-nuova': () => cambiaInchiostro((i) => ({ ...i, ritocchi: { ...i.ritocchi, [i.penna]: undefined } })),
  mostra: (a) => {
    ui.mostra = (a || (ui.mostra === 'foglio' ? 'segno' : 'foglio')) as typeof ui.mostra;
  },
  // Esporta
  uscita: (a) => {
    ui.uscita.tipo = a as 'png';
  },
  dpi: (a) => {
    ui.uscita.dpi = Number(a);
  },
  'con-carta': () => {
    ui.uscita.carta = !ui.uscita.carta;
  },
  scarica: () => void esporta(),
  'salva-file': () => void scarica(`${workFileStem(doc().nome)}.hand.json`, scrivi(doc()), 'application/json'),
  'apri-file': () => q<HTMLInputElement>('input[type=file]').click(),
  'lavoro-nuovo': () => apriLavoro({ ...lavoroNuovo({ ...memoria.miei(), ...Object.fromEntries(Object.entries(doc().oggetti).filter(([, o]) => !eVuoto(o))) }), foglio: foglioNuovo(), nome: nomeLavoroLibero() }),
  lavoro: (a) => {
    const l = memoria.apri(a);
    if (l) apriLavoro(l);
    else avviso('Questo lavoro non si apre più.');
  },
  'lavoro-butta': (a) => memoria.butta(a),
};

/** Due lavori con lo stesso nome non si distinguono nell'elenco. */
function nomeLavoroLibero(): string {
  const presi = new Set([doc().nome, ...memoria.elenco().map((v) => v.nome)]);
  let i = 1;
  while (presi.has(`Foglio ${i}`)) i++;
  return `Foglio ${i}`;
}

export function apriLavoro(l: Lavoro): void {
  memoria.salva(doc());
  storia.apri(l);
  viste.clear();
  vaiA('oggetto');
  ui.strada = [];
  scegli(null);
}

/** I numeri dei punti su cui cresce qualcosa, da 1. */
export function puntiPresi(r: Rami): number[] {
  const tutti = Array.from({ length: r.quante }, (_, i) => i + 1);
  const chi = r.quali;
  if (Array.isArray(chi)) return chi;
  if (typeof chi === 'object') {
    const da = Math.round(numero(chi.da, 1));
    const ogni = Math.max(1, Math.round(numero(chi.ogni, 1)));
    return tutti.filter((n) => n >= da && (n - da) % ogni === 0);
  }
  return tutti.filter((n) => (chi === 'pari' ? n % 2 === 0 : chi === 'dispari' ? n % 2 === 1 : chi === 'prima' ? n === 1 : chi === 'ultima' ? n === r.quante : chi === 'interne' ? n > 1 && n < r.quante : true));
}

function rami(fn: (r: Rami) => Rami): void {
  suMossa((s, m) => (m.rami ? conRami(s, m, fn(m.rami)) : null));
}

function copie(fn: (c: Lavoro['foglio']['copie'][number], peso: number) => Lavoro['foglio']['copie'][number]): void {
  const k = ui.copia;
  if (k === null) return;
  const chi = chiCambia(k, doc().foglio.quante);
  cambiaFoglio((f) => ({ ...f, copie: { ...f.copie, ...Object.fromEntries([...chi].map(([i, w]) => [i, fn(f.copie[i] ?? {}, w)])) } }));
}

/** Il foglio inquadra e basta: cambiando misura resta centrato dov'era e sulla tela non si muove niente. */
function conMisura(d: Lavoro, l: number, a: number): Lavoro {
  const [L, A] = [Math.max(20, Math.min(3000, l)), Math.max(20, Math.min(3000, a))];
  const f = d.foglio;
  return { ...d, foglio: { ...f, senza: false, larghezza: L, altezza: A, x: (f.x ?? 0) + (f.larghezza - L) / 2, y: f.y ?? 0 } };
}
const misuraFoglio = (l: number, a: number): void => {
  storia.cambia((d) => conMisura(d, l, a));
  viste.delete('tela');
};

function cambiaNodo(fn: (n: Grafico[number]) => Grafico[number]): void {
  const [c, i] = [ui.corsia, ui.nodo];
  if (c && i !== null) suMossa((s, m) => conGrafico(s, m, c, nodiDi(c, graficoDi(lib(), s, m, c)).map((n, j) => (j === i ? fn(n) : n))));
}

// --- Esportare ---------------------------------------------------------------------------

async function esporta(): Promise<void> {
  const d = doc();
  const u = ui.uscita;
  const solo = ui.mostra === 'segno';
  // Qui servono i tratti veri di tutti, non le linee veloci.
  const lista = solo ? S().strokes : F().copie.flatMap((c) => c.strokes);
  if (lista.length === 0) return avviso('Non c\'è ancora niente da far uscire.');
  avviso('Preparo il file…');
  await new Promise((r) => setTimeout(r, 40));
  const nome = `${d.nome}${solo ? ` ${d.aperto}` : ''}`;
  const intero = !solo && !d.foglio.senza;
  let r: Riquadro = (solo ? riquadro(S().tratti.map((t) => t.punti)) : riquadroFoglio()) ?? { x0: 0, y0: 0, x1: 100, y1: 100 };
  if (!intero && u.tipo === 'linee') r = { x0: r.x0 - 8, y0: r.y0 - 8, x1: r.x1 + 8, y1: r.y1 + 8 };
  const no = 'Il file non è stato salvato.';
  if (u.tipo === 'linee') {
    const si = await scarica(`${workFileStem(nome)}-linee.svg`, svgLinee(lista, r, nome, (s) => larghezzaPenna(d.inchiostro, s.penId)), 'image/svg+xml');
    return avviso(si ? 'Fatto: linee pulite, in millimetri veri.' : no);
  }
  // La penna passa un tratto alla volta, cosi' la pagina resta viva; poi il file li trova gia' pronti.
  const finezza = rasterPxPerMmForDpi(u.dpi);
  let ultimo = performance.now();
  for (const s of lista) {
    try {
      inchiostra(s, d.inchiostro, finezza);
    } catch {
      // Lo conta `saltati`, quando si scrive il file.
    }
    if (performance.now() - ultimo > 40) {
      await new Promise((x) => setTimeout(x, 0));
      ultimo = performance.now();
    }
  }
  const saltati = new Set<string>();
  const cosa = richiesta({ nome, tratti: lista, riquadro: r, intero, inchiostro: d.inchiostro, carta: u.carta, dpi: u.dpi, saltati });
  let si: boolean;
  let nota = '';
  try {
    if (u.tipo === 'svg') {
      const f = await buildSceneSvgFile(cosa);
      si = await scarica(f.filename, f.text, 'image/svg+xml');
    } else {
      const f = await buildScenePngFile(cosa);
      if (f.plan.reducedFromDpi) nota = ` Il foglio è grande: ${Math.round(f.plan.dpi)} dpi invece di ${u.dpi}.`;
      si = await scarica(f.filename, new Blob([f.bytes as BlobPart], { type: 'image/png' }));
    }
  } catch (e) {
    console.warn('file non scritto', e);
    return avviso('Il browser non regge un\'immagine così grande: prova con meno dpi.');
  }
  if (saltati.size) nota += ` ${saltati.size} tratti non sono usciti con questa penna.`;
  avviso(si ? `Fatto.${nota}` : no);
}

// --- Numeri scritti -------------------------------------------------------------------------

const partenzaDi = (m: Mossa, dove: string): number => (dove === 'oggetto/grandezza' ? 1 : dove === 'passaggi/allunga/di' ? m.l / 10 : dove === 'passaggi/piega/gradi' ? m.g : dove === 'passaggi/di-lato/di' ? 1 : 0);

/** Che cosa cambia nel lavoro quando in un campo c'e' scritto `v`; `null` se non vuol dire niente. */
export function scritto(id: string, v: string): ((d: Lavoro) => Lavoro) | null {
  const n = Number(v.replace(',', '.'));
  const vuoto = v.trim() === '';
  const [capo, ...coda] = id.split(':');
  const dove = coda.join(':');
  const s = (fn: (o: Oggetto, m: Mossa) => Oggetto | null): ((d: Lavoro) => Lavoro) | null => {
    const m = mossa();
    return m ? (d) => mettiSegno(d, fn(d.oggetti[d.aperto], m)) : null;
  };
  if (id === 'nome-lavoro') return (d) => ({ ...d, nome: v.trim() || 'Senza nome' });
  if (id === 'nome-oggetto') return (d) => rinomina(d, d.aperto, v);
  if (id === 'penna-mossa') return s((o, m) => conValore(o, m, 'penna/penna', v || undefined));
  if (!Number.isFinite(n)) return null;
  // Un ± cancellato torna a decidersi da solo.
  const quanto = vuoto ? null : Math.abs(n);
  if (capo.startsWith('caso-')) return s((o, m) => conCaso(lib(), o, m, { [capo.slice(5)]: quanto }));
  if (capo.startsWith('rami-caso-')) return s((o, m) => conCasoDeiRami(o, m, { [capo.slice(10)]: quanto }));
  if (vuoto) return null;
  if (id === 'l') return s((o, m) => conForma(lib(), o, m, n, m.g));
  if (id === 'g') return s((o, m) => conForma(lib(), o, m, m.l, n));
  if (id === 'grandezza') return s((o, m) => conGrandezza(o, m, n));
  if (id === 'schiacciato') return s((o, m) => conValore(o, m, SCHIACCIATO, Math.abs(n) < 0.02 ? undefined : Math.max(-1, Math.min(1, n))));
  if (id === 'giunto-distanza') return s((o, m) => conAttacco(o, m, n, m.angolo));
  if (id === 'giunto-angolo') return s((o, m) => conAttacco(o, m, m.passaggio === 'stacco' ? m.distanza : 0, n));
  if (id === 'nodo-v') {
    const [c, i] = [ui.corsia, ui.nodo];
    return c && i !== null ? s((o, m) => conGrafico(o, m, c, nodiDi(c, graficoDi(lib(), o, m, c)).map((k, j) => (j === i ? { ...k, v: n } : k)))) : null;
  }
  if (capo === 'v' || capo === 'c')
    return s((o, m) => {
      const ora = leggiValore(o, m, dove);
      const fisso = capo === 'v' ? n : numero(ora, partenzaDi(m, dove));
      const caso = capo === 'c' ? n : ora && typeof ora === 'object' ? Number((ora as { caso?: number }).caso ?? 0) : 0;
      return conValore(o, m, dove, caso ? { fisso, caso } : fisso);
    });
  if (capo.startsWith('rami-')) return s((o, m) => (m.rami ? conRami(o, m, { ...m.rami, [capo.slice(5)]: n }) : null));
  if (id === 'varia') return (d) => ({ ...d, varia: { ...d.varia, [d.aperto]: Math.max(0, Math.min(1, n)) } });
  if (id === 'foglio-l') return (d) => conMisura(d, n, d.foglio.altezza);
  if (id === 'foglio-a') return (d) => conMisura(d, d.foglio.larghezza, n);
  if (id === 'diversi') return (d) => ({ ...d, foglio: { ...d.foglio, diversi: n } });
  if (id === 'copia-grandezza' || id === 'copia-gira') {
    const k = ui.copia;
    if (k === null) return null;
    const chi = chiCambia(k, doc().foglio.quante);
    return (d) => ({ ...d, foglio: { ...d.foglio, copie: { ...d.foglio.copie, ...Object.fromEntries([...chi].map(([i, w]) => [i, { ...d.foglio.copie[i], ...(id === 'copia-gira' ? { gira: n * w } : { grandezza: Math.max(0.1, 1 + (n - 1) * w) }) }])) } } });
  }
  if (capo === 'penna') return (d) => ({ ...d, inchiostro: { ...d.inchiostro, ritocchi: { ...d.inchiostro.ritocchi, [d.inchiostro.penna]: { ...d.inchiostro.ritocchi[d.inchiostro.penna], [dove]: VALORI_PENNA.find((x) => x.key === dove)?.integer ? Math.round(n) : n } as Partial<PenParams> } } });
  return null;
}

seguiNumeri((m) => {
  const quanto = quantoVaria(doc(), doc().aperto);
  const c = casoVero(m, quanto);
  const r = m.rami && casoDeiRami(m.rami, quanto);
  return [['l', m.l], ['g', m.g], ['grandezza', m.grandezza], ['giunto-distanza', m.distanza], ['giunto-angolo', m.angolo], ['caso-l', c.l], ['caso-g', c.g], ['caso-k', c.k], ['caso-a', c.a], ['caso-p', c.p], ...(r ? [['rami-caso-a', r.a], ['rami-caso-k', r.k]] as Array<[string, number]> : [])];
});

/** Un bottone toccato. */
export function fai(comando: string): void {
  const [capo, ...resto] = comando.split(':');
  AZIONI[capo]?.(resto.join(':'));
  chiedi('tutto');
}
