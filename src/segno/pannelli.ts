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
import { TASTI, TESTE, TUTTE_LE_COSE } from './cose';
import { PARTENZE, graficoDi, leggiValore, numero, valoreAlGiunto, type Modo, type Mossa, type Pesata } from './modello';
import { FOGLI, eVuoto, usa, usatoDa } from './stato';
import { F, S, doc, lib, memoria, miniatura, miniaturaFoglio, mossa, segno, ui, type Ambito } from './ui';
import { IC, esc } from './vista';

const p = (id: FeatureProvenanceId, perche: string): string => provAttrs(id, perche);

export const tasto = (fa: string, nome: string, ic = '', cl = '', extra = ''): string =>
  `<button type="button" class="t ${cl}" data-fa="${esc(fa)}" title="${esc(nome)}" aria-label="${esc(nome)}" ${extra}>${ic}</button>`;
const parola = (fa: string, nome: string, su = false, cl = ''): string =>
  `<button type="button" class="p ${su ? 'su' : ''} ${cl}" data-fa="${esc(fa)}" aria-pressed="${su}">${esc(nome)}</button>`;
const conNome = (fa: string, nome: string, ic: string, su = false): string =>
  `<button type="button" class="n ${su ? 'su' : ''}" data-fa="${esc(fa)}" aria-pressed="${su}">${ic}<span>${esc(nome)}</span></button>`;
export const numeroIn = (id: string, v: number, unita: string, nome: string, passo = 1): string =>
  `<label class="num" title="${esc(nome)}"><input type="number" inputmode="decimal" data-in="${esc(id)}" value="${passo < 1 ? Math.round(v * 100) / 100 : Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v)}" step="${passo}" aria-label="${esc(nome)}"><span>${unita}</span></label>`;
const cursore = (id: string, nome: string, v: number, min: number, max: number, passo: number, testo: string): string =>
  `<label class="cur"><span>${esc(nome)}</span><input type="range" data-in="${esc(id)}" min="${min}" max="${max}" step="${passo}" value="${v}" aria-label="${esc(nome)}"><output>${testo}</output></label>`;
const contatore = (fa: string, v: number, nome: string): string =>
  `<div class="conta" role="group" aria-label="${esc(nome)}">${tasto(`${fa}:-1`, `meno ${nome}`, '−')}<b>${v}</b>${tasto(`${fa}:1`, `più ${nome}`, '+')}</div>`;

export const nomeMossa = (m: Mossa): string =>
  m.tipo === 'curva' ? (Math.abs(m.g) < 3 ? 'dritto' : 'curva') : m.tipo === 'occhiello' ? (m.volte > 1 ? `${m.volte} occhielli` : 'occhiello') : m.tipo === 'salto' ? 'penna alzata' : m.tipo === 'oggetto' ? (m.scelte.length > 1 ? 'uno a caso' : m.cosa) : m.tipo;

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

function vassoio(fa: string, scelte: Pesata[], conNiente: boolean, conPesi = true): string {
  const d = doc();
  const suo = (n: string): boolean => n !== d.aperto && !eVuoto(d.oggetti[n]) && !usa(lib(), n).has(d.aperto);
  const gruppi: Array<[string, string[]]> = [['i tuoi', Object.keys(d.oggetti).filter(suo)], ...TUTTE_LE_COSE];
  const peso = (n: string | null): number | undefined => scelte.find(([k]) => k === n)?.[1];
  const una = (n: string): string => {
    const w = peso(n);
    return `<div class="cosa ${w !== undefined ? 'su' : ''}"><button type="button" data-fa="${esc(`${fa}:${n}`)}" aria-pressed="${w !== undefined}">${miniatura(n)}<span>${esc(n)}</span></button>${w !== undefined && scelte.length > 1 && conPesi ? `<button type="button" class="peso" data-fa="${esc(`${fa}-peso:${n}`)}" title="Quanto spesso esce">×${w}</button>` : ''}</div>`;
  };
  return `<div class="vassoio scorri" data-scorri="${fa}">${conNiente ? `<div class="gruppo"><i>&nbsp;</i><div><div class="cosa ${peso(null) !== undefined ? 'su' : ''}"><button type="button" data-fa="${fa}:"><svg viewBox="0 0 56 56" class="mini"><path d="M18 38L38 18"/></svg><span>niente</span></button>${peso(null) !== undefined && scelte.length > 1 && conPesi ? `<button type="button" class="peso" data-fa="${fa}-peso:" title="Quanto spesso esce">×${peso(null)}</button>` : ''}</div></div></div>` : ''}${gruppi
    .filter(([, l]) => l.length)
    .map(([nome, l]) => `<div class="gruppo"><i>${nome}</i><div>${l.map(una).join('')}</div></div>`)
    .join('')}</div>`;
}

