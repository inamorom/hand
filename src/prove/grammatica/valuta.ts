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

/** Le linee già tracciate, messe in caselle larghe quanto la distanza da tenere. */
function grigliaDi(tratti: Tratto[], margine: number): Map<string, Punto[]> {
  const caselle = new Map<string, Punto[]>();
  for (const t of tratti) {
    for (const p of t.punti) {
      const k = `${Math.floor(p.x / margine)},${Math.floor(p.y / margine)}`;
      const c = caselle.get(k);
      if (c) c.push(p);
      else caselle.set(k, [p]);
    }
  }
  return caselle;
}

/**
 * Quanti millimetri delle linee nuove passano più vicino di `margine` alle
 * linee già tracciate. Un incrocio netto costa poco (due volte il margine),
 * due linee appiccicate o che si incrociano di striscio costano molto. Non si
 * conta il primo pezzetto di una linea legata: lì tocca per forza quella da cui parte.
 */
function vicinanza(nuovi: Tratto[], caselle: Map<string, Punto[]>, margine: number): number {
  let mm = 0;
  for (const t of nuovi) {
    const s = lunghezze(t.punti);
    const salta = t.legatoInizio ? margine * 2 : 0;
    for (let i = 1; i < t.punti.length; i++) {
      if (s[i] < salta) continue;
      const p = t.punti[i];
      const cx = Math.floor(p.x / margine);
      const cy = Math.floor(p.y / margine);
      let vicino = false;
      for (let dx = -1; dx <= 1 && !vicino; dx++) {
        for (let dy = -1; dy <= 1 && !vicino; dy++) {
          const c = caselle.get(`${cx + dx},${cy + dy}`);
          if (c) vicino = c.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < margine);
        }
      }
      if (vicino) mm += s[i] - s[i - 1];
    }
  }
  return mm;
}

/**
 * "Arriva a": cerca i due numeri che portano la fine della linea sul punto di
 * arrivo. Giunto liscio: lunghezza e gradi (la partenza non si tocca). Giunto
 * a spigolo, o linea senza piega: angolo del giunto e lunghezza. Si parte dai
 * valori che la regola avrebbe dato comunque, e si cambia il meno possibile.
 */
