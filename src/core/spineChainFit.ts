/**
 * Redrawing a line as graphs, without changing it.
 *
 * Two moves of the spine page promise "the same curve, in another form":
 * switching the graph that drives a link (angle, curvature, its rate, its
 * acceleration) and unlocking a curve made by another method into the free
 * graph. Both used a fit with seven knots at most, rounded and clamped values
 * and no check on the drawing: the line could move by centimetres.
 *
 * Here the check is on the drawing. Knots are added where the graph is
 * furthest from the line, and after every knot the chain is generated and
 * compared with the line, in millimetres, until the two coincide within the
 * tolerance (0.3 mm by default). Nothing is rounded. A line longer than one
 * link can be is cut in several links. The result always says how far it
 * ended up, so the caller can tell instead of hiding it.
 */
import type { EnvelopeKnot } from './envelopes';
import { compileSpineGraph, evalCompiledSpineGraph, type SpineTelemetryPoint } from './spineRules';
import {
  generateDerivativeChainSpine,
  type DerivativeChainParams,
  type DerivativeDriveOrder,
  type SpineChainLink,
} from './spineChains';

const RAD_TO_DEG = 180 / Math.PI;
const RAD_MM_TO_DEG_PER_CM = RAD_TO_DEG * 10;
const RAD_MM2_TO_DEG_PER_CM2 = RAD_TO_DEG * 100;
const RAD_MM3_TO_DEG_PER_CM3 = RAD_TO_DEG * 1000;

/** How close, in mm, a redrawn line has to stay to be called the same line. */
export const DEFAULT_FIT_TOLERANCE_MM = 0.3;
/** Most knots one graph gets before the fit gives up and says how far it is. */
export const DEFAULT_FIT_MAX_KNOTS = 48;
/** Longest link the chain accepts (`generateDerivativeChainSpine` clamps `lengthMm` to 5..240). */
export const MAX_CHAIN_LINK_MM = 240;
/** Most links a chain holds. */
export const MAX_CHAIN_LINKS = 6;

export interface SpineFitOptions {
  /** Largest distance allowed between the line and its redrawing, in mm (default 0.3). */
  toleranceMm?: number;
  /** Most knots per graph (default 48). */
  maxKnots?: number;
}

export interface SpineFitResult {
  /** The chain that redraws the line. */
  params: DerivativeChainParams;
  /** Largest distance between the line and its redrawing, in mm, measured point by point along the length. */
  errorMm: number;
  /** `errorMm <= toleranceMm`. */
  withinTolerance: boolean;
}

interface Sample {
  s: number;
  x: number;
  y: number;
  theta: number;
  kappa: number;
  dkappa: number;
}

function wrap(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r < -Math.PI) r += 2 * Math.PI;
  return r;
}

/**
 * The points of a line as the fit reads them. The length is measured on the drawing (from
 * point to point), not taken from the method that made the line: some methods count a
 * length a little different from the one they draw. Direction, curvature and its rate are
 * the method's own when they agree with the drawing, and are measured on the drawing when
 * they do not (otherwise no graph could redraw that line).
 */
