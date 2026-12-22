/** I comandi di ogni fase, scritti come testo HTML. Ogni bottone dice che cosa fa con `data-fa`, ogni numero dove va con `data-in`. */

import { elencoPassaggi } from '../core/grammatica';
import { resolveKnotContinuity, resolveSpanMode } from '../core/envelopes';
import type { PenStrategyId } from '../core/types';
import { PAPER_SHEET_TONES } from '../pen/pigment';
import { PEN_PRESETS, PEN_STRATEGY_ORDER, getPenParams } from '../pen/presets';
import { provAttrs } from '../studio/provenance';
import { MATERIAL_SLIDERS, WIDTH_DYNAMICS_SLIDERS } from '../studio/views/trattoLab';
import type { FeatureProvenanceId } from '../core/types';
import { CORSIE, corsia } from './partitura';
import { TASTI, TUTTE_LE_COSE } from './cose';
import { ESEMPI } from './esempi';
import { POSATE } from './foglio';
import { casoDeiRami, casoVero, comeVaria, conIlCerchio, graficoDi, leggiValore, numero, valoreAlGiunto, type ComeVaria, type Modo, type Mossa, type Pesata } from './modello';
import { FOGLI, eVuoto, quantoVaria, usa, usatoDa } from './stato';
import { S, doc, eLinea, lib, memoria, miniatura, mossa, segno, tela, ui, type Ambito, type Scheda } from './ui';
import { IC, esc } from './vista';

const p = (id: FeatureProvenanceId, perche: string): string => provAttrs(id, perche);

export const tasto = (fa: string, nome: string, ic = '', cl = '', extra = ''): string =>
  `<button type="button" class="t ${cl}" data-fa="${esc(fa)}" title="${esc(nome)}" aria-label="${esc(nome)}" ${extra}>${ic}</button>`;
export const parola = (fa: string, nome: string, su = false, cl = ''): string =>
  `<button type="button" class="p ${su ? 'su' : ''} ${cl}" data-fa="${esc(fa)}" aria-pressed="${su}">${esc(nome)}</button>`;
const conNome = (fa: string, nome: string, ic: string, su = false): string =>
  `<button type="button" class="n ${su ? 'su' : ''}" data-fa="${esc(fa)}" aria-pressed="${su}">${ic}<span>${esc(nome)}</span></button>`;
export const numeroIn = (id: string, v: number, unita: string, nome: string, passo = 1): string =>
  `<label class="num" title="${esc(nome)}"><input type="number" inputmode="decimal" data-in="${esc(id)}" value="${passo < 1 ? Math.round(v * 100) / 100 : Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v)}" step="${passo}" aria-label="${esc(nome)}"><span>${unita}</span></label>`;
/** Il ± di un numero: sempre accanto al numero, sempre nel colore di quello che varia. */
const piuOMeno = (id: string, v: number, unita: string, nome: string, mio: boolean, passo = 1): string =>
  `<label class="num varia ${mio ? '' : 'auto'}" title="${esc(nome)}: quanto varia da una copia all'altra"><b>±</b><input type="number" inputmode="decimal" min="0" data-in="${esc(id)}" value="${passo < 1 ? Math.round(v * 100) / 100 : v < 10 ? Math.round(v * 10) / 10 : Math.round(v)}" step="${passo}" aria-label="${esc(nome)}: più o meno"><span>${unita}</span></label>`;
const cursore = (id: string, nome: string, v: number, min: number, max: number, passo: number, testo: string): string =>
  `<label class="cur"><span>${esc(nome)}</span><input type="range" data-in="${esc(id)}" min="${min}" max="${max}" step="${passo}" value="${v}" aria-label="${esc(nome)}"><output>${testo}</output></label>`;
const contatore = (fa: string, v: number, nome: string): string =>
  `<div class="conta" role="group" aria-label="${esc(nome)}">${tasto(`${fa}:-1`, `meno ${nome}`, '−')}<b>${v}</b>${tasto(`${fa}:1`, `più ${nome}`, '+')}</div>`;

export const nomeMossa = (m: Mossa): string =>
  m.tipo === 'curva' ? (Math.abs(m.g) < 3 ? 'dritto' : 'curva') : m.tipo === 'occhiello' ? (m.volte > 1 ? `${m.volte} occhielli` : 'occhiello') : m.tipo === 'salto' ? 'penna alzata' : m.tipo === 'corona' ? `${m.rami?.quante ?? 0} in giro` : m.tipo === 'oggetto' ? (m.scelte.length > 1 ? 'uno a caso' : m.cosa) : m.tipo;

export const misura = (m: Mossa): string => (m.tipo === 'curva' || m.tipo === 'occhiello' ? `${Math.round(m.l)} mm, ${Math.round(Math.abs(m.g))}°` : m.tipo === 'salto' ? `${Math.round(m.distanza)} mm` : m.grandezza !== 1 ? `×${m.grandezza.toFixed(2)}` : '');

const QUATTRO: Array<[string, string]> = [['stacco', 'penna alzata'], ['spigolo', 'spigolo'], ['liscio', 'liscio'], ['molto-liscio', 'molto liscio']];
const AMBITI: Array<[Ambito, string, number[]]> = [['solo', 'solo questo', [0]], ['vicini', 'i vicini', [0, 1, 7]], ['alterni', 'uno sì, uno no', [0, 2, 4, 6]], ['tutti', 'tutti', [0, 1, 2, 3, 4, 5, 6, 7]]];

