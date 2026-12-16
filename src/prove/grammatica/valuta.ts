/**
 * Dal disegno scritto con le cinque cose ai tratti sul foglio.
 *
 * Ordine di calcolo di una linea, sempre lo stesso: forma → passaggi in ordine
 * → grandezza e specchio → posa sul giunto → aperture. Poi le regole
 * dell'oggetto, nell'ordine in cui sono scritte.
 */

import {
  allunga,
  diLato,
  direzioneIn,
  formaDaPunti,
  lunghezze,
  piega,
  puntoIn,
  ruotaETrasla,
  tremolio,
} from './forma';
import type {
  AperturaPosata,
  Continuita,
  Giunto,
  Gruppo,
  Ingombro,
  Libreria,
  Linea,
  Num,
  Oggetto,
  Passaggio,
  Punto,
  Quali,
  Risultato,
  Ritocchi,
  Scelta,
  Tratto,
} from './tipi';
import { caso01, scegli, val, type Contesto } from './valore';

const RAD = Math.PI / 180;

/** Il giunto quando nessuno dice niente. */
export const GIUNTO_DI_PARTENZA: Giunto = {
  continuita: 'liscio',
  stacco: false,
  distanza: 0,
  angolo: 0,
  rispettoA: 'apertura',
  capo: 'inizio',
};

interface Posa {
  pos: Punto;
  ang: number;
  continuita: Continuita;
  capo: 'inizio' | 'fine';
  /** Attaccata senza stacco di penna. */
  legato: boolean;
  scala: number;
}

interface Giro {
  lib: Libreria;
  avvisi: string[];
}

const vuoto = (): Risultato => ({ tratti: [], aperture: [], giunti: [], ingombri: [], avvisi: [] });

function cerchio(punti: Punto[]): { centro: Punto; raggio: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of punti) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const centro = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  let raggio = 0;
  for (const p of punti) raggio = Math.max(raggio, Math.hypot(p.x - centro.x, p.y - centro.y));
  return { centro, raggio };
}

const NEUTRO: Record<string, { parametro: string; valore: number }> = {
  allunga: { parametro: 'di', valore: 1 },
  piega: { parametro: 'gradi', valore: 0 },
  'di-lato': { parametro: 'di', valore: 1 },
  tremolio: { parametro: 'mm', valore: 0 },
};