function toSamples(points: readonly SpineTelemetryPoint[]): Sample[] {
  const out: Sample[] = [];
  let theta = 0;
  let s = 0;
  let disagrees = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    theta = i === 0 ? p.thetaRad : theta + wrap(p.thetaRad - points[i - 1].thetaRad);
    if (i > 0) {
      const dx = p.x - points[i - 1].x;
      const dy = p.y - points[i - 1].y;
      const step = Math.hypot(dx, dy);
      // Two points in the same place (a corner inside the line): keep the later state.
      if (step < 1e-9) {
        out[out.length - 1] = { s, x: p.x, y: p.y, theta, kappa: p.kappa, dkappa: p.dkappaDs };
        continue;
      }
      s += step;
      const mid = points[i - 1].thetaRad + 0.5 * wrap(p.thetaRad - points[i - 1].thetaRad);
      disagrees = Math.max(disagrees, Math.abs(wrap(Math.atan2(dy, dx) - mid)));
    }
    out.push({ s, x: p.x, y: p.y, theta, kappa: p.kappa, dkappa: p.dkappaDs });
  }
  if (out.length < 3) return out;
  // More than a fifth of a degree between where the line goes and where it says it goes:
  // read everything on the drawing. Otherwise keep the direction, and check the same way
  // that the curvature adds up to the direction, and its rate to the curvature.
  const FIFTH_OF_A_DEGREE = 0.2 * (Math.PI / 180);
  if (disagrees > FIFTH_OF_A_DEGREE) {
    measureOnTheDrawing(out, 'direction');
  } else if (drift(out, (p) => p.theta, (p) => p.kappa) > FIFTH_OF_A_DEGREE) {
    measureOnTheDrawing(out, 'curvature');
  } else {
    const turning = out.reduce((m, p) => Math.max(m, Math.abs(p.kappa)), 0);
    if (drift(out, (p) => p.kappa, (p) => p.dkappa) > Math.max(1e-4, 0.02 * turning)) measureOnTheDrawing(out, 'rate');
  }
  return out;
}

/** How far a quantity ends up from the running sum of what is said to be its rate of change. */
function drift(samples: readonly Sample[], quantity: (p: Sample) => number, rate: (p: Sample) => number): number {
  let sum = quantity(samples[0]);
  let worst = 0;
  for (let i = 1; i < samples.length; i++) {
    sum += 0.5 * (rate(samples[i - 1]) + rate(samples[i])) * (samples[i].s - samples[i - 1].s);
    worst = Math.max(worst, Math.abs(quantity(samples[i]) - sum));
  }
  return worst;
}

/** Direction, curvature and its rate measured on the points, each from the one before, starting at `from`. */
function measureOnTheDrawing(samples: Sample[], from: 'direction' | 'curvature' | 'rate'): void {
  const n = samples.length;
  const rate = (get: (p: Sample) => number, i: number): number => {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(n - 1, i + 1)];
    return b.s - a.s > 1e-9 ? (get(b) - get(a)) / (b.s - a.s) : 0;
  };
  let theta = 0;
  for (let i = 0; from === 'direction' && i < n; i++) {
    const a = samples[Math.max(0, i - 1)];
    const b = samples[Math.min(n - 1, i + 1)];
    const direction = Math.atan2(b.y - a.y, b.x - a.x);
    theta = i === 0 ? direction : theta + wrap(direction - theta);
    samples[i].theta = theta;
  }
  // The first and the last direction come from one step only: carry the turning on to them.
  if (from === 'direction' && n >= 4) {
    samples[0].theta = samples[1].theta - (samples[2].theta - samples[1].theta) * ((samples[1].s - samples[0].s) / Math.max(1e-9, samples[2].s - samples[1].s));
    samples[n - 1].theta = samples[n - 2].theta + (samples[n - 2].theta - samples[n - 3].theta) * ((samples[n - 1].s - samples[n - 2].s) / Math.max(1e-9, samples[n - 2].s - samples[n - 3].s));
  }
  if (from !== 'rate') {
    const kappa = samples.map((_, i) => rate((p) => p.theta, i));
    samples.forEach((p, i) => (p.kappa = kappa[i]));
  }
  const dkappa = samples.map((_, i) => rate((p) => p.kappa, i));
  samples.forEach((p, i) => (p.dkappa = dkappa[i]));
}

/** The place of a line at a given length, straight between two points. */
function placeAt(samples: readonly Sample[], s: number, from = 0): { x: number; y: number; index: number } {
  let i = Math.max(0, Math.min(from, samples.length - 2));
  while (i < samples.length - 2 && samples[i + 1].s < s) i++;
  const a = samples[i];
  const b = samples[i + 1];
  const t = b.s - a.s > 1e-12 ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, index: i };
}

