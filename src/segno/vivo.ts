/**
 * L'anteprima che varia di continuo: l'oggetto passa da un modo di venire al
 * successivo senza fermarsi. Le forme sono quelle che nascerebbero sulla tela
 * (stessi oggetti, stessi dadi); tra due forme le linee scivolano punto per punto.
 */

import type { Punto } from '../core/grammatica';
import type { SegnoCalcolato } from './calcolo';
import { inquadra, riquadro, type Riquadro, type Vista } from './vista';

interface Linea {
  id: string;
  punti: Punto[];
}

const DURATA = 1150;
const PUNTI = 44;

const linee = (s: SegnoCalcolato): Linea[] =>
  s.tratti.map((t) => {
    const n = Math.min(PUNTI, Math.max(2, t.punti.length));
    return { id: t.id, punti: Array.from({ length: PUNTI }, (_, i) => {
      const x = (i / (PUNTI - 1)) * (t.punti.length - 1);
      const a = Math.floor(x);
      const b = Math.min(t.punti.length - 1, a + 1);
      return n < 2 ? t.punti[0] : { x: t.punti[a].x + (t.punti[b].x - t.punti[a].x) * (x - a), y: t.punti[a].y + (t.punti[b].y - t.punti[a].y) * (x - a) };
    }) };
  });

export class Vivo {
  private i = 1;
  private da: Linea[] = [];
  private a: Linea[] = [];
  private chiave: unknown = null;
  private rifatta = 0;
  private manca = false;
  private inizio = 0;
  private quadro: Riquadro | null = null;
  private vista: Vista | null = null;
  private ultimo = 0;
  /** Quando la pagina e' ferma non si ridisegna niente. */
  private fatta = '';

  constructor(
    private readonly tela: HTMLCanvasElement,
    private readonly q: { chiave: () => unknown; forma: (i: number) => SegnoCalcolato; ferma: () => boolean; dita: () => boolean; colore: () => string },
  ) {
    const giro = (t: number): void => {
      requestAnimationFrame(giro);
      // Trenta volte al secondo bastano, e lasciano il tempo alle dita.
      if (t - this.ultimo < 32 || document.hidden || tela.clientWidth === 0) return;
      this.ultimo = t;
      this.passo(t);
    };
    requestAnimationFrame(giro);
  }

  private allarga(l: Linea[]): void {
    const r = riquadro(l.map((x) => x.punti));
    if (!r) return;
    const c = this.quadro;
    this.quadro = c ? { x0: Math.min(c.x0, r.x0), y0: Math.min(c.y0, r.y0), x1: Math.max(c.x1, r.x1), y1: Math.max(c.y1, r.y1) } : r;
  }

  private passo(t: number): void {
    const ferma = this.q.ferma();
    const k = this.q.chiave();
    if (k !== this.chiave && t - this.rifatta > (this.q.dita() ? 240 : 60)) {
      // Una forma per volta: sotto il dito conta di piu' la linea che si sta tirando.
      this.chiave = k;
      this.rifatta = t;
      this.quadro = null;
      this.da = this.a = linee(this.q.forma(this.i));
      this.manca = true;
      this.allarga(this.da);
      this.fatta = '';
    } else if (this.manca && !ferma && !this.q.dita()) {
      this.manca = false;
      this.a = linee(this.q.forma(this.i + 1));
      this.allarga(this.a);
      this.inizio = t;
    } else if (!ferma && t - this.inizio > DURATA) {
      this.inizio = t;
      this.i = (this.i % 24) + 1;
      this.da = this.a;
      this.a = linee(this.q.forma(this.i + 1));
      this.allarga(this.a);
    }
    if (ferma) this.inizio = t - DURATA / 2;
    this.disegna(Math.min(1, (t - this.inizio) / DURATA), ferma);
  }

  /** Un altro modo di venire, da fermi: si guarda uno per volta. */
  avanti(): void {
    this.i = (this.i % 24) + 1;
    this.da = this.a = linee(this.q.forma(this.i));
    this.fatta = '';
  }

  private disegna(u: number, ferma: boolean): void {
    const { tela } = this;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [w, h] = [tela.clientWidth, tela.clientHeight];
    const firma = `${w} ${h} ${ferma ? this.i : u}`;
    if (firma === this.fatta) return;
    this.fatta = firma;
    if (tela.width !== Math.round(w * dpr) || tela.height !== Math.round(h * dpr)) {
      tela.width = Math.round(w * dpr);
      tela.height = Math.round(h * dpr);
      this.vista = null;
    }
    const ctx = tela.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, tela.width, tela.height);
    if (!this.quadro) return;
    const meta = inquadra(this.quadro, w, h, Math.min(22, w * 0.1), 6);
    const v = this.vista;
    // L'inquadratura segue piano, senza scatti.
    this.vista = v ? { k: v.k + (meta.k - v.k) * 0.12, ox: v.ox + (meta.ox - v.ox) * 0.12, oy: v.oy + (meta.oy - v.oy) * 0.12 } : meta;
    const { k, ox, oy } = this.vista;
    ctx.setTransform(k * dpr, 0, 0, -k * dpr, ox * dpr, oy * dpr);
    ctx.lineWidth = 1.7 / k;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = this.q.colore();
    const e = (1 - Math.cos(Math.PI * u)) / 2;
    const altri = new Map(this.a.map((l) => [l.id, l]));
    ctx.beginPath();
    for (const l of this.da) {
      const m = altri.get(l.id);
      altri.delete(l.id);
      if (!m && e > 0.5) continue;
      l.punti.forEach((p, i) => {
        const q = m?.punti[i] ?? p;
        ctx[i ? 'lineTo' : 'moveTo'](p.x + (q.x - p.x) * e, p.y + (q.y - p.y) * e);
      });
    }
    if (e > 0.5) for (const l of altri.values()) l.punti.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    ctx.stroke();
  }
}