const ambiti = (): string =>
  `<div class="riga ambiti" ${p('needs-your-decision', 'Ne tocchi uno: cambia chi? Le quattro scelte sono una proposta nata dal tuo "deve poter essere gestito".')}>${AMBITI.map(
    ([id, nome, su]) => conNome(`ambito:${id}`, nome, `<svg viewBox="-24 -24 48 48" class="pieno" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<ellipse cy="-14" rx="4.2" ry="7.5" transform="rotate(${i * 45})" fill="currentColor" fill-opacity="${su.includes(i) ? (id === 'vicini' && i ? 0.5 : 1) : 0}"/>`).join('')}</svg>`, ui.ambito === id),
  ).join('')}</div>`;

/** Una scelta di cose, anche piu' d'una: con piu' d'una si tira a caso, e il numero dice quanto spesso. */
const MODI: Array<[Modo, string]> = [['caso', 'a caso'], ['turno', 'a turno'], ['ordine', 'dal primo all\'ultimo']];
/** Con piu' di una cosa scelta si dice anche come si passa dall'una all'altra. */
const modi = (fa: string, scelte: Pesata[], modo: Modo): string =>
  scelte.length < 2 ? '' : `<div class="riga scorri" data-scorri="${fa}" ${p('user-explicit', 'La scelta dell\'oggetto a ogni attacco: fissa, a caso con i pesi, a turno (#57, #50).')}><span class="q4 parole"><i>quale</i>${MODI.map(([id, nome]) => parola(`${fa}:${id}`, nome, modo === id)).join('')}</span></div>`;

const NOMI_CURVE: Record<string, string> = { 'Cubic Bézier (Control Points)': 'Bézier', 'Hobby G2 Tension Spline': 'Hobby', 'Centripetal Catmull-Rom (α=0 5)': 'Catmull-Rom', 'Clamped B-Spline NURBS': 'NURBS', 'Cesàro Intrinsic κ(s) (RK4)': 'Cesàro', 'Parametric & Polar Equations': 'Formula polare', '2D Vector Field Streamline (RK4)': 'Campo di vettori', 'Pythagorean-Hodograph (PH)': 'Odografa pitagorica' };
export const nomeCosa = (n: string): string => NOMI_CURVE[n] ?? n;

/** Da dove si prende cio' che si attacca: disegnarne uno nuovo viene prima di tutto, poi i miei, poi le linee pronte. */
function vassoio(fa: string, scelte: Pesata[], conNiente: boolean, conPesi = true): string {
  const d = doc();
  const suo = (n: string): boolean => n !== d.aperto && !eVuoto(d.oggetti[n]) && !usa(lib(), n).has(d.aperto);
  const gruppi: Array<[string, string[]]> = [['i tuoi oggetti', Object.keys(d.oggetti).filter(suo)], ...TUTTE_LE_COSE];
  const peso = (n: string | null): number | undefined => scelte.find(([k]) => k === n)?.[1];
  const una = (n: string): string => {
    const w = peso(n);
    return `<div class="cosa ${w !== undefined ? 'su' : ''}"><button type="button" data-fa="${esc(`${fa}:${n}`)}" aria-pressed="${w !== undefined}">${miniatura(n)}<span>${esc(nomeCosa(n))}</span></button>${w !== undefined && scelte.length > 1 && conPesi ? `<button type="button" class="peso" data-fa="${esc(`${fa}-peso:${n}`)}" title="Quanto spesso esce">×${w}</button>` : ''}</div>`;
  };
  return `<div class="vassoio scorri" data-scorri="${fa}" ${p('user-explicit', 'Non capivi come si creano gli oggetti: disegnarne uno sta davanti a quelli pronti.')}><div class="gruppo"><i>&nbsp;</i><div><div class="cosa nuova"><button type="button" data-fa="${fa}-nuovo"><span class="mini piu">${IC.piu}</span><span>disegnalo</span></button></div>${conNiente ? `<div class="cosa ${peso(null) !== undefined ? 'su' : ''}"><button type="button" data-fa="${fa}:"><svg viewBox="0 0 56 56" class="mini"><path d="M18 38L38 18"/></svg><span>niente</span></button>${peso(null) !== undefined && scelte.length > 1 && conPesi ? `<button type="button" class="peso" data-fa="${fa}-peso:" title="Quanto spesso esce">×${peso(null)}</button>` : ''}</div>` : ''}</div></div>${gruppi
    .filter(([, l]) => l.length)
    .map(([nome, l]) => `<div class="gruppo"><i>${nome}</i><div>${l.map(una).join('')}</div></div>`)
    .join('')}</div>`;
}

// --- 1 · Oggetto --------------------------------------------------------------------

const quantoVariaRiga = (): string => {
  const q = quantoVaria(doc(), doc().aperto);
  return `<div class="riga varia" ${p('user-explicit', 'Vuoi vedere e gestire a mano come varia: questo cursore vale per tutto l\'oggetto, le aree arancioni per un punto solo.')}>${cursore('varia', 'quanto varia', q, 0, 1, 0.01, `${Math.round(q * 100)}%`)}</div>`;
};

export function pannelloOggetto(): string {
  const elenco = S().mosse;
  if (elenco.length === 0 && !ui.punta) {
    return `<div class="invito"><p>Disegna un oggetto qui sopra, con il dito o con la penna.</p><p class="piano">Oppure apri un esempio e cambialo.</p></div>
      <div class="riga scorri partenze" data-scorri="partenze" ${p('user-inherited', 'Esempi fatti con le stesse mosse che hai tu, a partire dai tuoi disegni.')}>${ESEMPI.map(unEsempio).join('')}</div>${tasti()}`;
  }
  if (ui.punta) return `<div class="riga testata"><b>in punta</b><span class="piano">cosa ci attacchi?</span><span class="molla"></span>${tasto('punta', 'Chiudi', IC.chiudi)}</div>${vassoio('in-punta', [], false)}${tasti()}`;
  const m = mossa();
  if (!m) return `${partituraVuota()}${quantoVariaRiga()}${tasti()}`;
  const scheda = schedaDi(m);
  return `${testata(m)}${schede(m)}${scheda === 'cosa' || scheda === 'cresce' ? '' : partituraVuota()}${({ forma: comandiMossa, cosa: pannelloCosa, cresce: pannelloRami, attacco: pannelloAttacco, grafico: comandiNodo })[scheda](m)}`;
}

export const unEsempio = (e: (typeof ESEMPI)[number]): string => `<div class="cosa"><button type="button" data-fa="${esc(`esempio:${e.nome}`)}">${miniatura(`§esempio ${e.nome}`, 72)}<span>${esc(e.nome)}</span></button></div>`;

const partituraVuota = (): string => `<div class="lane"><svg class="partitura" role="img" aria-label="partitura"></svg></div>`;

/** Le schede che hanno senso per questa mossa. */
function quali(m: Mossa): Array<[Scheda, string]> {
  const linea = eLinea(m);
  return [
    ...(linea || m.tipo === 'salto' ? [['forma', 'forma'] as [Scheda, string]] : []),
    ...(m.tipo === 'corona' ? [['cresce', 'cosa gira'] as [Scheda, string]] : !linea && m.tipo !== 'salto' ? [['cosa', 'cosa'] as [Scheda, string]] : []),
    ...(m.sede === 'regola' ? [['attacco', 'attacco'] as [Scheda, string]] : []),
    ...(linea ? [['cresce', 'cosa ci cresce'] as [Scheda, string]] : []),
  ];
}
export function schedaDi(m: Mossa): Scheda {
  if (ui.scheda === 'grafico' && ui.corsia && eLinea(m)) return 'grafico';
  const sue = quali(m).map(([id]) => id);
  return sue.includes(ui.scheda) ? ui.scheda : sue[0];
}

function schede(m: Mossa): string {
  const ora = schedaDi(m);
  return `<div class="riga scorri schede" data-scorri="schede" ${p('user-explicit', 'Forma, attacco e ogni valore della penna lungo la linea (#26), con la continuità a ogni nodo e tra i nodi (#30).')}>${quali(m).map(([id, nome]) => parola(`scheda:${id}`, nome, ora === id)).join('')}${eLinea(m) ? `<i class="taglio"></i>${CORSIE.map((q) => parola(`corsia:${q.id}`, q.nome, ora === 'grafico' && ui.corsia === q.id)).join('')}` : ''}</div>`;
}

function testata(m: Mossa): string {
  const c = casoVero(m, quantoVaria(doc(), doc().aperto));
  const numeri = eLinea(m)
    ? numeroIn('l', m.l, 'mm', 'lunghezza') + piuOMeno('caso-l', c.l, '', 'lunghezza', m.caso.l !== null) + numeroIn('g', m.g, '°', 'quanto gira, + a sinistra e − a destra') + piuOMeno('caso-g', c.g, '°', 'quanto gira', m.caso.g !== null)
    : m.tipo === 'salto'
      ? numeroIn('giunto-distanza', m.distanza, 'mm', 'vuoto') + numeroIn('giunto-angolo', m.angolo, '°', 'angolo')
      : numeroIn('grandezza', m.grandezza, '×', 'grandezza', 0.1) + piuOMeno('caso-k', c.k, '', 'grandezza', m.caso.k !== null, 0.05);
  return `<div class="riga testata"><b>${esc(nomeMossa(m))}</b><span class="molla"></span>${numeri}</div>`;
}

const tasti = (): string =>
  `<div class="riga tasti" ${p('user-explicit', 'Le mosse con cui si monta un oggetto, dal punto di partenza in avanti (#80).')}>${TASTI.map((t) => conNome(`mossa:${t.id}`, t.nome, `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${t.disegno}"/></svg>`)).join('')}${conNome('punta', 'attacca', IC.piu)}</div>`;

const quattroDelValore = (g: Mossa): string => {
  const ora = valoreAlGiunto(segno(), g, ui.corsia as 'width');
  return [['libero', 'riparte da capo', 'stacco'], ['spigolo', 'continua', 'spigolo'], ['liscio', 'continua anche la pendenza', 'liscio'], ['liscio-in-curvatura', 'molto liscio', 'molto-liscio']].map(([id, nome, ic]) => tasto(`valore-giunto:${id}`, `${corsia(ui.corsia as 'width').nome}: ${nome}`, IC[ic as 'liscio'], ora === id ? 'su' : '')).join('');
};

const ALTRO = '<svg viewBox="0 0 24 24"><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>';
const volte = (m: Mossa): string => (m.sede === 'regola' && m.tipo !== 'salto' && m.tipo !== 'corona' ? `<div class="n fermo">${contatore('volte', m.volte, 'volte di seguito')}<span>volte</span></div>` : '');
const suo = (m: Mossa): boolean => Object.values(m.caso).some((x) => x !== null);

/** Quando varia, chi si muove: quello che segue, solo il punto nel suo cerchio, o niente. */
const CHI: Array<[ComeVaria, string, string]> = [
  ['segue', 'segue il resto', '<svg viewBox="0 0 24 24"><path d="M4 20c1-5 3-8 7-10"/><circle cx="11" cy="10" r="2"/><path d="M12.500 8.500L18 3M13 10l7-1M12 12l6 4" stroke-dasharray="2 2"/></svg>'],
  ['punto', 'solo il punto', '<svg viewBox="0 0 24 24"><path d="M4 20c1-5 3-7 8-8s7-4 8-8"/><circle cx="12" cy="12" r="1.800" fill="currentColor"/><circle cx="12" cy="12" r="6.500" stroke-dasharray="2 2"/></svg>'],
  ['niente', 'non varia', IC.ferma],
];
const chiSiMuove = (m: Mossa): string => {
  const ora = comeVaria(m);
  return `<span class="q4 chi-varia" ${p('user-explicit', 'Il cerchio attorno a ogni punto che dice in che area si può spostare (#106). Che il resto stia fermo o segua lo scegli tu.')}>${CHI.map(([id, nome, ic]) => conNome(`come-varia:${id}`, nome, ic, ora === id)).join('')}</span>`;
};
const ilCerchio = (m: Mossa): string =>
  m.caso.p ? `<span class="q4 chi-varia"><i>cerchio</i>${piuOMeno('caso-p', m.caso.p ?? 0, 'mm', 'quanto si sposta il punto', true)}</span><span class="q4"><i>schiacciato</i>${numeroIn('schiacciato', m.schiacciato, '', 'forma del cerchio: 0 tondo, 1 solo di traverso, −1 solo avanti e indietro', 0.1)}</span>` : '';

function comandiMossa(m: Mossa): string {
  return `<div class="riga scorri comandi" data-scorri="comandi">
    ${conIlCerchio(m) ? chiSiMuove(m) : ''}${conNome('togli', 'togli', IC.togli)}${conIlCerchio(m) ? ilCerchio(m) : ''}
    ${eLinea(m) ? conNome('specchia', 'gira di là', IC.specchia) : ''}${volte(m)}
    ${m.tipo === 'curva' && m.volte === 1 ? conNome('dividi', 'dividi', '<svg viewBox="0 0 24 24"><path d="M3 17c3-7 6-9 9-9M12 8c3 0 6 2 9 9M12 4v8"/></svg>') : ''}
    ${conIlCerchio(m) ? '' : suo(m) ? conNome('caso-via', 'varia col resto', IC.annulla) : conNome('caso-zero', 'non varia', IC.ferma)}
    ${eLinea(m) ? conNome('fermo', m.bloccata ? 'rigida' : 'morbida', m.bloccata ? IC.ferma : IC.sciolta, m.bloccata) : ''}
    ${separa(m)}${conNome('valori', 'altro', ALTRO)}
  </div>`;
}
const separa = (m: Mossa): string =>
  m.sede !== 'regola' ? '' : m.scelte.length === 1 && m.cosa in doc().oggetti && m.volte === 1 ? conNome('riunisci', 'riunisci', '<svg viewBox="0 0 24 24"><path d="M4 12h6M14 12h6M7 9l3 3-3 3M17 9l-3 3 3 3"/></svg>') : conNome('separa', 'da qui è un pezzo', '<svg viewBox="0 0 24 24"><path d="M3 18c3-6 5-8 8-8M14 9c4-1 6-3 7-6"/><circle cx="12.500" cy="9.500" r="2"/></svg>');

/** Un pezzo attaccato: quale, e si apre per cambiarlo. */
function pannelloCosa(m: Mossa): string {
  return `${vassoio('cosa', m.scelte, true, m.modo === 'caso')}${modi('modo', m.scelte, m.modo)}
    <div class="riga scorri comandi" data-scorri="comandi">${apri(m.scelte)}${conNome('togli', 'togli', IC.togli)}${conNome('specchia', 'specchia', IC.specchia, m.specchiato)}${volte(m)}${suo(m) ? conNome('caso-via', 'varia col resto', IC.annulla) : conNome('caso-zero', 'non varia', IC.ferma)}${separa(m)}${conNome('valori', 'altro', ALTRO)}</div>`;
}
/** Un pezzo mio si apre com'e'; di uno pronto si apre una copia, che diventa mia. */
const apri = (scelte: Pesata[]): string => {
  const n = scelte.length === 1 ? scelte[0][0] : null;
  return n ? conNome(`entra:${n}`, n in doc().oggetti ? 'aprilo' : 'cambialo', IC.oggetto) : '';
};

/** Come si attacca: i quattro passaggi, e i numeri che le maniglie sul disegno stanno cambiando. */
function pannelloAttacco(m: Mossa): string {
  const c = casoVero(m, 0);
  const libero = m.passaggio === 'stacco' || m.passaggio === 'spigolo';
  return `<div class="riga avvolgi" ${p('user-explicit', 'Come si attaccano gli oggetti: sul disegno si gira e si allontana, qui si sceglie il passaggio.')}><span class="q4">${QUATTRO.map(([id, nome]) => conNome(`passaggio:${id}`, nome, IC[id as 'liscio'], m.passaggio === id)).join('')}</span></div>
    <div class="riga scorri" data-scorri="attacco">${m.passaggio === 'stacco' ? numeroIn('giunto-distanza', m.distanza, 'mm', 'vuoto') : ''}${numeroIn('giunto-angolo', libero ? m.angolo : 0, '°', 'di quanto gira dove si attacca')}${piuOMeno('caso-a', c.a, '°', 'angolo dell\'attacco', m.caso.a !== null)}<span class="nota">${libero ? 'Sul disegno: il braccio gira, tirandolo in fuori si stacca.' : 'Tira il braccio sul disegno per girarlo.'}</span></div>`;
}

function comandiNodo(m: Mossa | undefined): string {
  const c = ui.corsia;
  if (!m || !c || !eLinea(m)) return '';
  const g = graficoDi(lib(), segno(), m, c);
  const n = ui.nodo !== null ? g?.[ui.nodo] : undefined;
  if (!g || !n)
    return `<div class="riga"><p class="nota">Tocca la linea o il grafico per mettere un punto, poi tiralo.</p><span class="molla"></span>${g ? parola('piatto', c === 'piega' ? 'gira uguale' : 'come la penna') : ''}</div>${c !== 'piega' && m.sede === 'regola' ? `<div class="riga"><span class="q4"><i>dalla linea di prima</i>${quattroDelValore(m)}</span></div>` : ''}`;
  const k = resolveKnotContinuity(n);
  const s = resolveSpanMode(n);
  const ultimo = ui.nodo === g.length - 1;
  return `<div class="riga scorri nodi" data-scorri="nodi" ${p('user-explicit', 'Continuità a ogni nodo e tra un nodo e il successivo (#30).')}>
    <span class="q4"><i>il punto</i>${[['step', 'a scalino'], ['C0', 'spigolo'], ['C1', 'liscio'], ['C2', 'molto liscio']].map(([id, nome]) => tasto(`nodo:${id}`, nome, IC[id as 'C0'], k === id ? 'su' : '')).join('')}</span>
    ${ultimo ? '' : `<span class="q4"><i>fino al prossimo</i>${[['auto', 'automatico'], ['linear', 'dritto'], ['smooth', 'morbido'], ['step', 'a scalino']].map(([id, nome]) => tasto(`tratto:${id}`, nome, IC[id as 'linear'], s === id ? 'su' : '')).join('')}</span>`}
    ${numeroIn('nodo-v', n.v, corsia(c).unita, corsia(c).nome, 0.1)}
    ${ui.nodo !== 0 && !ultimo ? tasto('nodo-togli', 'Togli il punto', IC.togli) : ''}</div>`;
}

/** Quello che cresce lungo una linea, o in giro attorno alla punta. */
function pannelloRami(m: Mossa): string {
  const r = m.rami;
  if (!r) return `<div class="riga"><p class="nota">Cosa cresce qui, dove hai toccato la linea?</p></div>${vassoio('rami', [], false)}`;
  const giro = m.tipo === 'corona';
  const ogni = typeof r.quali === 'object' && !Array.isArray(r.quali) ? numero(r.quali.ogni) : 0;
  const q1 = typeof r.quali === 'string' ? r.quali : '';
  const uno = ui.ramo !== null;
  const c = casoDeiRami(r, quantoVaria(doc(), doc().aperto));
  // Di uno solo si decide chi lo segue quando lo si tira; il resto vale per tutti.
  if (uno) return `<div class="riga"><b>il numero ${ui.ramo}</b><span class="piano">tiralo sul disegno</span><span class="molla"></span>${tasto('ramo-via', 'Togli questo', IC.togli)}${tasto('ramo:', 'Torna a tutti', IC.chiudi)}</div>${ambiti()}`;
  return `${vassoio('rami', r.scelte, true, r.modo === 'caso')}${modi('rami-modo', r.scelte, r.modo)}
    <div class="riga scorri comandi" data-scorri="rami2">${apri(r.scelte)}
      <div class="n fermo">${contatore('rami-quante', r.quante, 'quanti')}<span>quanti</span></div>
      ${giro ? conNome('rami-alterni', 'uno sì uno no allo specchio', IC.specchia, r.alterni) : conNome('rami-alterni', r.alterni ? 'di qua e di là' : 'da una parte', IC.specchia, r.alterni)}
      ${conNome('togli-rami', 'togli', IC.togli)}
      <span class="q4 parole"><i>su quali</i>${[['tutte', 'tutti'], ['pari', 'i pari'], ['dispari', 'i dispari'], ['prima', 'il primo'], ['ultima', 'l\'ultimo']].map(([k, nome]) => parola(`rami-quali:${k}`, nome, q1 === k)).join('')}${parola('rami-quali:3', 'uno ogni 3', ogni === 3)}</span></div>
    <div class="riga scorri" data-scorri="rami3">
      ${etichetta(giro ? 'aperto' : 'angolo', numeroIn('rami-angolo', r.angolo, '°', giro ? 'quanto giro prendono: 360 = tutto' : 'angolo dalla linea') + piuOMeno('rami-caso-a', c.a, '°', 'direzione', r.casoA !== null))}
      ${etichetta('grandi', numeroIn('rami-grandezza', r.grandezza, '×', 'grandezza', 0.1) + piuOMeno('rami-caso-k', c.k, '', 'grandezza', r.casoK !== null, 0.05))}
      ${etichetta('vuoto', numeroIn('rami-distanza', r.distanza, 'mm', 'vuoto prima di cominciare', 0.1))}
      ${giro ? '' : etichetta('da', numeroIn('rami-da', r.da, '%', 'comincia da')) + etichetta('a', numeroIn('rami-a', r.a, '%', 'finisce a'))}</div>`;
}
const etichetta = (nome: string, dentro: string): string => `<span class="q4"><i>${nome}</i>${dentro}</span>`;

// --- 2 · Tela ------------------------------------------------------------------------

export function pannelloTela(): string {
  const d = doc();
  const f = d.foglio;
  const pieni = Object.keys(d.oggetti).filter((n) => !eVuoto(d.oggetti[n]));
  if (pieni.length === 0) return `<div class="invito"><p>La tela è bianca: non c'è ancora niente da metterci.</p></div><div class="riga">${parola('fase:oggetto', 'Disegna un oggetto', true)}${formato()}</div>`;
  const c = ui.copia !== null ? tela.copie.find((q) => q.k === ui.copia) : undefined;
  if (c) {
    const mano = f.copie[c.k];
    const posata = c.k >= POSATE;
    return `<div class="riga testata"><b>${esc(c.segno)}</b><span class="piano">${posata ? 'posato da te' : mano ? 'messo a mano' : 'deciso dalla regola'}</span><span class="molla"></span>${parola(`entra:${c.segno}`, 'apri')}${tasto('copia-via', 'Togli', IC.togli)}${tasto('copia:', 'Chiudi', IC.chiudi)}</div>
      ${posata ? '' : ambiti()}
      <div class="riga scorri comandi" data-scorri="copia">${numeroIn('copia-grandezza', mano?.grandezza ?? 1, '×', 'grandezza', 0.1)}${numeroIn('copia-gira', mano?.gira ?? 0, '°', 'quanto è girato')}${conNome('copia-dado', 'un altro tiro', IC.dado)}${mano && !posata ? conNome('copia-regola', 'ridallo alla regola', IC.annulla) : ''}</div>`;
  }
  const insieme = f.insieme.filter((n) => pieni.includes(n));
  const scelti = insieme.length ? insieme : [d.aperto];
  const amano = Object.keys(f.copie).filter((k) => Number(k) < POSATE).length;
  return `<div class="riga scorri mieiRiga" data-scorri="insieme" ${p('user-explicit', 'La tela non ha bordi: ci posi gli oggetti a mano o li fai crescere a regola (#94, #97).')}>${pieni.map((n) => `<div class="cosa ${ui.posa === n ? 'su' : ''}"><button type="button" data-fa="${esc(`posa:${n}`)}" aria-pressed="${ui.posa === n}">${miniatura(n)}<span>${esc(n)}</span></button></div>`).join('')}<span class="nota posa">${ui.posa ? 'Tocca la tela: ogni tocco ne posa uno.' : 'Scegline uno e toccalo sulla tela per posarlo.'}</span></div>
    <div class="riga prima" ${p('user-explicit', 'Quanti, da dove e quanto diversi: tutto a regola, tutto ritoccabile a mano (#94, #97).')}><span class="q4"><i>in fila</i>${contatore('quante', f.quante, 'in fila')}</span>${cursore('diversi', 'disordine', f.diversi, 0, 1, 0.01, `${Math.round(f.diversi * 100)}%`)}${tasto('dado', 'Un altro tiro', IC.dado, 'blu')}</div>
    <div class="riga scorri" data-scorri="foglio">${formato()}${pieni.length > 1 ? pieni.map((n) => parola(`insieme:${n}`, `in fila: ${n}`, scelti.includes(n))).join('') : ''}${parola('scansa', 'le teste si scansano', f.siScansano)}${parola('specchi', 'anche allo specchio', f.specchi ?? true)}${parola('fascia', 'nascono in una fascia', f.terra.alto > 0)}${parola('dentro', 'restano nel foglio', !!f.dentro)}${amano ? parola('rimetti', 'ridai la fila alla regola') : ''}</div>`;
}