/**
 * Largest distance, in mm, between two lines walked together from their starts:
 * the point at the same length on each. The longer one counts to its end, so a
 * line that came out shorter or longer is far, not close.
 */
export function spineDeviationMm(
  line: readonly SpineTelemetryPoint[],
  redrawn: readonly SpineTelemetryPoint[],
): number {
  if (line.length < 2 || redrawn.length < 2) return Infinity;
  return deviationOfSamples(toSamples(line), toSamples(redrawn));
}

function deviationOfSamples(a: readonly Sample[], b: readonly Sample[]): number {
  if (a.length < 2 || b.length < 2) return Infinity;
  const lengthA = a[a.length - 1].s;
  const lengthB = b[b.length - 1].s;
  const ox = a[0].x - b[0].x;
  const oy = a[0].y - b[0].y;
  let worst = Math.abs(lengthA - lengthB);
  let from = 0;
  for (const p of a) {
    const q = placeAt(b, Math.min(p.s, lengthB), from);
    from = q.index;
    worst = Math.max(worst, Math.hypot(p.x - (q.x + ox), p.y - (q.y + oy)));
  }
  return worst;
}

/**
 * What the graph of a link has to say along a stretch, in the units the chain reads, and
 * how fast it changes per mm where the line itself knows it (the slope of an angle graph is
 * the curvature, the slope of a curvature graph is its rate).
 */
function signalOf(samples: readonly Sample[], order: DerivativeDriveOrder): { values: number[]; perMm: number[] | null } {
  if (order === 'angle') {
    return { values: samples.map((p) => (p.theta - samples[0].theta) * RAD_TO_DEG), perMm: samples.map((p) => p.kappa * RAD_TO_DEG) };
  }
  if (order === 'curvature') {
    return { values: samples.map((p) => p.kappa * RAD_MM_TO_DEG_PER_CM), perMm: samples.map((p) => p.dkappa * RAD_MM_TO_DEG_PER_CM) };
  }
  if (order === 'curvature-rate') return { values: samples.map((p) => p.dkappa * RAD_MM2_TO_DEG_PER_CM2), perMm: null };
  // Acceleration of curvature: how fast the rate changes, from one point to the next.
  return {
    values: samples.map((_, i) => {
      const a = samples[Math.max(0, i - 1)];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const ds = b.s - a.s;
      return ds > 1e-9 ? ((b.dkappa - a.dkappa) / ds) * RAD_MM3_TO_DEG_PER_CM3 : 0;
    }),
    perMm: null,
  };
}

/** How the knots of a redrawn graph are written. */
type KnotStyle = 'smooth' | 'tangent' | 'straight';

/** How fast the signal changes at every point, per unit of `u`: the slope a knot with a tangent carries. */
function slopesOf(us: readonly number[], values: readonly number[]): number[] {
  return values.map((_, i) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(values.length - 1, i + 1);
    const du = us[b] - us[a];
    return du > 1e-9 ? (values[b] - values[a]) / du : 0;
  });
}

function knotsAt(
  indices: readonly number[],
  us: readonly number[],
  values: readonly number[],
  slopes: readonly number[],
  style: KnotStyle,
): EnvelopeKnot[] {
  return indices.map((i) => {
    if (style === 'smooth') return { u: us[i], v: values[i], continuity: 'C2' as const, spanMode: 'auto' as const };
    if (style === 'straight') return { u: us[i], v: values[i], continuity: 'C0' as const, spanMode: 'linear' as const };
    return { u: us[i], v: values[i], continuity: 'C1' as const, spanMode: 'auto' as const, slope: slopes[i], outSlope: slopes[i] };
  });
}