// --- 1 · Segno ----------------------------------------------------------------------

export function pannelloSegno(): string {
  const elenco = S().mosse;
  if (elenco.length === 0) {
    return `<div class="invito"><p>Disegna sul foglio, con il dito o con la penna.</p><p class="piano">Oppure parti da uno di questi, o da una mossa.</p></div>
      <div class="riga scorri partenze" data-scorri="partenze" ${p('user-inherited', 'Segni di partenza scritti nella grammatica; il fiore a occhielli viene dai tuoi disegni.')}>${PARTENZE.map((q, i) => `<div class="cosa"><button type="button" data-fa="parti:${i}">${miniaturaPartenza(i)}<span>${q.nome}</span></button></div>`).join('')}</div>${tasti()}`;
  }
  const m = mossa();
  const g = ui.giunto ? elenco.find((q) => q.id === ui.giunto) : undefined;
  const c = ui.corsia;
  const testata = g
    ? `<b>passaggio</b><span class="riga q4">${c && c !== 'piega' ? quattroDelValore(g) : QUATTRO.map(([id, nome]) => tasto(`passaggio:${id}`, nome, IC[id as 'liscio'], g.passaggio === id ? 'su' : '')).join('')}</span>${!c && g.passaggio === 'stacco' ? numeroIn('giunto-distanza', g.distanza, 'mm', 'vuoto') : ''}${!c && g.passaggio !== 'liscio' && g.passaggio !== 'molto-liscio' ? numeroIn('giunto-angolo', g.angolo, '°', 'angolo') : ''}`
    : m
      ? `<b>${esc(nomeMossa(m))}</b>${m.tipo === 'curva' || m.tipo === 'occhiello' ? numeroIn('l', m.l, 'mm', 'lunghezza') + numeroIn('g', m.g, '°', 'quanto gira, + a sinistra e − a destra') : m.tipo === 'salto' ? numeroIn('giunto-distanza', m.distanza, 'mm', 'vuoto') + numeroIn('giunto-angolo', m.angolo, '°', 'angolo') : numeroIn('grandezza', m.grandezza, '×', 'grandezza', 0.1)}`
      : `<b class="piano">la partitura</b>${ui.aperta ? `<span class="piano">parte a</span>${numeroIn('partenza', 90 + numero(segno().parti[0]?.angolo), '°', 'direzione di partenza: 90 è verso l\'alto')}` : `<span class="piano">${elenco.length} ${elenco.length === 1 ? 'mossa' : 'mosse'}</span>`}`;
  return `<div class="riga testata" ${p('user-explicit', 'La partitura che hai scelto: lunghezze, giri e spessore sotto il disegno.')}>${testata}<span class="molla"></span>${m && !g ? tasto('togli', 'Togli questa mossa', IC.togli) : ''}${tasto('partitura', ui.aperta ? 'Chiudi la partitura' : 'Apri la partitura', ui.aperta ? IC.giu : IC.su)}</div>
    ${ui.aperta ? `<div class="riga scorri corsie" data-scorri="corsie" ${p('user-explicit', 'Un grafico lungo la linea per ogni valore (#26), con la continuità a ogni nodo e tra i nodi (#30).')}>${parola('corsia:', 'curve', !c)}${CORSIE.map((q) => parola(`corsia:${q.id}`, q.nome, c === q.id)).join('')}</div>` : ''}
    <div class="lane"><svg class="partitura" role="img" aria-label="partitura"></svg></div>
    ${ui.aperta ? (c ? comandiNodo(m) : m && !g ? comandiMossa(m) : '') : ''}
    ${ui.aperta || !m ? tasti() : ''}`;
}

const miniaturaPartenza = (i: number): string => miniatura(`§partenza ${i}`);