function valutaLinea(def: Linea, posa: Posa, ctx: Contesto, ritocchi: Ritocchi): Risultato {
  const leggi = <V>(indirizzo: string, proprio: V): V =>
    indirizzo in ritocchi ? (ritocchi[indirizzo] as unknown as V) : proprio;

  // 1. Forma
  let p = formaDaPunti(def.punti);

  // 2. Passaggi, nell'ordine scritto. Un ritocco può aggiungerne uno in fondo.
  const passaggi: Passaggio[] = [...(def.passaggi ?? [])];
  for (const indirizzo of Object.keys(ritocchi)) {
    const [sezione, tipo] = indirizzo.split('/');
    if (sezione !== 'passaggi' || !NEUTRO[tipo]) continue;
    if (!passaggi.some((q) => q.tipo === tipo)) {
      passaggi.push({ tipo, [NEUTRO[tipo].parametro]: NEUTRO[tipo].valore } as unknown as Passaggio);
    }
  }
  for (const passo of passaggi) {
    const neutro = NEUTRO[passo.tipo];
    const indirizzo = `passaggi/${passo.tipo}/${neutro.parametro}`;
    const proprio = (passo as unknown as Record<string, Num>)[neutro.parametro];
    const v = val(leggi(indirizzo, proprio), ctx, indirizzo, neutro.valore);
    if (passo.tipo === 'allunga') p = allunga(p, v);
    else if (passo.tipo === 'di-lato') p = diLato(p, v);
    else if (passo.tipo === 'piega') p = piega(p, v, passo.lungo);
    else if (passo.tipo === 'tremolio') {
      p = tremolio(p, v, passo.passoMm ?? 9, (i) => caso01(ctx, `passaggi/tremolio/onda/${i}`));
    }
  }

  // 3. Grandezza e specchio (variabili di ogni oggetto)
  const grandezza = val(leggi('oggetto/grandezza', def.grandezza), ctx, 'oggetto/grandezza', 1) * posa.scala;
  const specchiato = scegli(leggi('oggetto/specchiato', def.specchiato) as Scelta<boolean> | undefined, ctx, 'oggetto/specchiato', false);
  p = p.map((q) => ({ x: q.x * grandezza, y: q.y * grandezza * (specchiato ? -1 : 1) }));

  // 4. Posa sul giunto. "Liscio": la partenza segue la direzione del giunto.
  //    "Spigolo": l'asse del disegno segue la direzione, la linea fa l'angolo che ha.
  const alContrario = posa.capo === 'fine';
  if (alContrario) {
    const ultimo = p[p.length - 1];
    p = p.map((q) => ({ x: q.x - ultimo.x, y: q.y - ultimo.y })).reverse();
  }
  let s = lunghezze(p);
  const L0 = s[s.length - 1];
  const partenza = direzioneIn(p, s, 0, Math.min(1, L0 / 3));
  const giro0 = posa.continuita === 'liscio' ? posa.ang - partenza : posa.ang - (alContrario ? Math.PI : 0);
  p = ruotaETrasla(p, giro0, posa.pos.x, posa.pos.y);
  if (alContrario) p.reverse();
  s = lunghezze(p);
  const L = s[s.length - 1];

  const fuori = vuoto();
  const tratto: Tratto = {
    punti: p,
    linea: def.nome,
    percorso: ctx.percorso,
    spessore: def.spessore,
    legatoInizio: posa.legato && !alContrario,
    legatoFine: posa.legato && alContrario,
  };
  if (def.penna !== 'nessuna') fuori.tratti.push(tratto);

  // 5. Aperture: inizio e fine ci sono sempre (si possono spegnere), poi i gruppi.
  const gruppi: Gruppo[] = [];
  if (def.inizio !== false) gruppi.push({ etichetta: 'inizio', quante: 1, da: 0, a: 0, direzione: 180, ...(def.inizio ?? {}) });
  for (const g of def.aperture ?? []) gruppi.push(g);
  if (def.fine !== false) gruppi.push({ etichetta: 'fine', quante: 1, da: 100, a: 100, direzione: 0, ...(def.fine ?? {}) });

  for (const g of gruppi) {
    const base = `aperture/${g.etichetta}`;
    const n = Math.max(0, Math.round(val(leggi(`${base}/quante`, g.quante), ctx, `${base}/quante`, 0)));
    const da = (g.da ?? 0) / 100;
    const a = (g.a ?? 100) / 100;
    for (let k = 0; k < n; k++) {
      // La posizione si conta dentro la ripetizione più vicina: qui, il gruppo.
      const ctxK: Contesto = { ...ctx, percorso: `${ctx.percorso}/${base}/${k}`, pos: { k, n } };
      let u = n === 1 ? (da + a) / 2 : da + ((a - da) * k) / (n - 1);
      if (g.irregolarita && n > 1) {
        u += ((g.irregolarita / 100) * (a - da) * (caso01(ctxK, 'irregolarita') * 2 - 1)) / (n - 1);
      }
      u = Math.max(0, Math.min(1, u));
      const gradi = val(leggi(`${base}/direzione`, g.direzione), ctxK, `${base}/direzione`, 0);
      fuori.aperture.push({
        etichetta: g.etichetta,
        pos: puntoIn(p, s, u * L),
        dir: direzioneIn(p, s, u * L, Math.min(0.8, L / 3)) + gradi * RAD,
        k,
        n,
        capienza: g.attacchi ?? 1,
        usate: 0,
        giunto: g.giunto,
        parte: '',
        percorso: ctx.percorso,
        tratto: def.penna === 'nessuna' ? undefined : tratto,
        u,
      });
    }
  }

  if (def.etichette?.length && def.penna !== 'nessuna') {
    const c = cerchio(p);
    for (const etichetta of def.etichette) fuori.ingombri.push({ etichetta, ...c });
  }
  return fuori;
}