/** Where the graph through the chosen knots is furthest from the signal, and by how much. */
function furthest(
  knots: EnvelopeKnot[],
  us: readonly number[],
  values: readonly number[],
  taken: ReadonlySet<number>,
): { index: number; gap: number } {
  const compiled = compileSpineGraph(knots);
  let index = -1;
  let gap = 0;
  for (let i = 0; i < us.length; i++) {
    if (taken.has(i)) continue;
    const d = Math.abs(evalCompiledSpineGraph(compiled, us[i], 0).value - values[i]);
    if (d > gap) {
      gap = d;
      index = i;
    }
  }
  return { index, gap };
}

/**
 * The knots of one graph, added one at a time where the graph is furthest from the signal,
 * until the drawing coincides (`errorOf`, in mm) or the knots run out. Tried three ways:
 * smooth knots (the fewest, when the line is smooth), knots with their tangent (the graph
 * also leaves and arrives with the right slope, which a smooth graph cannot: it ends flat
 * in curvature), straight spans (no ringing, when the signal jumps). Returns the closest.
 */
function fitGraph(
  us: readonly number[],
  values: readonly number[],
  knownSlopes: readonly number[] | null,
  maxKnots: number,
  toleranceMm: number,
  errorOf: (knots: EnvelopeKnot[]) => number,
): { knots: EnvelopeKnot[]; errorMm: number } {
  let best: { knots: EnvelopeKnot[]; errorMm: number } | null = null;
  const slopes = knownSlopes ?? slopesOf(us, values);
  const range = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (const style of ['smooth', 'tangent', 'straight'] as const) {
    const chosen = [0, us.length - 1];
    const taken = new Set(chosen);
    let atTheEnd = true;
    for (;;) {
      const knots = knotsAt(chosen, us, values, slopes, style);
      const errorMm = errorOf(knots);
      if (!best || errorMm < best.errorMm) best = { knots, errorMm };
      if (errorMm <= toleranceMm || chosen.length >= maxKnots) break;
      const far = furthest(knots, us, values, taken);
      let next = far.index;
      if (next < 0 || far.gap <= 1e-6 * Math.max(1, range)) {
        // The graph already passes through the line everywhere and the drawing is still off:
        // what is missing is how the graph leaves and arrives. Halve the last span, then the first.
        const [a, b] = atTheEnd ? [chosen[chosen.length - 2], chosen[chosen.length - 1]] : [chosen[0], chosen[1]];
        atTheEnd = !atTheEnd;
        next = Math.floor((a + b) / 2);
        if (taken.has(next) || style !== 'tangent') break;
      }
      taken.add(next);
      chosen.push(next);
      chosen.sort((a, b) => a - b);
    }
    if (best.errorMm <= toleranceMm) break;
  }
  return best!;
}

/** The points of one link of a chain result. */
function pointsOfLink(telemetry: readonly SpineTelemetryPoint[], linkIndex: number): SpineTelemetryPoint[] {
  return telemetry.filter((p) => (p.linkIndex ?? 0) === linkIndex);
}

/**
 * A line, whatever made it, redrawn as links of the graph chain (list 86).
 *
 * The line is cut in as few links as its length asks (240 mm each at most, six links at
 * most); every link gets the graph of `order` with as many knots as it takes to stay within
 * the tolerance. The chain starts in the direction of the line, and with its curvature
 * where the graph does not carry it.
 */