const tasti = (): string =>
  `<div class="riga tasti" ${p('user-explicit', 'Le mosse con cui si monta un segno, dal punto di partenza in avanti (#80).')}>${TASTI.map((t) => conNome(`mossa:${t.id}`, t.nome, `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${t.disegno}"/></svg>`)).join('')}</div>`;

const quattroDelValore = (g: Mossa): string => {
  const ora = valoreAlGiunto(segno(), g, ui.corsia as 'width');
  return [['libero', 'riparte da capo', 'stacco'], ['spigolo', 'continua', 'spigolo'], ['liscio', 'continua anche la pendenza', 'liscio'], ['liscio-in-curvatura', 'molto liscio', 'molto-liscio']].map(([id, nome, ic]) => tasto(`valore-giunto:${id}`, `${corsia(ui.corsia as 'width').nome}: ${nome}`, IC[ic as 'liscio'], ora === id ? 'su' : '')).join('');
};

function comandiMossa(m: Mossa): string {
  const linea = m.tipo === 'curva' || m.tipo === 'occhiello';
  return `<div class="riga scorri comandi" data-scorri="comandi">
    ${linea ? conNome('specchia', 'gira di là', IC.specchia) : conNome('specchia', 'specchia', IC.specchia, m.specchiato)}
    ${m.sede === 'regola' && m.tipo !== 'salto' ? `<div class="n fermo">${contatore('volte', m.volte, 'volte di seguito')}<span>volte</span></div>` : ''}
    ${m.tipo === 'curva' && m.volte === 1 ? conNome('dividi', 'dividi', '<svg viewBox="0 0 24 24"><path d="M3 17c3-7 6-9 9-9M12 8c3 0 6 2 9 9M12 4v8"/></svg>') : ''}
    ${linea ? conNome('fermo', m.bloccata ? 'rigida' : 'morbida', m.bloccata ? IC.ferma : IC.sciolta, m.bloccata) : ''}
    ${conNome('caso', 'varia', IC.dado, m.caso)}
    ${conNome('valori', 'altro', '<svg viewBox="0 0 24 24"><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>')}
  </div>`;
}

function comandiNodo(m: Mossa | undefined): string {
  const c = ui.corsia;
  if (!m || !c || (m.tipo !== 'curva' && m.tipo !== 'occhiello')) return '<p class="nota">Tocca una linea della fila per aprire il suo grafico.</p>';
  const g = graficoDi(lib(), segno(), m, c);
  const n = ui.nodo !== null ? g?.[ui.nodo] : undefined;
  if (!g || !n) return `<div class="riga"><p class="nota">Tocca il grafico per mettere un punto, poi tiralo.</p><span class="molla"></span>${g ? parola('piatto', c === 'piega' ? 'gira uguale' : 'come la penna') : ''}</div>`;
  const k = resolveKnotContinuity(n);
  const s = resolveSpanMode(n);
  const ultimo = ui.nodo === g.length - 1;
  return `<div class="riga scorri nodi" data-scorri="nodi" ${p('user-explicit', 'Continuità a ogni nodo e tra un nodo e il successivo (#30).')}>
    <span class="q4"><i>il punto</i>${[['step', 'a scalino'], ['C0', 'spigolo'], ['C1', 'liscio'], ['C2', 'molto liscio']].map(([id, nome]) => tasto(`nodo:${id}`, nome, IC[id as 'C0'], k === id ? 'su' : '')).join('')}</span>
    ${ultimo ? '' : `<span class="q4"><i>fino al prossimo</i>${[['auto', 'automatico'], ['linear', 'dritto'], ['smooth', 'morbido'], ['step', 'a scalino']].map(([id, nome]) => tasto(`tratto:${id}`, nome, IC[id as 'linear'], s === id ? 'su' : '')).join('')}</span>`}
    ${numeroIn('nodo-v', n.v, corsia(c).unita, corsia(c).nome, 0.1)}
    ${ui.nodo !== 0 && !ultimo ? tasto('nodo-togli', 'Togli il punto', IC.togli) : ''}</div>`;
}

// --- 2 · Oggetto ---------------------------------------------------------------------