function filtra(aperture: AperturaPosata[], quali: Quali | undefined): AperturaPosata[] {
  if (!quali || quali === 'tutte') return aperture;
  if (quali === 'prima') return aperture.slice(0, 1);
  if (quali === 'ultima') return aperture.slice(-1);
  if (quali === 'interne') return aperture.slice(1, -1);
  if (Array.isArray(quali)) return aperture.filter((_, i) => quali.includes(i + 1));
  // Una ogni N a partire dalla numero k (si conta da 1).
  return aperture.filter((_, i) => i + 1 >= quali.da && (i + 1 - quali.da) % Math.max(1, quali.ogni) === 0);
}

function sovrapposizione(nuovi: Ingombro[], vecchi: Ingombro[], etichetta: string, margine: number): number {
  let somma = 0;
  for (const a of nuovi) {
    if (a.etichetta !== etichetta) continue;
    for (const b of vecchi) {
      if (b.etichetta !== etichetta) continue;
      const d = Math.hypot(a.centro.x - b.centro.x, a.centro.y - b.centro.y);
      somma += Math.max(0, a.raggio + b.raggio + margine - d);
    }
  }
  return somma;
}

function valutaOggetto(
  giro: Giro,
  def: Oggetto,
  posa: Posa,
  ctx: Contesto,
  ritocchi: Ritocchi,
  profondita: number,
): Risultato {
  const leggi = <V>(indirizzo: string, proprio: V): V =>
    indirizzo in ritocchi ? (ritocchi[indirizzo] as unknown as V) : proprio;
  const scala = posa.scala * val(leggi('oggetto/grandezza', def.grandezza), ctx, 'oggetto/grandezza', 1);
  const fuori = vuoto();

  const aggiungi = (sub: Risultato, parte: string): void => {
    for (const a of sub.aperture) a.parte = parte;
    fuori.tratti.push(...sub.tratti);
    fuori.aperture.push(...sub.aperture);
    fuori.giunti.push(...sub.giunti);
    fuori.ingombri.push(...sub.ingombri);
  };

  // Le parti. La prima porta l'attacco dell'oggetto intero.
  def.parti.forEach((parte, i) => {
    const c = Math.cos(posa.ang);
    const z = Math.sin(posa.ang);
    const x = (parte.x ?? 0) * scala;
    const y = (parte.y ?? 0) * scala;
    const suoi: Ritocchi = { ...(parte.ritocchi ?? {}) };
    const prefisso = `parte/${parte.id}/`;
    for (const [indirizzo, v] of Object.entries(ritocchi)) {
      if (indirizzo.startsWith(prefisso)) suoi[indirizzo.slice(prefisso.length)] = v;
    }
    const sub = istanzia(
      giro,
      parte.oggetto,
      {
        pos: { x: posa.pos.x + x * c - y * z, y: posa.pos.y + x * z + y * c },
        ang: posa.ang + (parte.angolo ?? 0) * RAD,
        continuita: i === 0 ? posa.continuita : 'spigolo',
        capo: i === 0 ? posa.capo : 'inizio',
        legato: i === 0 && posa.legato,
        scala,
      },
      { ...ctx, percorso: `${ctx.percorso}/${parte.id}` },
      suoi,
      profondita + 1,
    );
    aggiungi(sub, parte.id);
  });

  // Le regole, in ordine.
  for (const regola of def.regole) {
    const base = `regole/${regola.nome}`;
    const volte = Math.max(1, Math.round(val(leggi(`${base}/volte`, regola.volte), ctx, `${base}/volte`, 1)));
    // Ritocchi arrivati da fuori per questa regola: `regole/<nome>/come/<variabile>`
    // cambia il giunto, `regole/<nome>/cosa/<indirizzo>` arriva a ciò che la regola attacca.
    const comeRitoccato: Record<string, unknown> = {};
    const cosaRitoccata: Ritocchi = {};
    for (const [indirizzo, v] of Object.entries(ritocchi)) {
      if (indirizzo.startsWith(`${base}/come/`)) comeRitoccato[indirizzo.slice(base.length + 6)] = v;
      else if (indirizzo.startsWith(`${base}/cosa/`)) cosaRitoccata[indirizzo.slice(base.length + 6)] = v;
    }
    let sorgenti = fuori.aperture.filter((a) => !regola.dove.parte || a.parte === regola.dove.parte);
    for (let passo = 0; passo < volte; passo++) {
      // "Quali" conta le aperture con quell'etichetta, libere o no: il numero di
      // un'apertura non cambia quando un'altra regola ne occupa una.
      const libere = regola.dove.soloLibere ?? true;
      const candidate = sorgenti.filter((a) => !regola.dove.etichetta || a.etichetta === regola.dove.etichetta);
      const scelte = filtra(candidate, regola.dove.quali).filter((a) => !libere || a.usate < a.capienza);
      const nuove: AperturaPosata[] = [];
      scelte.forEach((ap, k) => {
        // Posizione: si conta dentro la ripetizione più vicina. In una catena è il
        // numero del passo; tra più sorelle è l'ordine; una regola che attacca una
        // cosa sola non è una ripetizione, e la posizione resta quella del genitore.
        const pos = volte > 1 ? { k: passo, n: volte } : scelte.length > 1 ? { k, n: scelte.length } : ctx.pos;
        const ctxR: Contesto = { ...ctx, percorso: `${ctx.percorso}/${regola.nome}.${passo}.${k}`, pos };
        // `regole/<nome>/scelta` cambia da fuori che cosa attacca la regola.
        const cosa = `${base}/scelta` in ritocchi ? (ritocchi[`${base}/scelta`] as Scelta<string | null>) : regola.cosa;
        const figlio = scegli(cosa, ctxR, 'cosa', null);
        if (figlio === null) return;
        if (!giro.lib[figlio]) {
          giro.avvisi.push(`La regola «${regola.nome}» sceglie «${figlio}», che non è nella libreria.`);
          return;
        }
        // Precedenza: partenza generale → apertura del genitore → regola.
        const g: Giunto = { ...GIUNTO_DI_PARTENZA, ...(ap.giunto ?? {}), ...(regola.come ?? {}), ...comeRitoccato };
        const continuita = scegli(g.continuita, ctxR, 'giunto/continuita', 'liscio' as Continuita);
        const stacco = scegli(g.stacco, ctxR, 'giunto/stacco', false);
        const distanza = val(g.distanza, ctxR, 'giunto/distanza') * scala;
        const angolo = val(g.angolo, ctxR, 'giunto/angolo') * RAD;
        const dir = g.rispettoA === 'foglio' ? angolo : ap.dir + angolo;
        const attacca = (tentativo: number): Risultato =>
          istanzia(
            giro,
            figlio,
            {
              pos: { x: ap.pos.x + Math.cos(dir) * distanza, y: ap.pos.y + Math.sin(dir) * distanza },
              ang: dir,
              continuita,
              capo: g.capo,
              legato: !stacco,
              scala,
            },
            { ...ctxR, tentativo },
            { ...(regola.ritocchi ?? {}), ...cosaRitoccata, ...(regola.singoli?.[candidate.indexOf(ap) + 1] ?? {}) },
            profondita + 1,
          );
        let sub = attacca(ctx.tentativo);
        const cerca = def.nonSiToccano;
        if (cerca) {
          let meglio = sovrapposizione(sub.ingombri, fuori.ingombri, cerca.etichetta, cerca.margineMm);
          for (let t = 1; t < (cerca.tentativi ?? 24) && meglio > 0; t++) {
            const prova = attacca(ctx.tentativo + t);
            const quanto = sovrapposizione(prova.ingombri, fuori.ingombri, cerca.etichetta, cerca.margineMm);
            if (quanto < meglio) {
              meglio = quanto;
              sub = prova;
            }
          }
          if (meglio > 0) giro.avvisi.push(`«${def.nome}»: una parte «${cerca.etichetta}» tocca ancora le altre (${meglio.toFixed(1)} mm).`);
        }
        ap.usate++;
        if (!stacco && ap.tratto) {
          if (ap.u >= 0.999) ap.tratto.legatoFine = true;
          if (ap.u <= 0.001) ap.tratto.legatoInizio = true;
        }
        fuori.giunti.push({ pos: ap.pos, stacco, continuita, regola: regola.nome });
        aggiungi(sub, regola.nome);
        nuove.push(...sub.aperture);
      });
      sorgenti = nuove;
      if (sorgenti.length === 0) break;
    }
  }

  if (def.etichette?.length && fuori.tratti.length > 0) {
    const c = cerchio(fuori.tratti.flatMap((t) => t.punti));
    for (const etichetta of def.etichette) fuori.ingombri.push({ etichetta, ...c });
  }
  return fuori;
}