export function formato(): string {
  const f = doc().foglio;
  const n = FOGLI.find((q) => (q.l === f.larghezza && q.a === f.altezza) || (q.a === f.larghezza && q.l === f.altezza));
  return parola('cassetto:foglio', f.senza ? 'senza foglio' : `foglio ${n ? n.nome : 'su misura'} ${f.larghezza}×${f.altezza}`);
}

// --- 3 · Inchiostro -------------------------------------------------------------------

const NOMI_PENNE: Partial<Record<PenStrategyId, string>> = {
  's1-fineliner-308': 'Pigment liner 0.3', 's1-lumocolor-halo': 'Lumocolor F', 's2-pocket-brush': 'Pocket Brush', 's-pentel-hyperreal': 'Pocket Brush, 36 setole', 's3-woody-dry': 'Woody, di punta', 's3-woody-dry-side': 'Woody, di taglio', 's3-woody-wet': 'Woody bagnata', 's-bic-ballpoint': 'Bic', 's-gesso-pastel': 'Gesso', 's-gesso-conte': 'Gessetto Conté', 's4-quilted-exemplar': 'Tratto ricucito', 's-sumi-wick': 'Sumi', 's-sailor-fude': 'Sailor Fude', 's-kakimori-brass': 'Kakimori ottone', 's-pilot-parallel': 'Pilot Parallel', 's-ruling-pen': 'Tiralinee', 's5-broad-nib': 'Punta tronca', 's5-pointed-flex': 'Pennino flessibile', 's5-architect-nib': 'Punta architetto', 's-dip-quill': 'Pennino da incisione', 's-bamboo-reed': 'Calamo di bambù', 's-graphite-pencil': 'Matita 4B', 's-charcoal-vine': 'Carboncino', 's5-skeletal-brush': 'Pennello a scheletro', 's6-hybrid-grain': 'Grana ibrida', 's-ink-hatch': 'Tratteggio', 's-stipple-pointillism': 'Puntini', 's-engraving-burin': 'Bulino', 's-sketchy-multipass': 'Più passate', 's-calligraphic-ribbon-3d': 'Nastro 3D',
};
export const nomePenna = (id: PenStrategyId): string => NOMI_PENNE[id] ?? PEN_PRESETS[id].shortLabel;