export function pannelloOggetto(): string {
  const d = doc();
  const elenco = S().mosse;
  const miei = Object.keys(d.oggetti);
  const lista = `<div class="riga scorri mieiRiga" data-scorri="miei" ${p('user-explicit', 'I tuoi pezzi, uno dentro l\'altro quanto vuoi (#4, #50).')}>${miei.map((n) => `<div class="cosa ${n === d.aperto ? 'su' : ''}"><button type="button" data-fa="${esc(`apri:${n}`)}">${miniatura(n) || '<svg class="mini" viewBox="0 0 56 56"></svg>'}<span>${esc(n)}</span></button></div>`).join('')}<div class="cosa"><button type="button" data-fa="nuovo"><span class="mini piu">${IC.piu}</span><span>nuovo</span></button></div></div>`;
  const l = ui.luogo;
  if (elenco.length === 0) return `<div class="invito"><p>Qui decidi cosa cresce su un segno.</p><p class="piano">Prima serve una linea: disegnala nella fase Segno, o apri un tuo pezzo.</p></div>${lista}`;
  if (!l) {
    const usi = usatoDa(d, d.aperto);
    return `<div class="invito"><p>Tocca un <b class="blu">+</b> per farci crescere qualcosa, o un pezzo per cambiarlo.</p></div>
      <div class="riga">${conNome('duplica', 'fanne un altro', IC.copia)}${conNome('elimina', 'butta', IC.togli)}<span class="molla"></span>${usi.length ? `<span class="nota">usato in ${usi.map(esc).join(', ')}</span>` : ''}</div>${lista}`;
  }
  if (l.tipo === 'lungo') return pannelloRami(l.id);
  const m = l.tipo === 'mossa' ? mossa(l.id) : undefined;
  if (l.tipo === 'punta' || !m) {
    return `<div class="riga testata"><b>in punta</b><span class="piano">cosa cresce?</span><span class="molla"></span>${tasto('luogo:', 'Chiudi', IC.chiudi)}</div>${vassoio('in-punta', [], false)}<div class="riga">${conNome('disegna-qui', 'disegnalo tu', IC.segno)}</div>`;
  }
  const mio = m.scelte.length === 1 && m.cosa in d.oggetti;
  const linea = m.tipo === 'curva' || m.tipo === 'occhiello';
  return `<div class="riga testata"><b>${esc(nomeMossa(m))}</b><span class="piano">${misura(m)}</span><span class="molla"></span>${mio ? parola(`entra:${m.cosa}`, 'apri') : ''}${tasto('togli', 'Togli', IC.togli)}${tasto('luogo:', 'Chiudi', IC.chiudi)}</div>
    ${m.sede === 'regola' && !linea && m.tipo !== 'salto' ? vassoio('cosa', m.scelte, true, m.modo === 'caso') + modi('modo', m.scelte, m.modo) : ''}
    ${m.sede === 'regola' ? `<div class="riga scorri" data-scorri="attacco"><span class="q4"><i>come si attacca</i>${QUATTRO.map(([id, nome]) => tasto(`passaggio:${id}`, nome, IC[id as 'liscio'], m.passaggio === id ? 'su' : '')).join('')}</span>${m.passaggio === 'stacco' ? numeroIn('giunto-distanza', m.distanza, 'mm', 'vuoto') : ''}${m.passaggio === 'stacco' || m.passaggio === 'spigolo' ? numeroIn('giunto-angolo', m.angolo, '°', 'angolo') : ''}</div>` : ''}
    <div class="riga scorri comandi" data-scorri="comandi2">
      ${m.sede === 'regola' && m.tipo !== 'salto' ? `<div class="n fermo">${contatore('volte', m.volte, 'volte di seguito')}<span>volte</span></div>` : ''}
      ${m.tipo === 'baffi' ? `<div class="n fermo">${contatore('baffi', m.n, 'baffi')}<span>baffi</span></div>` : ''}
      ${linea ? conNome('fermo', m.bloccata ? 'rigida' : 'morbida', m.bloccata ? IC.ferma : IC.sciolta, m.bloccata) : numeroIn('grandezza', m.grandezza, '×', 'grandezza', 0.1)}
      ${conNome('caso', 'varia', IC.dado, m.caso)}
      ${linea ? conNome(`luogo:lungo:${m.id}`, m.rami ? 'cosa ci cresce' : 'fai crescere', IC.oggetto, !!m.rami) : ''}
      ${m.sede === 'regola' ? (mio && m.volte === 1 ? conNome('riunisci', 'riunisci', '<svg viewBox="0 0 24 24"><path d="M4 12h6M14 12h6M7 9l3 3-3 3M17 9l-3 3 3 3"/></svg>') : conNome('separa', 'da qui è un pezzo', '<svg viewBox="0 0 24 24"><path d="M3 18c3-6 5-8 8-8M14 9c4-1 6-3 7-6"/><circle cx="12.500" cy="9.500" r="2"/></svg>')) : ''}
      ${conNome('valori', 'altro', '<svg viewBox="0 0 24 24"><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>')}
    </div>`;
}