/**
 * Specchiato vale per ogni oggetto: lo si calcola dritto, poi lo si ribalta
 * attorno alla direzione di attacco e lo si posa.
 */
function valutaOggettoSpecchiabile(
  giro: Giro,
  def: Oggetto,
  posa: Posa,
  ctx: Contesto,
  ritocchi: Ritocchi,
  profondita: number,
): Risultato {
  const proprio = 'oggetto/specchiato' in ritocchi ? (ritocchi['oggetto/specchiato'] as Scelta<boolean>) : def.specchiato;
  if (!scegli(proprio, ctx, 'oggetto/specchiato', false)) return valutaOggetto(giro, def, posa, ctx, ritocchi, profondita);
  const dritto = valutaOggetto(giro, def, { ...posa, pos: { x: 0, y: 0 }, ang: 0 }, ctx, ritocchi, profondita);
  const c = Math.cos(posa.ang);
  const z = Math.sin(posa.ang);
  const porta = (q: Punto): Punto => ({ x: posa.pos.x + q.x * c + q.y * z, y: posa.pos.y + q.x * z - q.y * c });
  for (const t of dritto.tratti) t.punti = t.punti.map(porta);
  for (const a of dritto.aperture) {
    a.pos = porta(a.pos);
    a.dir = posa.ang - a.dir;
  }
  for (const g of dritto.giunti) g.pos = porta(g.pos);
  for (const i of dritto.ingombri) i.centro = porta(i.centro);
  return dritto;
}