const GRUPPI_PENNE: Array<[string, string, (id: PenStrategyId) => boolean]> = [
  ['mie', 'le tue', (id) => ['s1-fineliner-308', 's1-lumocolor-halo', 's2-pocket-brush', 's-pentel-hyperreal', 's3-woody-dry', 's3-woody-dry-side', 's3-woody-wet', 's-bic-ballpoint', 's-gesso-pastel', 's-gesso-conte'].includes(id)],
  ['pennini', 'pennini', (id) => PEN_PRESETS[id].category === 'nib'],
  ['secche', 'secche e bagnate', (id) => ['s4-quilted-exemplar', 's-sumi-wick', 's-graphite-pencil', 's-charcoal-vine'].includes(id)],
  ['prove', 'prove grafiche', () => true],
];
export const penneDelGruppo = (g: string): PenStrategyId[] => {
  const prima: PenStrategyId[] = [];
  for (const [id, , vuole] of GRUPPI_PENNE) {
    const sue = PEN_STRATEGY_ORDER.filter((q) => vuole(q) && !prima.includes(q));
    if (id === g) return sue;
    prima.push(...sue);
  }
  return PEN_STRATEGY_ORDER;
};

const CARTE: Array<[string, string]> = [['smooth', 'liscia'], ['sketch', 'da schizzo'], ['cold-press', 'ruvida'], ['laid', 'vergata'], ['raw-rice', 'di riso']];
const TONI: Array<[string, string]> = [['white', 'bianca'], ['cotton', 'cotone'], ['bristol', 'bristol'], ['kraft', 'kraft'], ['slate', 'ardesia']];