function pannelloRami(id: string): string {
  const m = mossa(id);
  if (!m) return '';
  const r = m.rami;
  const ogni = r && typeof r.quali === 'object' && !Array.isArray(r.quali) ? numero(r.quali.ogni) : 0;
  const quali = r && typeof r.quali === 'string' ? r.quali : '';
  const uno = ui.ramo !== null && r;
  return `<div class="riga testata" ${p('user-explicit', 'Punti di attacco lungo la linea: quanti, su quali, cosa, a caso o fisso (#4, #50, #57).')}><b>${uno ? `il numero ${ui.ramo}` : 'lungo la linea'}</b><span class="piano">${r ? `${r.quante} punti` : 'cosa cresce?'}</span><span class="molla"></span>${r ? tasto(uno ? 'ramo-via' : 'rami-togli', uno ? 'Togli questo' : 'Togli tutto quello che cresce qui', IC.togli) : ''}${tasto('luogo:', 'Chiudi', IC.chiudi)}</div>
    ${uno ? ambiti() : ''}
    ${vassoio('rami', r?.scelte ?? [], !!r, r?.modo === 'caso')}${modi('rami-modo', r?.scelte ?? [], r?.modo ?? 'caso')}
    ${
      r
        ? `<div class="riga scorri comandi" data-scorri="rami2">
        <div class="n fermo">${contatore('rami-quante', r.quante, 'punti')}<span>punti</span></div>
        <span class="q4 parole"><i>su quali</i>${[['tutte', 'tutti'], ['pari', 'i pari'], ['dispari', 'i dispari'], ['prima', 'il primo'], ['ultima', 'l\'ultimo']].map(([k, nome]) => parola(`rami-quali:${k}`, nome, quali === k)).join('')}${parola('rami-quali:3', 'uno ogni 3', ogni === 3)}</span>
        </div>
        <div class="riga scorri comandi" data-scorri="rami3">
        ${numeroIn('rami-angolo', r.angolo, '°', 'angolo dalla linea')}
        ${parola('rami-alterni', r.alterni ? 'di qua e di là' : 'da una parte', r.alterni)}
        ${numeroIn('rami-da', r.da, '%', 'comincia da')}${numeroIn('rami-a', r.a, '%', 'finisce a')}
        ${numeroIn('rami-grandezza', r.grandezza, '×', 'grandezza', 0.1)}</div>`
        : ''
    }`;
}

// --- 3 · Foglio ----------------------------------------------------------------------