function faArrivare(
  giro: Giro,
  figlio: string,
  suoi: Ritocchi,
  continuita: Continuita,
  ctx: Contesto,
  arrivo: Punto,
  posa: (giraDi: number, in_piu: Ritocchi) => Risultato,
): Risultato {
  const def = giro.lib[figlio];
  if (!def || def.tipo !== 'linea') {
    giro.avvisi.push(`"Arriva a" per ora vale solo per le linee: «${figlio}» resta dove finisce.`);
    return posa(0, {});
  }
  const proprio = (tipo: 'allunga' | 'piega'): number => {
    const neutro = NEUTRO[tipo];
    const indirizzo = `passaggi/${tipo}/${neutro.parametro}`;
    const passo = def.passaggi?.find((q) => q.tipo === tipo) as unknown as Record<string, Num> | undefined;
    const v = indirizzo in suoi ? (suoi[indirizzo] as Num) : passo?.[neutro.parametro];
    return val(v, ctx, indirizzo, neutro.valore);
  };
  const conPiega = continuita === 'liscio' && (def.passaggi ?? []).some((q) => q.tipo === 'piega');
  const lung0 = proprio('allunga');
  // x[0] è sempre la lunghezza; x[1] i gradi della piega oppure i gradi di cui gira il giunto.
  let x: [number, number] = [lung0, conPiega ? proprio('piega') : 0];
  const prova = (v: [number, number]): Risultato =>
    conPiega
      ? posa(0, { 'passaggi/allunga/di': v[0], 'passaggi/piega/gradi': v[1] })
      : posa(v[1] * RAD, { 'passaggi/allunga/di': v[0] });
  const errore = (v: [number, number]): [number, number] => {
    const t = prova(v).aperture.find((a) => a.etichetta === 'fine');
    const fine = t?.pos ?? prova(v).tratti.at(-1)?.punti.at(-1) ?? arrivo;
    return [fine.x - arrivo.x, fine.y - arrivo.y];
  };
  let e = errore(x);
  for (let giro_ = 0; giro_ < 24 && Math.hypot(e[0], e[1]) > 0.02; giro_++) {
    const dL = Math.max(0.01, Math.abs(x[0]) * 0.01);
    const eL = errore([x[0] + dL, x[1]]);
    const eG = errore([x[0], x[1] + 1]);
    const a = (eL[0] - e[0]) / dL;
    const c = (eL[1] - e[1]) / dL;
    const b = eG[0] - e[0];
    const d = eG[1] - e[1];
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-9) break;
    let pL = (-e[0] * d + b * e[1]) / det;
    let pG = (-a * e[1] + c * e[0]) / det;
    // Passi corti: la linea deve restare parente di quella da cui si è partiti.
    const freno = Math.min(1, (0.25 * Math.max(0.3, Math.abs(x[0]))) / Math.max(1e-9, Math.abs(pL)), 30 / Math.max(1e-9, Math.abs(pG)));
    pL *= freno;
    pG *= freno;
    let passo = 1;
    let meglio = false;
    for (let k = 0; k < 5; k++) {
      const y: [number, number] = [Math.max(0.05, x[0] + pL * passo), x[1] + pG * passo];
      const ey = errore(y);
      if (Math.hypot(ey[0], ey[1]) < Math.hypot(e[0], e[1])) {
        x = y;
        e = ey;
        meglio = true;
        break;
      }
      passo /= 2;
    }
    if (!meglio) break;
  }
  if (Math.hypot(e[0], e[1]) > 0.3) {
    giro.avvisi.push(`«${figlio}» non arriva alla sua apertura: manca ${Math.hypot(e[0], e[1]).toFixed(1)} mm.`);
  }
  return prova(x);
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
    // "Arriva a": le aperture di arrivo, nell'ordine in cui stanno; `prossimo` è la prima non ancora raggiunta.
    const arrivi = regola.arrivaA
      ? fuori.aperture.filter(
          (a) => a.etichetta === regola.arrivaA!.etichetta && (!regola.arrivaA!.parte || a.parte === regola.arrivaA!.parte),
        )
      : [];
    let prossimo = 0;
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
        const primo = scegli(cosa, ctxR, 'cosa', null);
        if (primo === null) return;
        if (!giro.lib[primo]) {
          giro.avvisi.push(`La regola «${regola.nome}» sceglie «${primo}», che non è nella libreria.`);
          return;
        }
        // "Arriva a": salta le aperture già superate (quella da cui parto compresa) e prende la prossima.
        let arrivo: Punto | undefined;
        const entro = regola.arrivaA?.entroMm;
        if (regola.arrivaA) {
          const qui = arrivi.findIndex((a) => Math.hypot(a.pos.x - ap.pos.x, a.pos.y - ap.pos.y) < 0.01);
          if (qui >= 0) prossimo = Math.max(prossimo, qui + 1);
          if (prossimo >= arrivi.length) return;
          arrivo = arrivi[prossimo].pos;
          prossimo++;
        }
        // Un tentativo ritira tutti i dadi di questa copia: che cosa, come si attacca, i suoi numeri.
        const attacca = (tentativo: number): { sub: Risultato; stacco: boolean; continuita: Continuita } => {
          const ctxT: Contesto = { ...ctxR, tentativo };
          const scelto = scegli(cosa, ctxT, 'cosa', null);
          const figlio = scelto !== null && giro.lib[scelto] ? scelto : primo;
          // Precedenza: partenza generale → apertura del genitore → regola.
          const g: Giunto = { ...GIUNTO_DI_PARTENZA, ...(ap.giunto ?? {}), ...(regola.come ?? {}), ...comeRitoccato };
          const continuita = scegli(g.continuita, ctxT, 'giunto/continuita', 'liscio' as Continuita);
          const stacco = scegli(g.stacco, ctxT, 'giunto/stacco', false);
          const distanza = val(g.distanza, ctxT, 'giunto/distanza') * scala;
          // Un giunto liscio e senza stacco non ha angolo: la linea prosegue e basta.
          const angolo = continuita === 'spigolo' || stacco ? val(g.angolo, ctxT, 'giunto/angolo') * RAD : 0;
          const dir = g.rispettoA === 'foglio' ? angolo : ap.dir + angolo;
          const suoi: Ritocchi = {
            ...(regola.ritocchi ?? {}),
            ...cosaRitoccata,
            ...(regola.singoli?.[candidate.indexOf(ap) + 1] ?? {}),
          };
          const posa = (giraDi = 0, in_piu: Ritocchi = {}): Risultato =>
            istanzia(
              giro,
              figlio,
              {
                pos: { x: ap.pos.x + Math.cos(dir) * distanza, y: ap.pos.y + Math.sin(dir) * distanza },
                ang: dir + giraDi,
                continuita,
                capo: g.capo,
                legato: !stacco,
                scala,
              },
              ctxT,
              { ...suoi, ...in_piu },
              profondita + 1,
            );
          const sub = arrivo && entro === undefined ? faArrivare(giro, figlio, suoi, continuita, ctxT, arrivo, posa) : posa();
          return { sub, stacco, continuita };
        };
        let scelta = attacca(ctx.tentativo);
        const cerca = def.nonSiToccano ?? (arrivo && entro !== undefined ? { margineMm: 0 } : undefined);
        if (cerca) {
          // Due modi di misurare: l'ingombro delle parti con un'etichetta, oppure le linee una per una.
          const griglia = cerca.linee ? grigliaDi(fuori.tratti, cerca.margineMm) : null;
          // "Arriva a, entro N mm": quanto manca alla tappa oltre la tolleranza. Pesa il doppio.
          const lontano = (r: Risultato): number => {
            if (!arrivo || entro === undefined) return 0;
            const fine = r.aperture.filter((a) => a.etichetta === 'fine').at(-1)?.pos ?? r.tratti.at(-1)?.punti.at(-1);
            return fine ? 2 * Math.max(0, Math.hypot(fine.x - arrivo.x, fine.y - arrivo.y) - entro) : 0;
          };
          const costo = (r: Risultato): number =>
            (griglia ? vicinanza(r.tratti, griglia, cerca.margineMm) : 0) +
            (cerca.etichetta ? sovrapposizione(r.ingombri, fuori.ingombri, cerca.etichetta, cerca.margineMm) : 0) +
            lontano(r);
          const avvisiPrima = giro.avvisi.length;
          let avvisiScelti = giro.avvisi.splice(avvisiPrima);
          let meglio = costo(scelta.sub) + avvisiScelti.length * 1000;
          for (let t = 1; t < (cerca.tentativi ?? 24) && meglio > 0; t++) {
            const prova = attacca(ctx.tentativo + t);
            const suoiAvvisi = giro.avvisi.splice(avvisiPrima);
            const quanto = costo(prova.sub) + suoiAvvisi.length * 1000;
            if (quanto < meglio) {
              meglio = quanto;
              scelta = prova;
              avvisiScelti = suoiAvvisi;
            }
          }
          giro.avvisi.push(...avvisiScelti);
          if (meglio > 0 && cerca.etichetta && !cerca.linee) {
            giro.avvisi.push(`«${def.nome}»: una parte «${cerca.etichetta}» tocca ancora le altre (${meglio.toFixed(1)} mm).`);
          }
        }
        const { sub, stacco, continuita } = scelta;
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