export const NOMI_VALORI: Record<string, string> = {
  baseWidthMm: 'larghezza', minWidthMm: 'larghezza minima', maxWidthMm: 'larghezza massima', pressureSensitivity: 'sente la pressione', speedThinning: 'si assottiglia in corsa', edgeRoughnessMm: 'bordo ruvido', dwellPoolFactor: 'macchia dove si ferma', cuspLift: 'si alza dove torna indietro', cuspLiftSpanMm: 'quanto prima si alza', paperGrainVariety: 'grana che non si ripete', sampleStepMm: 'finezza del calcolo', roughnessCorrMm: 'grana del bordo', haloWidthMul: 'alone, larghezza', haloAlpha: 'alone, forza', bristleCount: 'setole', bristleLagMm: 'setole in ritardo', dryBrushThreshold: 'pennello secco', inkDepletion: 'inchiostro che finisce', bristleSpreadFactor: 'setole aperte', paperScaleMm: 'grana della carta, misura', grainContrast: 'grana della carta, forza', pressureFill: 'pressione che riempie', waxTiltRatio: 'cera di taglio', waxSmearAmount: 'cera sbavata', wetWaterAmount: 'acqua', edgeDarkening: 'bordo scuro dell\'acqua', waxSoftness: 'cera morbida', waxCrispness: 'cera, schegge nitide', waxToothDetail: 'cera, fibre della carta', waxSolubility: 'cera che si scioglie', wetSpread: 'acqua che si allarga', wetEdgeWobble: 'bordo d\'acqua irregolare', wetEdgeSoftness: 'bordo d\'acqua sfumato', wetMixing: 'acqua che rimescola', wetGranulation: 'pigmento nelle valli', wetStreaks: 'striature del pennello', wetTint: 'forza del colore sciolto', wetEdgeLineMm: 'linea di asciugatura', wetDeepening: 'cera bagnata più scura', quiltPatchMm: 'toppe', wickDistanceMm: 'quanto beve la carta', fiberAnisotropy: 'fibre in un verso', globIntensity: 'grumi', skipProbability: 'salti', chalkOpacity: 'gesso coprente', dustScatterMm: 'polvere', smudgeAmount: 'sfumato col dito', fudeBendDeg: 'pennino piegato', nibAngleDeg: 'angolo del pennino', nibThicknessRatio: 'spessore del pennino', inkReservoirMm: 'serbatoio', flexSpread: 'pennino che si apre', railroadThreshold: 'doppio binario', splitSlitRatio: 'fessura', shadingIntensity: 'sfumatura dell\'inchiostro', spatterDensity: 'schizzi', spatterThreshold: 'quando schizza', headAnchorMm: 'testa che non si deforma', tailAnchorMm: 'coda che non si deforma', nodeBudget: 'nodi al massimo', hatchSpacingMm: 'tratteggio, passo', hatchLengthMm: 'tratteggio, lunghezza', stippleDensity: 'puntini', burinLineCount: 'linee del bulino', passCount: 'passate', passJitterMm: 'passate storte', twistRate: 'quanto si torce',
};
export const VALORI_PENNA = [...WIDTH_DYNAMICS_SLIDERS, ...MATERIAL_SLIDERS];