export function fitChainToLine(
  line: readonly SpineTelemetryPoint[],
  order: DerivativeDriveOrder,
  name: { id: string; label: string },
  options: SpineFitOptions = {},
): SpineFitResult {
  const toleranceMm = options.toleranceMm ?? DEFAULT_FIT_TOLERANCE_MM;
  const maxKnots = Math.max(2, Math.round(options.maxKnots ?? DEFAULT_FIT_MAX_KNOTS));
  const samples = toSamples(line);
  const total = samples.length > 1 ? samples[samples.length - 1].s : 0;
  const count = Math.max(1, Math.min(MAX_CHAIN_LINKS, Math.ceil(total / MAX_CHAIN_LINK_MM - 1e-9)));
  const links: SpineChainLink[] = [];
  const params: DerivativeChainParams = { startAngleDeg: (samples[0]?.theta ?? 0) * RAD_TO_DEG, links };

  // The pieces are cut at points of the line, so two pieces share the point where they meet.
  const cuts: number[] = [0];
  for (let n = 1; n < count; n++) {
    const at = (total * n) / count;
    let i = cuts[cuts.length - 1];
    while (i < samples.length - 1 && samples[i].s < at) i++;
    cuts.push(i);
  }
  cuts.push(samples.length - 1);

  for (let n = 0; n < count; n++) {
    const part = samples.slice(cuts[n], cuts[n + 1] + 1);
    if (part.length < 2) continue;
    const to = part[part.length - 1].s;
    const length = part[part.length - 1].s - part[0].s;
    const us = part.map((p) => (p.s - part[0].s) / Math.max(1e-9, length));
    us[us.length - 1] = 1;
    const signal = signalOf(part, order);
    const link: SpineChainLink = {
      id: count > 1 ? `${name.id}-${n + 1}` : name.id,
      label: count > 1 ? `${name.label} ${n + 1}` : name.label,
      lengthMm: length,
      driveOrder: order,
      scale: 1,
      knots: [],
      // The pieces of one line follow each other in direction; what the graph does not carry
      // is given as a start value, so a piece never bends to meet the one before.
      joinContinuity: 'G1',
      anchorGraphToJoin: order === 'angle',
      joinBlendMm: 0,
    };
    if (order === 'curvature-rate' || order === 'curvature-accel') {
      link.startKappaDegPerCm = part[0].kappa * RAD_MM_TO_DEG_PER_CM;
      if (n > 0) link.startKappaOverrideDegPerCm = link.startKappaDegPerCm;
    }
    if (order === 'curvature-accel') {
      link.startKappaRateDegPerCm2 = part[0].dkappa * RAD_MM2_TO_DEG_PER_CM2;
      if (n > 0) link.startKappaRateOverrideDegPerCm2 = link.startKappaRateDegPerCm2;
    }
    links.push(link);
    const upTo = samples.slice(0, cuts[n + 1] + 1);
    const endTheta = part[part.length - 1].theta;
    const fitted = fitGraph(us, signal.values, signal.perMm?.map((v) => v * length) ?? null, maxKnots, toleranceMm, (knots) => {
      link.knots = knots;
      const drawn = toSamples(generateDerivativeChainSpine(params).telemetry);
      // A piece that ends a little off in direction throws everything after it off by that
      // angle times what is left of the line: count it now, where it can still be corrected.
      const offAtTheEnd = Math.abs(wrap(drawn[drawn.length - 1].theta - endTheta)) * (total - to);
      return deviationOfSamples(upTo, drawn) + offAtTheEnd;
    });
    link.knots = fitted.knots;
  }

  const errorMm = links.length > 0 ? deviationOfSamples(samples, toSamples(generateDerivativeChainSpine(params).telemetry)) : Infinity;
  return { params, errorMm, withinTolerance: errorMm <= toleranceMm };
}

/**
 * One link of a chain driven by another graph, drawing the same line (list 85).
 *
 * The chain is not touched: the answer is a copy where the link `linkIndex` has the new
 * `order`, the knots that redraw it and the start values the new graph does not carry.
 * The distance is measured on the whole chain, so what comes after the link counts too.
 */