export function pannelloFoglio(): string {
  const d = doc();
  const f = d.foglio;
  const pieni = Object.keys(d.oggetti).filter((n) => !eVuoto(d.oggetti[n]));
  if (pieni.length === 0) return `<div class="invito"><p>Il foglio è bianco: non c'è ancora niente da farci crescere.</p></div><div class="riga">${parola('fase:segno', 'Disegna un segno', true)}${formato()}</div>`;
  const c = ui.copia !== null ? F().copie.find((q) => q.k === ui.copia) : undefined;
  if (c) {
    const mano = f.copie[c.k];
    return `<div class="riga testata"><b>${esc(c.segno)}</b><span class="piano">${mano ? 'messo a mano' : 'deciso dalla regola'}</span><span class="molla"></span>${parola(`entra:${c.segno}`, 'apri')}${tasto('copia-via', 'Togli dal foglio', IC.togli)}${tasto('copia:', 'Chiudi', IC.chiudi)}</div>
      ${ambiti()}
      <div class="riga scorri comandi" data-scorri="copia">${numeroIn('copia-grandezza', mano?.grandezza ?? 1, '×', 'grandezza', 0.1)}${conNome('copia-dado', 'un altro tiro', IC.dado)}${mano ? conNome('copia-regola', 'ridallo alla regola', IC.annulla) : ''}</div>`;
  }
  const tolti = Object.values(f.copie).filter((q) => q.via).length;
  const insieme = f.insieme.filter((n) => pieni.includes(n));
  const scelti = insieme.length ? insieme : [d.aperto];
  return `<div class="riga prima" ${p('user-explicit', 'Quanti, da dove e quanto diversi: tutto a regola, tutto ritoccabile a mano (#94, #97).')}>${contatore('quante', f.quante, 'copie')}${cursore('diversi', 'diversi', f.diversi, 0, 1, 0.01, `${Math.round(f.diversi * 100)}%`)}${tasto('dado', 'Un altro tiro', IC.dado, 'blu')}</div>
    ${ui.tiri.length > 1 ? `<div class="riga scorri tiri" data-scorri="tiri">${ui.tiri.map((t) => `<button type="button" class="tiro ${t.seme === f.seme ? 'su' : ''}" data-fa="tiro:${t.seme}" aria-label="Torna a questo tiro">${t.svg}</button>`).join('')}</div>` : ''}
    <div class="riga scorri mieiRiga" data-scorri="insieme">${pieni.map((n) => `<div class="cosa ${scelti.includes(n) ? 'su' : ''}"><button type="button" data-fa="${esc(`insieme:${n}`)}" aria-pressed="${scelti.includes(n)}">${miniatura(n)}<span>${esc(n)}</span></button></div>`).join('')}</div>
    <div class="riga scorri" data-scorri="foglio">${formato()}${parola('scansa', f.siScansano ? 'le teste si scansano' : 'le teste si toccano', f.siScansano)}${parola('fascia', f.terra.alto > 0 ? 'nascono in una fascia' : 'nascono su una linea', f.terra.alto > 0)}${Object.keys(f.copie).length ? parola('rimetti', tolti ? `ridai tutto alla regola (${tolti} tolti)` : 'ridai tutto alla regola') : ''}</div>`;
}

export function formato(): string {
  const f = doc().foglio;
  const n = FOGLI.find((q) => (q.l === f.larghezza && q.a === f.altezza) || (q.a === f.larghezza && q.l === f.altezza));
  return parola('cassetto:foglio', `${n ? n.nome : 'su misura'} ${f.larghezza}×${f.altezza}`);
}

// --- 4 · Inchiostro -------------------------------------------------------------------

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
  return `<div class="riga scorri" data-scorri="gruppi">${GRUPPI_PENNE.map(([id, nome]) => parola(`gruppo:${id}`, nome, ui.gruppoPenne === id)).join('')}<span class="molla"></span>${parola('mostra', ui.mostra === 'foglio' ? 'sul foglio' : 'sul segno', false)}</div>
    <div class="riga scorri penne" data-scorri="penne" ${p('user-explicit', 'Le tue penne e le altre (#15, #17, #18, #20).')}>${penneDelGruppo(ui.gruppoPenne).map((id) => `<button type="button" class="penna ${i.penna === id ? 'su' : ''}" data-fa="penna:${id}" aria-pressed="${i.penna === id}"><span class="prova" data-penna="${id}">${campione(id)}</span><span>${nomePenna(id)}</span></button>`).join('')}</div>
    <div class="manopole">${davanti.map(manopola).join('')}</div>
    <div class="riga scorri" data-scorri="carta" ${p('user-explicit', 'La carta la scegli tu (#20).')}>${conNome('cassetto:penna', 'tutti i valori', '<svg viewBox="0 0 24 24"><path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>')}<span class="q4 parole"><i>carta</i>${CARTE.map(([id, nome]) => parola(`carta:${id}`, nome, i.carta === id)).join('')}</span><span class="q4"><i>tono</i>${TONI.map(([id, nome]) => `<button type="button" class="tono ${i.tono === id ? 'su' : ''}" data-fa="tono:${id}" title="${nome}" aria-label="carta ${nome}" style="background:${PAPER_SHEET_TONES[id as 'white'].hex}"></button>`).join('')}</span>${parola('nero', i.nero ? 'tutto nero' : 'colore della penna', !i.nero)}</div>`;
}

// --- 5 · Esporta ----------------------------------------------------------------------