function manopola(k: string): string {
  const i = doc().inchiostro;
  const def = VALORI_PENNA.find((q) => q.key === k);
  if (!def) return '';
  const v = Number(getPenParams(i.penna, i.ritocchi[i.penna])[def.key] ?? 0);
  const [min, max] = i.rotta ? [def.breakMin, def.breakMax] : [def.min, def.max];
  return cursore(`penna:${k}`, NOMI_VALORI[k] ?? def.label, v, Math.min(min, v), Math.max(max, v), i.rotta ? (def.breakStep ?? def.step) : def.step, `${Math.round(v * 100) / 100}${def.unit ? ` ${def.unit}` : ''}`);
}

/** Le tre o quattro che contano per quella famiglia di penne; le altre stanno un tocco piu' in la'. */
const DAVANTI: Record<string, string[]> = {
  fineliner: ['edgeRoughnessMm', 'pressureSensitivity'], marker: ['haloWidthMul', 'haloAlpha'], brush: ['pressureSensitivity', 'dryBrushThreshold'], wax: ['grainContrast', 'waxSmearAmount'], wash: ['wetWaterAmount', 'edgeDarkening'], nib: ['nibAngleDeg', 'nibThicknessRatio'], chalk: ['smudgeAmount', 'chalkOpacity'], dry: ['grainContrast', 'pressureSensitivity'], ballpoint: ['globIntensity', 'skipProbability'], experimental: ['pressureSensitivity', 'grainContrast'],
};