export function refitChainLink(
  chain: DerivativeChainParams,
  linkIndex: number,
  order: DerivativeDriveOrder,
  options: SpineFitOptions = {},
): SpineFitResult {
  const toleranceMm = options.toleranceMm ?? DEFAULT_FIT_TOLERANCE_MM;
  const maxKnots = Math.max(2, Math.round(options.maxKnots ?? DEFAULT_FIT_MAX_KNOTS));
  const before = generateDerivativeChainSpine(chain);
  const params: DerivativeChainParams = {
    startAngleDeg: chain.startAngleDeg,
    links: chain.links.map((l) => ({ ...l, knots: l.knots.map((k) => ({ ...k })) })),
  };
  const link = params.links[linkIndex];
  const part = link ? toSamples(pointsOfLink(before.telemetry, linkIndex)) : [];
  if (!link || part.length < 2) return { params, errorMm: Infinity, withinTolerance: false };

  const length = part[part.length - 1].s;
  const us = part.map((p) => p.s / Math.max(1e-9, length));
  us[us.length - 1] = 1;
  const signal = signalOf(part, order);
  const values = signal.values;
  const boundary = before.linkBoundaries.find((b) => b.linkIndex === linkIndex);
  // The direction the link is entered with: its graph of angle is read from there.
  const turnAtCorner = linkIndex > 0 && link.joinContinuity === 'G0' ? ((link.cornerTurnDeg ?? 0) * Math.PI) / 180 : 0;
  const thetaIn = linkIndex === 0 ? (chain.startAngleDeg * Math.PI) / 180 : (boundary?.prevThetaRad ?? part[0].theta) + turnAtCorner;

  link.driveOrder = order;
  link.scale = 1;
  const kappaIn = part[0].kappa * RAD_MM_TO_DEG_PER_CM;
  const rateIn = part[0].dkappa * RAD_MM2_TO_DEG_PER_CM2;
  if (order === 'curvature-rate' || order === 'curvature-accel') link.startKappaDegPerCm = kappaIn;
  if (order === 'curvature-accel') link.startKappaRateDegPerCm2 = rateIn;
  const asItWas = { anchor: link.anchorGraphToJoin, kappa: link.startKappaOverrideDegPerCm, rate: link.startKappaRateOverrideDegPerCm2 };

  // First the link keeps its way of following the one before (so later changes there still
  // carry over). Only if the line cannot be redrawn like that, the graph is read as drawn,
  // with the start values of the line written in.
  let fitted: { knots: EnvelopeKnot[]; errorMm: number } | null = null;
  let freeFromJoin = false;
  for (const free of linkIndex > 0 ? [false, true] : [false]) {
    if (free) {
      link.anchorGraphToJoin = false;
      if (order === 'curvature-rate' || order === 'curvature-accel') link.startKappaOverrideDegPerCm = kappaIn;
      if (order === 'curvature-accel') link.startKappaRateOverrideDegPerCm2 = rateIn;
    } else if (linkIndex === 0) {
      delete link.startKappaOverrideDegPerCm;
      delete link.startKappaRateOverrideDegPerCm2;
    }
    const anchored =
      linkIndex > 0 &&
      (link.anchorGraphToJoin ?? (link.joinContinuity === 'G2' || link.joinContinuity === 'G3' || link.joinContinuity === 'G1'));
    // An anchored graph of angle is read from its own first value; a free one from the direction of entry.
    const forGraph = order === 'angle' && !anchored ? values.map((v) => v + wrap(part[0].theta - thetaIn) * RAD_TO_DEG) : values;
    const attempt = fitGraph(us, forGraph, signal.perMm?.map((v) => v * length) ?? null, maxKnots, toleranceMm, (knots) => {
      link.knots = knots;
      return spineDeviationMm(before.telemetry, generateDerivativeChainSpine(params).telemetry);
    });
    if (!fitted || attempt.errorMm < fitted.errorMm) {
      fitted = attempt;
      freeFromJoin = free;
    }
    if (fitted.errorMm <= toleranceMm) break;
  }
  if (!fitted) return { params, errorMm: Infinity, withinTolerance: false };
  if (!freeFromJoin && linkIndex > 0) {
    link.anchorGraphToJoin = asItWas.anchor;
    if (asItWas.kappa === undefined) delete link.startKappaOverrideDegPerCm;
    else link.startKappaOverrideDegPerCm = asItWas.kappa;
    if (asItWas.rate === undefined) delete link.startKappaRateOverrideDegPerCm2;
    else link.startKappaRateOverrideDegPerCm2 = asItWas.rate;
  }
  link.knots = fitted.knots;
  return { params, errorMm: fitted.errorMm, withinTolerance: fitted.errorMm <= toleranceMm };
}