export function pannelloEsporta(): string {
  const u = ui.uscita;
  const f = doc().foglio;
  const px = (mm: number): number => Math.round((mm / 25.4) * u.dpi);
  return `<div class="riga avvolgi"><span class="q4 parole"><i>cosa</i>${parola('mostra:foglio', 'tutto il foglio', ui.mostra === 'foglio')}${parola('mostra:segno', `solo ${doc().aperto}`, ui.mostra === 'segno')}</span></div>
    <div class="riga avvolgi"><span class="q4 parole"><i>in che forma</i>${parola('uscita:png', 'immagine PNG', u.tipo === 'png')}${parola('uscita:svg', 'SVG con la penna', u.tipo === 'svg')}${parola('uscita:linee', 'SVG linee pulite', u.tipo === 'linee')}</span></div>
    <div class="riga avvolgi">${u.tipo === 'png' ? `<span class="q4 parole"><i>finezza</i>${[150, 300, 600].map((n) => parola(`dpi:${n}`, `${n} dpi`, u.dpi === n)).join('')}</span>` : ''}${u.tipo !== 'linee' ? parola('con-carta', u.carta ? 'con la carta' : 'senza carta', u.carta) : ''}<span class="nota">${ui.mostra === 'foglio' ? `${f.larghezza}×${f.altezza} mm${u.tipo === 'png' ? `, ${px(f.larghezza)}×${px(f.altezza)} pixel` : ''}` : 'grande al vero'}</span></div>
    <div class="riga"><button type="button" class="grande" data-fa="scarica">Scarica</button>${parola('salva-file', 'Salva il lavoro come file')}</div>`;
}

// --- Cassetti --------------------------------------------------------------------------

export function cassettoAperto(): string {
  const d = doc();
  const testa = (t: string): string => `<div class="riga testata"><b>${t}</b><span class="molla"></span>${tasto('cassetto:', 'Chiudi', IC.chiudi)}</div>`;
  if (ui.cassetto === 'lavori') {
    const altri = memoria.elenco();
    return `${testa('I tuoi lavori')}<div class="riga">${parola('lavoro-nuovo', 'Foglio nuovo', true)}${parola('apri-file', 'Apri un file')}${parola('salva-file', 'Salva come file')}</div>
      <p class="nota">Si salva da solo a ogni mossa. Un foglio nuovo ritrova i tuoi pezzi.</p>
      <ul class="lavori">${altri.map((v) => `<li class="${v.id === d.id ? 'su' : ''}"><button type="button" data-fa="lavoro:${esc(v.id)}">${esc(v.nome)}<small>${quando(v.quando)}</small></button>${v.id === d.id ? '' : tasto(`lavoro-butta:${v.id}`, `Butta ${v.nome}`, IC.togli)}</li>`).join('')}</ul>
      <div class="riga"><button type="button" class="p ${ui.provenienza ? 'su' : ''}" data-fa="provenienza" data-testid="toggle-provenance-xray" aria-pressed="${ui.provenienza}">chi ha chiesto cosa</button></div>`;
  }
  if (ui.cassetto === 'foglio') {
    const f = d.foglio;
    return `${testa('Il foglio')}<div class="riga formati">${FOGLI.map((q) => parola(`formato:${q.nome}`, `${q.nome} · ${q.l}×${q.a}`, q.l === f.larghezza && q.a === f.altezza)).join('')}${parola('gira-foglio', 'gira')}</div><div class="riga">${numeroIn('foglio-l', f.larghezza, 'mm', 'larghezza')}${numeroIn('foglio-a', f.altezza, 'mm', 'altezza')}</div>`;
  }
  if (ui.cassetto === 'penna') {
    const i = d.inchiostro;
    const ha = VALORI_PENNA.filter((q) => PEN_PRESETS[i.penna][q.key] !== undefined);
    return `${testa(nomePenna(i.penna))}<div class="riga" ${p('user-explicit', 'Rompere le penne per renderle non naturali (#43).')}>${parola('rompi', i.rotta ? 'penna rotta: senza limiti' : 'rompi la penna', i.rotta)}${parola('penna-nuova', 'com\'era')}</div><div class="manopole lunghe">${ha.map((q) => manopola(q.key)).join('')}</div>`;
  }
  if (ui.cassetto === 'valori') {
    const id = ui.fase === 'oggetto' && ui.luogo?.tipo !== 'punta' ? ui.luogo?.id : ui.mossa;
    const m = mossa(id ?? null);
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

export { TESTE, miniaturaFoglio };