export function pannelloInchiostro(campione: (id: PenStrategyId) => string): string {
  const i = doc().inchiostro;
  const davanti = ['baseWidthMm', ...(DAVANTI[PEN_PRESETS[i.penna].category] ?? [])];
  return `<div class="riga scorri" data-scorri="gruppi">${GRUPPI_PENNE.map(([id, nome]) => parola(`gruppo:${id}`, nome, ui.gruppoPenne === id)).join('')}<span class="molla"></span>${parola('mostra', ui.mostra === 'foglio' ? 'sulla tela' : 'su un oggetto solo', false)}</div>
    <div class="riga scorri penne" data-scorri="penne" ${p('user-explicit', 'Le tue penne e le altre (#15, #17, #18, #20).')}>${penneDelGruppo(ui.gruppoPenne).map((id) => `<button type="button" class="penna ${i.penna === id ? 'su' : ''}" data-fa="penna:${id}" aria-pressed="${i.penna === id}"><span class="prova" data-penna="${id}">${campione(id)}</span><span>${nomePenna(id)}</span></button>`).join('')}</div>
    <div class="manopole">${davanti.map(manopola).join('')}</div>
    <div class="riga scorri" data-scorri="carta" ${p('user-explicit', 'La carta la scegli tu (#20).')}>${conNome('cassetto:penna', 'tutti i valori', '<svg viewBox="0 0 24 24"><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>')}<span class="q4 parole"><i>carta</i>${CARTE.map(([id, nome]) => parola(`carta:${id}`, nome, i.carta === id)).join('')}</span><span class="q4"><i>tono</i>${TONI.map(([id, nome]) => `<button type="button" class="tono ${i.tono === id ? 'su' : ''}" data-fa="tono:${id}" title="${nome}" aria-label="carta ${nome}" style="background:${PAPER_SHEET_TONES[id as 'white'].hex}"></button>`).join('')}</span>${parola('nero', i.nero ? 'tutto nero' : 'colore della penna', !i.nero)}</div>`;
}

// --- 4 · Esporta ----------------------------------------------------------------------

export function pannelloEsporta(): string {
  const u = ui.uscita;
  const f = doc().foglio;
  const px = (mm: number): number => Math.round((mm / 25.4) * u.dpi);
  return `<div class="riga avvolgi"><span class="q4 parole"><i>cosa</i>${parola('mostra:foglio', f.senza ? 'tutta la tela' : 'il foglio', ui.mostra === 'foglio')}${parola('mostra:segno', `solo ${doc().aperto}`, ui.mostra === 'segno')}</span></div>
    <div class="riga avvolgi"><span class="q4 parole"><i>in che forma</i>${parola('uscita:png', 'immagine PNG', u.tipo === 'png')}${parola('uscita:svg', 'SVG con la penna', u.tipo === 'svg')}${parola('uscita:linee', 'SVG linee pulite', u.tipo === 'linee')}</span></div>
    <div class="riga avvolgi">${u.tipo === 'png' ? `<span class="q4 parole"><i>finezza</i>${[150, 300, 600].map((n) => parola(`dpi:${n}`, `${n} dpi`, u.dpi === n)).join('')}</span>` : ''}${u.tipo !== 'linee' ? parola('con-carta', u.carta ? 'con la carta' : 'senza carta', u.carta) : ''}<span class="nota">${ui.mostra === 'foglio' && !f.senza ? `${f.larghezza}×${f.altezza} mm${u.tipo === 'png' ? `, ${px(f.larghezza)}×${px(f.altezza)} pixel` : ''}` : 'grande al vero'}</span></div>
    <div class="riga"><button type="button" class="grande" data-fa="scarica">Scarica</button>${parola('salva-file', 'Salva il lavoro come file')}</div>`;
}

// --- Cassetti --------------------------------------------------------------------------