export interface UnlockedLine extends SpineFitResult {
  /** The graph the new links are driven by: the one asked for, or the one that keeps the line. */
  order: DerivativeDriveOrder;
  /** Index, in `params.links`, of the first link that redraws the line. */
  firstNewLink: number;
  /** `true` when the line was added after links that were already there. */
  appended: boolean;
}

/** The start of the id of every link unlocked from one method: unlocking again replaces them. */
export function unlockedLinkPrefix(sourceId: string): string {
  return `unlocked-${sourceId}-`;
}

/**
 * A line made by another method, put into the free graph chain (list 86).
 *
 * - The graph asked for is used when it keeps the line within the tolerance; if not, the
 *   curvature graph is tried, then the angle graph, which follows the drawing most closely.
 * - `own` is the chain the artist already built there, or `null` when what is there is only
 *   an example. The line is added after it, following its direction, instead of taking its
 *   place: so pieces made by different methods can be chained. Links unlocked earlier from
 *   the same method, at the end of the chain, are replaced (unlock, go back, adjust, unlock
 *   again does not pile up copies).
 * - Only when the chain has no room left (six links) the line takes the place of the chain.
 */
export function unlockLineIntoChain(
  line: readonly SpineTelemetryPoint[],
  preferred: DerivativeDriveOrder,
  source: { id: string; label: string },
  own: DerivativeChainParams | null,
  unique: string,
  options: SpineFitOptions = {},
): UnlockedLine {
  const prefix = unlockedLinkPrefix(source.id);
  const name = { id: `${prefix}${unique}`, label: source.label };
  const orders: DerivativeDriveOrder[] = [preferred];
  for (const o of ['curvature', 'angle'] as const) if (!orders.includes(o)) orders.push(o);
  let best: (SpineFitResult & { order: DerivativeDriveOrder }) | null = null;
  for (const order of orders) {
    const fit = fitChainToLine(line, order, name, options);
    if (!best || fit.errorMm < best.errorMm) best = { ...fit, order };
    if (fit.withinTolerance) {
      best = { ...fit, order };
      break;
    }
  }
  const fit = best!;

  const kept = own ? own.links.filter((_, i) => !own.links.slice(i).every((l) => l.id.startsWith(prefix))) : [];
  if (!own || kept.length === 0 || kept.length + fit.params.links.length > MAX_CHAIN_LINKS) {
    return { ...fit, firstNewLink: 0, appended: false };
  }
  const first = fit.params.links[0];
  // After other links the piece follows their direction and keeps its own shape: what its
  // graph does not carry is written as its own start value, not taken from the link before.
  const joined: SpineChainLink = {
    ...first,
    joinContinuity: 'G1',
    anchorGraphToJoin: fit.order === 'angle',
    ...(first.startKappaDegPerCm !== undefined ? { startKappaOverrideDegPerCm: first.startKappaDegPerCm } : {}),
    ...(first.startKappaRateDegPerCm2 !== undefined ? { startKappaRateOverrideDegPerCm2: first.startKappaRateDegPerCm2 } : {}),
  };
  return {
    params: {
      startAngleDeg: own.startAngleDeg,
      links: [...kept.map((l) => ({ ...l, knots: l.knots.map((k) => ({ ...k })) })), joined, ...fit.params.links.slice(1)],
    },
    errorMm: fit.errorMm,
    withinTolerance: fit.withinTolerance,
    order: fit.order,
    firstNewLink: kept.length,
    appended: true,
  };
}