function istanzia(
  giro: Giro,
  id: string,
  posa: Posa,
  ctx: Contesto,
  ritocchi: Ritocchi,
  profondita: number,
): Risultato {
  const def = giro.lib[id];
  if (!def) {
    giro.avvisi.push(`«${id}» non è nella libreria.`);
    return vuoto();
  }
  if (profondita > 16) {
    giro.avvisi.push(`«${id}»: troppi oggetti uno dentro l'altro, mi fermo.`);
    return vuoto();
  }
  return def.tipo === 'linea'
    ? valutaLinea(def, posa, ctx, ritocchi)
    : valutaOggettoSpecchiabile(giro, def, posa, ctx, ritocchi, profondita);
}

/** Valuta un oggetto della libreria: stesso seme, stesso disegno. */
export function valuta(lib: Libreria, radice: string, seme = 'a'): Risultato {
  const giro: Giro = { lib, avvisi: [] };
  const fuori = istanzia(
    giro,
    radice,
    { pos: { x: 0, y: 0 }, ang: 0, continuita: 'spigolo', capo: 'inizio', legato: false, scala: 1 },
    { seme, percorso: radice, pos: { k: 0, n: 1 }, tentativo: 0 },
    {},
    0,
  );
  fuori.avvisi = giro.avvisi;
  return fuori;
}