export function cassettoAperto(): string {
  const d = doc();
  const testa = (t: string): string => `<div class="riga testata"><b>${t}</b><span class="molla"></span>${tasto('cassetto:', 'Chiudi', IC.chiudi)}</div>`;
  if (ui.cassetto === 'lavori') {
    const altri = memoria.elenco();
    return `${testa('I tuoi lavori')}<div class="riga">${parola('lavoro-nuovo', 'Foglio nuovo', true)}${parola('apri-file', 'Apri un file')}${parola('salva-file', 'Salva come file')}</div>
      <p class="nota">Si salva da solo a ogni mossa. Un foglio nuovo ritrova i tuoi oggetti.</p>
      <ul class="lavori">${altri.map((v) => `<li class="${v.id === d.id ? 'su' : ''}"><button type="button" data-fa="lavoro:${esc(v.id)}">${esc(v.nome)}<small>${quando(v.quando)}</small></button>${v.id === d.id ? '' : tasto(`lavoro-butta:${v.id}`, `Butta ${v.nome}`, IC.togli)}</li>`).join('')}</ul>
      <div class="riga"><button type="button" class="p ${ui.provenienza ? 'su' : ''}" data-fa="provenienza" data-testid="toggle-provenance-xray" aria-pressed="${ui.provenienza}">chi ha chiesto cosa</button></div>`;
  }
  if (ui.cassetto === 'oggetti') {
    const usi = usatoDa(d, d.aperto);
    return `${testa('I tuoi oggetti')}<div class="griglia" ${p('user-explicit', 'I tuoi pezzi, uno dentro l\'altro quanto vuoi (#4, #50).')}><div class="cosa nuova"><button type="button" data-fa="nuovo"><span class="mini piu">${IC.piu}</span><span>nuovo</span></button></div>${Object.keys(d.oggetti).map((n) => `<div class="cosa ${n === d.aperto ? 'su' : ''}"><button type="button" data-fa="${esc(`apri:${n}`)}">${miniatura(n, 72) || '<svg class="mini" viewBox="0 0 56 56"></svg>'}<span>${esc(n)}</span></button></div>`).join('')}</div>
      <p class="nota">Nuovo = un foglio bianco: disegni, e quello che disegni è l'oggetto. Poi lo puoi attaccare a un altro.</p>
      <div class="riga avvolgi"><label class="num largo"><input data-in="nome-oggetto" value="${esc(d.aperto)}" aria-label="Nome dell'oggetto aperto" autocomplete="off"></label>${conNome('duplica', 'fanne un altro', IC.copia)}${conNome('elimina', 'butta', IC.togli)}</div>${usi.length ? `<p class="nota">«${esc(d.aperto)}» è usato in ${usi.map(esc).join(', ')}: se lo cambi, cambia anche lì.</p>` : ''}
      <div class="riga"><b>Esempi</b><span class="piano">si aprono e li cambi</span></div><div class="griglia">${ESEMPI.map(unEsempio).join('')}</div>`;
  }
  if (ui.cassetto === 'foglio') {
    const f = d.foglio;
    return `${testa('Il foglio')}<p class="nota">La tela non finisce. Il foglio è l'inquadratura: decide cosa esce quando esporti. Sul disegno lo sposti dal nome e lo allarghi dall'angolo.</p><div class="riga">${parola('senza', 'nessun foglio', !!f.senza)}${parola('centra', 'mettilo attorno al disegno')}</div><div class="riga formati">${FOGLI.map((q) => parola(`formato:${q.nome}`, `${q.nome} · ${q.l}×${q.a}`, !f.senza && q.l === f.larghezza && q.a === f.altezza)).join('')}${parola('gira-foglio', 'gira')}</div><div class="riga">${numeroIn('foglio-l', f.larghezza, 'mm', 'larghezza')}${numeroIn('foglio-a', f.altezza, 'mm', 'altezza')}</div>`;
  }
  if (ui.cassetto === 'penna') {
    const i = d.inchiostro;
    const ha = VALORI_PENNA.filter((q) => PEN_PRESETS[i.penna][q.key] !== undefined);
    return `${testa(nomePenna(i.penna))}<div class="riga" ${p('user-explicit', 'Rompere le penne per renderle non naturali (#43).')}>${parola('rompi', i.rotta ? 'penna rotta: senza limiti' : 'rompi la penna', i.rotta)}${parola('penna-nuova', 'com\'era')}</div><div class="manopole lunghe">${ha.map((q) => manopola(q.key)).join('')}</div>`;
  }
  if (ui.cassetto === 'valori') {
    const m = mossa();
    if (!m) return '';
    const linea = lib()[m.cosa]?.tipo === 'linea';
    const riga = (dove: string, nome: string, unita: string, partenza: number, min: number | undefined, max: number | undefined): string => {
      const v = leggiValore(segno(), m, dove);
      const caso = v && typeof v === 'object' ? Number((v as { caso?: number }).caso ?? 0) : 0;
      const larga = max !== undefined && min !== undefined ? max - min : 1;
      return `<div class="valore ${v !== undefined ? 'su' : ''}"><span>${esc(nome)}</span>${numeroIn(`v:${dove}`, numero(v, partenza), unita, nome, larga > 20 ? 1 : 0.1)}<em>±</em>${numeroIn(`c:${dove}`, caso, unita, `${nome}: più o meno a caso`, larga > 20 ? 1 : 0.1)}${v !== undefined ? tasto(`valore-via:${dove}`, `${nome}: come prima`, IC.annulla) : '<i></i>'}</div>`;
    };
    const gruppi = linea
      ? elencoPassaggi('linea')
          .map((q) => ({ q, v: q.valori.filter((x) => typeof x.partenza === 'number') }))
          .filter(({ v }) => v.length)
          .map(({ q, v }) => `<details ${v.some((x) => leggiValore(segno(), m, `passaggi/${q.tipo}/${x.chiave}`) !== undefined) && q.tipo !== 'allunga' && q.tipo !== 'piega' ? 'open' : ''}><summary>${esc(q.nome)}<small>${esc(q.descrizione)}</small></summary>${v.map((x) => riga(`passaggi/${q.tipo}/${x.chiave}`, x.nome, x.unita, x.partenza as number, x.min, x.max)).join('')}</details>`)
          .join('')
      : '';
    return `${testa(`${nomeMossa(m)}: tutti i valori`)}<p class="nota">Il primo numero è fisso; ± lo fa cambiare a caso da una copia all'altra.</p>
      <div ${p('user-explicit', 'Parametrizzare sempre tutto (#43), con comportamenti da aggiungere in un registro aperto (#52).')}>${riga('oggetto/grandezza', 'grandezza', '×', 1, 0, 4)}${m.sede === 'regola' ? `<div class="valore ${m.angolo ? 'su' : ''}"><span>angolo dove si attacca</span>${numeroIn('giunto-angolo', m.angolo, '°', 'angolo')}<i></i><i></i><i></i></div>` : ''}${linea ? riga('penna/tremolio', 'tremolio della mano', 'mm', 0, 0, 5) + pennaDellaMossa(m) : ''}${gruppi}</div>`;
  }
  return '';
}

function pennaDellaMossa(m: Mossa): string {
  const v = leggiValore(segno(), m, 'penna/penna');
  return `<div class="valore ${v ? 'su' : ''}"><span>penna</span><select data-in="penna-mossa" aria-label="penna di questa mossa"><option value="">come il foglio</option>${PEN_STRATEGY_ORDER.map((id) => `<option value="${id}" ${v === id ? 'selected' : ''}>${nomePenna(id)}</option>`).join('')}</select><i></i><i></i><i></i></div>`;
}

function quando(t: number): string {
  const d = new Date(t);
  const oggi = new Date();
  const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === oggi.toDateString() ? `oggi alle ${ora}` : `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}, ${ora}`;
}
