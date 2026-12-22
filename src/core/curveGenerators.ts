/**
 * Extensible Curve Generator Engine & Safe Sandboxed Math Expression Compiler.
 *
 * Unifies 8 mathematical curve families into the canonical `inamorom/hand`
 * representation (`CubicBezier[]` + arc-length `SpineSample[]` + `SocketFrame`s)
 * in right-handed y-up millimeter space (`+x` right, `+y` up).
 */

import type {
  Continuity,
  CubicBezier,
  SocketFrame,
  SpineSample,
  Vec2,
} from './types';
import {
  addVec,
  buildSpineArcLut,
  distVec,
  dotVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  fitHobbySpline,
  lenVec,
  lerpVec,
  normVec,
  rotVec,
  sampleSpineByArcLength,
  scaleVec,
  spineArcLength,
  subVec,
} from './geometry';
import { createSocket } from './socket';
import { fbm2D, hashSeed } from './prng';

// ---------------------------------------------------------------------------
// Shared Parameter Schema & Result Contracts
// ---------------------------------------------------------------------------

export type CurveParamType =
  | 'number'
  | 'range'
  | 'select'
  | 'boolean'
  | 'string'
  | 'expr';

export interface CurveParamOption {
  value: string;
  label: string;
}

export interface CurveParamSchemaField {
  key: string;
  label: string;
  type: CurveParamType;
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: CurveParamOption[];
  description?: string;
  showWhen?: { key: string; equals: string | boolean | number };
}

export interface CurveGenerateOptions {
  /** Translate and rotate curve so entry sits at (0, 0) pointing along +x. */
  normalizeOrigin?: boolean;
  /** Assemble the generated curve onto a target SocketFrame (overrides normalizeOrigin). */
  attachToSocket?: SocketFrame;
  /** Arc-length sampling step in mm for `samples` (default 0.5 mm). */
  sampleStepMm?: number;
  /** Optional upper bound on fitted cubic Bezier segment count. */
  maxSegments?: number;
  /** Deterministic seed for field/procedural generators. */
  seed?: number | string;
  /** Optional explicit waypoints (used by bezier, hobby, catmull-rom, bspline-nurbs). */
  waypoints?: Vec2[];
  /** Optional explicit control-point weights (used by bspline-nurbs). */
  weights?: number[];
  /** Optional continuity tag placed on entry/exit SocketFrames (default 'G2'). */
  continuity?: Continuity;
}

export interface GeneratedCurveResult {
  generatorId: string;
  spine: CubicBezier[];
  samples: SpineSample[];
  entry: SocketFrame;
  exit: SocketFrame;
  arcLengthMm: number;
  metadata: Record<string, unknown>;
}

export type CurveGeneratorFamily =
  | 'spline'
  | 'intrinsic'
  | 'parametric'
  | 'field'
  | 'hodograph'
  | 'custom';

/** A quantity every line has, whatever family draws it (list 149). */
export type CommonCurveRole = 'length' | 'startAngle';

export interface CurveGeneratorDescriptor {
  id: string;
  name: string;
  family: CurveGeneratorFamily;
  description: string;
  supportsWaypoints?: boolean;
  paramSchema: CurveParamSchemaField[];
  /** Optional per-preset canonical parameter defaults merged before caller overrides */
  presetDefaults?: Record<string, Record<string, unknown>>;
  /**
   * The parameter of this family that plays a role every line has (how long it is, which way
   * it starts). A family says it here when its name is not one of the usual ones; see
   * `commonCurveParam`.
   */
  commonParams?: Partial<Record<CommonCurveRole, string>>;
  generate: (
    params: Record<string, unknown>,
    options?: CurveGenerateOptions,
  ) => GeneratedCurveResult;
}

// ---------------------------------------------------------------------------
// Safe Sandboxed Recursive-Descent Math Expression Compiler
// ---------------------------------------------------------------------------

export type MathExprVarName =
  | 't'
  | 'u'
  | 's'
  | 'theta'
  | 'x'
  | 'y'
  | 'pi'
  | 'tau'
  | 'e'
  | 'a'
  | 'b'
  | 'c'
  | 'd';

export type MathExprVars = Partial<Record<MathExprVarName, number>>;

export interface CompiledMathExpr {
  source: string;
  variables: MathExprVarName[];
  evaluate: (vars?: MathExprVars) => number;
}

export class MathExprError extends Error {
  readonly position: number;
  readonly source: string;

  constructor(message: string, position: number, source: string) {
    super(`${message} (at char ${position})`);
    this.name = 'MathExprError';
    this.position = position;
    this.source = source;
  }
}

const MAX_EXPR_LENGTH = 2048;
const MAX_EXPR_TOKENS = 512;
const MAX_EXPR_DEPTH = 64;
const MAX_FINITE_MAG = 1e12;

const ALLOWED_VARIABLES = new Set<string>([
  't',
  'u',
  's',
  'theta',
  'x',
  'y',
  'pi',
  'tau',
  'e',
  'a',
  'b',
  'c',
  'd',
]);

const BUILTIN_CONSTANTS = new Map<string, number>([
  ['pi', Math.PI],
  ['tau', Math.PI * 2],
  ['e', Math.E],
]);

interface MathFuncSpec {
  minArgs: number;
  maxArgs: number;
  fn: (args: number[]) => number;
}

function finiteGuard(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v > MAX_FINITE_MAG) return MAX_FINITE_MAG;
  if (v < -MAX_FINITE_MAG) return -MAX_FINITE_MAG;
  return v === 0 ? 0 : v;
}

function clampNum(v: number, lo: number, hi: number): number {
  const minVal = lo <= hi ? lo : hi;
  const maxVal = lo <= hi ? hi : lo;
  return v < minVal ? minVal : v > maxVal ? maxVal : v;
}

const ALLOWED_FUNCTIONS = new Map<string, MathFuncSpec>([
  ['sin', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.sin(x) }],
  ['cos', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.cos(x) }],
  ['tan', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.tan(x) }],
  [
    'asin',
    { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.asin(clampNum(x, -1, 1)) },
  ],
  [
    'acos',
    { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.acos(clampNum(x, -1, 1)) },
  ],
  ['atan', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.atan(x) }],
  ['atan2', { minArgs: 2, maxArgs: 2, fn: ([y, x]) => Math.atan2(y, x) }],
  ['sinh', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.sinh(x) }],
  ['cosh', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.cosh(x) }],
  ['tanh', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.tanh(x) }],
  ['abs', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.abs(x) }],
  ['sqrt', { minArgs: 1, maxArgs: 1, fn: ([x]) => (x <= 0 ? 0 : Math.sqrt(x)) }],
  [
    'pow',
    {
      minArgs: 2,
      maxArgs: 2,
      fn: ([base, exp]) => {
        const res = Math.pow(base, exp);
        return Number.isFinite(res) ? res : 0;
      },
    },
  ],
  [
    'exp',
    {
      minArgs: 1,
      maxArgs: 1,
      fn: ([x]) => Math.exp(clampNum(x, -700, 700)),
    },
  ],
  [
    'log',
    {
      minArgs: 1,
      maxArgs: 1,
      fn: ([x]) => (x <= 0 ? 0 : Math.log(x)),
    },
  ],
  ['floor', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.floor(x) }],
  ['ceil', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.ceil(x) }],
  [
    'min',
    {
      minArgs: 2,
      maxArgs: 16,
      fn: (args) => {
        let m = args[0];
        for (let i = 1; i < args.length; i++) {
          if (args[i] < m) m = args[i];
        }
        return m;
      },
    },
  ],
  [
    'max',
    {
      minArgs: 2,
      maxArgs: 16,
      fn: (args) => {
        let m = args[0];
        for (let i = 1; i < args.length; i++) {
          if (args[i] > m) m = args[i];
        }
        return m;
      },
    },
  ],
  [
    'clamp',
    {
      minArgs: 3,
      maxArgs: 3,
      fn: ([x, lo, hi]) => clampNum(x, lo, hi),
    },
  ],
  [
    'mix',
    {
      minArgs: 3,
      maxArgs: 3,
      fn: ([a, b, t]) => a + (b - a) * t,
    },
  ],
  [
    'smoothstep',
    {
      minArgs: 3,
      maxArgs: 3,
      fn: ([e0, e1, x]) => {
        if (Math.abs(e1 - e0) < 1e-15) return x < e0 ? 0 : 1;
        const t = clampNum((x - e0) / (e1 - e0), 0, 1);
        return t * t * (3 - 2 * t);
      },
    },
  ],
  ['sign', { minArgs: 1, maxArgs: 1, fn: ([x]) => Math.sign(x) }],
]);

type TokenKind =
  | 'number'
  | 'ident'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'eof';

interface ExprToken {
  kind: TokenKind;
  text: string;
  value?: number;
  pos: number;
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === '_';
}

function tokenizeMathExpr(source: string): ExprToken[] {
  if (typeof source !== 'string') {
    throw new MathExprError('Expression must be a string', 0, String(source));
  }
  if (source.length > MAX_EXPR_LENGTH) {
    throw new MathExprError(
      `Expression exceeds maximum length of ${MAX_EXPR_LENGTH} characters`,
      MAX_EXPR_LENGTH,
      source,
    );
  }

  const tokens: ExprToken[] = [];
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if (tokens.length >= MAX_EXPR_TOKENS) {
      throw new MathExprError(
        `Expression exceeds maximum token limit of ${MAX_EXPR_TOKENS}`,
        i,
        source,
      );
    }

    // Number literal: digits, optional decimal, optional scientific exponent
    if (
      isDigit(ch) ||
      (ch === '.' && i + 1 < n && isDigit(source[i + 1]))
    ) {
      const start = i;
      let sawDot = false;
      while (i < n && (isDigit(source[i]) || (!sawDot && source[i] === '.'))) {
        if (source[i] === '.') sawDot = true;
        i++;
      }
      // Scientific notation only if e/E is followed by [+-]?digit
      if (i < n && (source[i] === 'e' || source[i] === 'E')) {
        const expStart = i;
        let probe = i + 1;
        if (probe < n && (source[probe] === '+' || source[probe] === '-')) {
          probe++;
        }
        if (probe < n && isDigit(source[probe])) {
          i = probe;
          while (i < n && isDigit(source[i])) i++;
        } else {
          i = expStart;
        }
      }
      const text = source.slice(start, i);
      const val = Number(text);
      if (!Number.isFinite(val)) {
        throw new MathExprError(`Invalid numeric literal "${text}"`, start, source);
      }
      tokens.push({ kind: 'number', text, value: val, pos: start });
      continue;
    }

    // Identifier (strictly ASCII letters followed by letters/digits/underscore)
    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < n && isIdentPart(source[i])) i++;
      const text = source.slice(start, i);
      tokens.push({ kind: 'ident', text, pos: start });
      continue;
    }

    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '^' ||
      ch === '%'
    ) {
      tokens.push({ kind: 'op', text: ch, pos: i });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ kind: 'lparen', text: ch, pos: i });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen', text: ch, pos: i });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma', text: ch, pos: i });
      i++;
      continue;
    }

    throw new MathExprError(`Unexpected character "${ch}"`, i, source);
  }

  tokens.push({ kind: 'eof', text: '', pos: n });
  return tokens;
}

type EvalNode = (vars: MathExprVars) => number;

/**
 * Compiles a safe arithmetic/trigonometric math expression string into an
 * executable evaluator using a pure recursive-descent parser (no dynamic code
 * evaluation). All runtime outputs are finite-guarded.
 */
export function compileMathExpr(expr: string): CompiledMathExpr {
  const tokens = tokenizeMathExpr(expr);
  if (tokens.length === 1 && tokens[0].kind === 'eof') {
    throw new MathExprError('Expression cannot be empty', 0, expr);
  }

  let cursor = 0;
  let depth = 0;
  const usedVars = new Set<MathExprVarName>();

  const peek = (): ExprToken => tokens[cursor];
  const consume = (): ExprToken => tokens[cursor++];

  const enterDepth = (pos: number): void => {
    depth++;
    if (depth > MAX_EXPR_DEPTH) {
      throw new MathExprError(
        `Expression nesting exceeds maximum depth of ${MAX_EXPR_DEPTH}`,
        pos,
        expr,
      );
    }
  };

  const leaveDepth = (): void => {
    depth--;
  };

  const parseAddSub = (): EvalNode => {
    let left = parseMulDivMod();
    while (
      peek().kind === 'op' &&
      (peek().text === '+' || peek().text === '-')
    ) {
      const op = consume().text;
      const right = parseMulDivMod();
      const l = left;
      const r = right;
      left =
        op === '+'
          ? (vars) => finiteGuard(l(vars) + r(vars))
          : (vars) => finiteGuard(l(vars) - r(vars));
    }
    return left;
  };

  const parseMulDivMod = (): EvalNode => {
    let left = parseUnary();
    while (
      peek().kind === 'op' &&
      (peek().text === '*' || peek().text === '/' || peek().text === '%')
    ) {
      const op = consume().text;
      const right = parseUnary();
      const l = left;
      const r = right;
      if (op === '*') {
        left = (vars) => finiteGuard(l(vars) * r(vars));
      } else if (op === '/') {
        left = (vars) => {
          const denom = r(vars);
          if (Math.abs(denom) < 1e-15) return 0;
          return finiteGuard(l(vars) / denom);
        };
      } else {
        left = (vars) => {
          const denom = r(vars);
          if (Math.abs(denom) < 1e-15) return 0;
          return finiteGuard(l(vars) % denom);
        };
      }
    }
    return left;
  };

  const parseUnary = (): EvalNode => {
    const tok = peek();
    if (tok.kind === 'op' && (tok.text === '-' || tok.text === '+')) {
      consume();
      enterDepth(tok.pos);
      const inner = parseUnary();
      leaveDepth();
      return tok.text === '-'
        ? (vars) => finiteGuard(-inner(vars))
        : (vars) => finiteGuard(inner(vars));
    }
    return parsePower();
  };

  const parsePower = (): EvalNode => {
    const base = parsePrimary();
    if (peek().kind === 'op' && peek().text === '^') {
      const tok = consume();
      enterDepth(tok.pos);
      const exponent = parseUnary();
      leaveDepth();
      return (vars) => {
        const b = base(vars);
        const ex = exponent(vars);
        return finiteGuard(Math.pow(b, ex));
      };
    }
    return base;
  };

  const parsePrimary = (): EvalNode => {
    const tok = peek();

    if (tok.kind === 'number') {
      consume();
      const numVal = finiteGuard(tok.value ?? 0);
      return () => numVal;
    }

    if (tok.kind === 'lparen') {
      consume();
      enterDepth(tok.pos);
      const inner = parseAddSub();
      leaveDepth();
      if (peek().kind !== 'rparen') {
        throw new MathExprError(
          `Expected closing ")"`,
          peek().pos,
          expr,
        );
      }
      consume();
      return inner;
    }

    if (tok.kind === 'ident') {
      consume();
      const name = tok.text;

      // Function call
      if (peek().kind === 'lparen') {
        const spec = ALLOWED_FUNCTIONS.get(name);
        if (!spec) {
          throw new MathExprError(
            `Unknown or disallowed function "${name}"`,
            tok.pos,
            expr,
          );
        }
        consume(); // '('
        enterDepth(tok.pos);
        const argNodes: EvalNode[] = [];
        if (peek().kind !== 'rparen') {
          argNodes.push(parseAddSub());
          while (peek().kind === 'comma') {
            consume();
            argNodes.push(parseAddSub());
          }
        }
        if (peek().kind !== 'rparen') {
          throw new MathExprError(
            `Expected ")" after arguments to "${name}"`,
            peek().pos,
            expr,
          );
        }
        consume(); // ')'
        leaveDepth();

        if (argNodes.length < spec.minArgs || argNodes.length > spec.maxArgs) {
          const expected =
            spec.minArgs === spec.maxArgs
              ? `${spec.minArgs}`
              : `${spec.minArgs}..${spec.maxArgs}`;
          throw new MathExprError(
            `Function "${name}" expects ${expected} argument(s), got ${argNodes.length}`,
            tok.pos,
            expr,
          );
        }

        const fn = spec.fn;
        return (vars) => {
          const vals = new Array<number>(argNodes.length);
          for (let k = 0; k < argNodes.length; k++) {
            vals[k] = argNodes[k](vars);
          }
          return finiteGuard(fn(vals));
        };
      }

      // Variable or built-in constant
      if (!ALLOWED_VARIABLES.has(name)) {
        throw new MathExprError(
          `Unknown or disallowed identifier "${name}"`,
          tok.pos,
          expr,
        );
      }
      const varName = name as MathExprVarName;
      usedVars.add(varName);
      const defaultConst = BUILTIN_CONSTANTS.get(name);
      if (defaultConst !== undefined) {
        return (vars) => {
          const v = vars[varName];
          return v !== undefined && Number.isFinite(v)
            ? finiteGuard(v)
            : defaultConst;
        };
      }
      return (vars) => {
        const v = vars[varName];
        return v !== undefined && Number.isFinite(v) ? finiteGuard(v) : 0;
      };
    }

    throw new MathExprError(
      `Unexpected token "${tok.text || 'end of input'}"`,
      tok.pos,
      expr,
    );
  };

  const root = parseAddSub();
  if (peek().kind !== 'eof') {
    throw new MathExprError(
      `Unexpected trailing token "${peek().text}"`,
      peek().pos,
      expr,
    );
  }

  return {
    source: expr,
    variables: Array.from(usedVars),
    evaluate: (vars?: MathExprVars) => finiteGuard(root(vars ?? {})),
  };
}

export function safeCompileMathExpr(
  expr: string,
):
  | { ok: true; compiled: CompiledMathExpr }
  | { ok: false; error: string; position: number } {
  try {
    return { ok: true, compiled: compileMathExpr(expr) };
  } catch (err) {
    if (err instanceof MathExprError) {
      return { ok: false, error: err.message, position: err.position };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      position: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Sampler -> CubicBezier[] Fitter & Origin / Socket Normalization
// ---------------------------------------------------------------------------

function dedupeFinitePoints(points: Vec2[], tol = 1e-8): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (out.length === 0 || distVec(p, out[out.length - 1]) > tol) {
      out.push({ x: p.x, y: p.y });
    }
  }
  return out;
}

/**
 * Centripetal Catmull-Rom (`alpha` default 0.5) cubic Bezier chain strictly
 * interpolating every input waypoint.
 */
export function fitCentripetalCatmullRom(
  points: Vec2[],
  alpha = 0.5,
  tension = 0,
): CubicBezier[] {
  const pts = dedupeFinitePoints(points);
  const n = pts.length;
  if (n < 2) return [];
  if (n === 2) {
    return [
      {
        p0: { ...pts[0] },
        p1: lerpVec(pts[0], pts[1], 1 / 3),
        p2: lerpVec(pts[0], pts[1], 2 / 3),
        p3: { ...pts[1] },
      },
    ];
  }

  const a = Number.isFinite(alpha) ? clampNum(alpha, 0, 1) : 0.5;
  const tau = Number.isFinite(tension) ? clampNum(tension, 0, 0.99) : 0;
  const scale = (1 - tau) / 3;

  // Phantom boundary endpoints for natural continuation
  const ext: Vec2[] = new Array(n + 2);
  ext[0] = subVec(scaleVec(pts[0], 2), pts[1]);
  for (let i = 0; i < n; i++) ext[i + 1] = pts[i];
  ext[n + 1] = subVec(scaleVec(pts[n - 1], 2), pts[n - 2]);

  const dt = new Float64Array(n + 1);
  for (let i = 0; i < n + 1; i++) {
    const chord = distVec(ext[i], ext[i + 1]);
    dt[i] = Math.max(1e-6, Math.pow(Math.max(1e-9, chord), a));
  }

  // Exact parameterized derivative dP/dt at each waypoint i = 0..n-1
  const deriv: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const dtPrev = dt[i];
    const dtNext = dt[i + 1];
    const sum = dtPrev + dtNext;
    const wPrev = dtNext / (dtPrev * sum);
    const wNext = dtPrev / (dtNext * sum);
    const dPrev = subVec(ext[i + 1], ext[i]);
    const dNext = subVec(ext[i + 2], ext[i + 1]);
    deriv[i] = {
      x: wPrev * dPrev.x + wNext * dNext.x,
      y: wPrev * dPrev.y + wNext * dNext.y,
    };
  }

  const segs: CubicBezier[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const spanDt = dt[i + 1];
    const m0 = scaleVec(deriv[i], spanDt * scale);
    const m1 = scaleVec(deriv[i + 1], spanDt * scale);
    segs[i] = {
      p0: { ...pts[i] },
      p1: addVec(pts[i], m0),
      p2: subVec(pts[i + 1], m1),
      p3: { ...pts[i + 1] },
    };
  }
  return segs;
}

function estimateDenseTangentAt(
  pts: Vec2[],
  cumS: Float64Array,
  idx: number,
  side: 'both' | 'forward' | 'backward',
): Vec2 {
  const n = pts.length;
  if (n < 2) return { x: 1, y: 0 };

  if (side === 'forward' || idx === 0) {
    const j = Math.min(n - 1, idx + 1);
    const k = Math.min(n - 1, idx + 2);
    if (k > j && j > idx) {
      const ds1 = Math.max(1e-9, cumS[j] - cumS[idx]);
      const ds2 = Math.max(1e-9, cumS[k] - cumS[j]);
      // 3-point one-sided quadratic derivative for higher endpoint accuracy
      const w1 = (2 * ds1 + ds2) / (ds1 * (ds1 + ds2));
      const w2 = -ds1 / (ds2 * (ds1 + ds2));
      const d1 = subVec(pts[j], pts[idx]);
      const d2 = subVec(pts[k], pts[j]);
      const v = { x: w1 * d1.x + w2 * d2.x, y: w1 * d1.y + w2 * d2.y };
      if (lenVec(v) > 1e-9) return normVec(v);
    }
    const d = subVec(pts[j], pts[idx]);
    return lenVec(d) > 1e-9 ? normVec(d) : { x: 1, y: 0 };
  }

  if (side === 'backward' || idx === n - 1) {
    const j = Math.max(0, idx - 1);
    const k = Math.max(0, idx - 2);
    if (k < j && j < idx) {
      const ds1 = Math.max(1e-9, cumS[idx] - cumS[j]);
      const ds2 = Math.max(1e-9, cumS[j] - cumS[k]);
      const w1 = (2 * ds1 + ds2) / (ds1 * (ds1 + ds2));
      const w2 = -ds1 / (ds2 * (ds1 + ds2));
      const d1 = subVec(pts[idx], pts[j]);
      const d2 = subVec(pts[j], pts[k]);
      const v = { x: w1 * d1.x + w2 * d2.x, y: w1 * d1.y + w2 * d2.y };
      if (lenVec(v) > 1e-9) return normVec(v);
    }
    const d = subVec(pts[idx], pts[j]);
    return lenVec(d) > 1e-9 ? normVec(d) : { x: 1, y: 0 };
  }

  // Interior centered tangent weighted by arc length
  const dsPrev = Math.max(1e-9, cumS[idx] - cumS[idx - 1]);
  const dsNext = Math.max(1e-9, cumS[idx + 1] - cumS[idx]);
  const dPrev = subVec(pts[idx], pts[idx - 1]);
  const dNext = subVec(pts[idx + 1], pts[idx]);

  // Preserve sharp corners if polyline bends more than ~60 deg
  const tPrev = normVec(dPrev);
  const tNext = normVec(dNext);
  if (dotVec(tPrev, tNext) < 0.5) {
    return tNext;
  }

  const wPrev = dsNext / (dsPrev * (dsPrev + dsNext));
  const wNext = dsPrev / (dsNext * (dsPrev + dsNext));
  const v = {
    x: wPrev * dPrev.x + wNext * dNext.x,
    y: wPrev * dPrev.y + wNext * dNext.y,
  };
  return lenVec(v) > 1e-9 ? normVec(v) : tNext;
}

function fitHermiteSpanLeastSquares(
  pts: Vec2[],
  cumS: Float64Array,
  iStart: number,
  iEnd: number,
  t0: Vec2,
  t1: Vec2,
): CubicBezier {
  const p0 = pts[iStart];
  const p3 = pts[iEnd];
  const s0 = cumS[iStart];
  const s1 = cumS[iEnd];
  const spanArcLen = Math.max(1e-9, s1 - s0);
  const chordLen = distVec(p0, p3);

  const fallbackHandle = spanArcLen / 3;
  if (iEnd - iStart <= 1) {
    const h = Math.max(1e-6, chordLen / 3);
    return {
      p0: { ...p0 },
      p1: addVec(p0, scaleVec(t0, h)),
      p2: subVec(p3, scaleVec(t1, h)),
      p3: { ...p3 },
    };
  }

  let c11 = 0;
  let c12 = 0;
  let c22 = 0;
  let x1 = 0;
  let x2 = 0;

  for (let i = iStart + 1; i < iEnd; i++) {
    const t = (cumS[i] - s0) / spanArcLen;
    const mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;

    const a1x = b1 * t0.x;
    const a1y = b1 * t0.y;
    const a2x = -b2 * t1.x;
    const a2y = -b2 * t1.y;

    const baseX = (b0 + b1) * p0.x + (b2 + b3) * p3.x;
    const baseY = (b0 + b1) * p0.y + (b2 + b3) * p3.y;
    const rx = pts[i].x - baseX;
    const ry = pts[i].y - baseY;

    c11 += a1x * a1x + a1y * a1y;
    c12 += a1x * a2x + a1y * a2y;
    c22 += a2x * a2x + a2y * a2y;
    x1 += rx * a1x + ry * a1y;
    x2 += rx * a2x + ry * a2y;
  }

  const det = c11 * c22 - c12 * c12;
  let alpha = fallbackHandle;
  let beta = fallbackHandle;

  if (Math.abs(det) > 1e-12) {
    const aSol = (c22 * x1 - c12 * x2) / det;
    const bSol = (c11 * x2 - c12 * x1) / det;
    const lo = 0.05 * spanArcLen;
    const hi = 0.72 * spanArcLen;
    if (
      Number.isFinite(aSol) &&
      Number.isFinite(bSol) &&
      aSol >= lo &&
      aSol <= hi &&
      bSol >= lo &&
      bSol <= hi
    ) {
      alpha = aSol;
      beta = bSol;
    }
  }

  return {
    p0: { ...p0 },
    p1: addVec(p0, scaleVec(t0, alpha)),
    p2: subVec(p3, scaleVec(t1, beta)),
    p3: { ...p3 },
  };
}

/**
 * Fits a smooth `CubicBezier[]` chain to arbitrary 2D sample points via
 * centripetal Catmull-Rom (for sparse waypoints) or arc-length knot selection +
 * Hermite least-squares handle fitting (for dense sampled curves).
 */
export function fitCubicChainToSamples(
  points: Vec2[],
  maxSegments?: number,
): CubicBezier[] {
  const pts = dedupeFinitePoints(points);
  const n = pts.length;
  if (n < 2) return [];
  if (n === 2) {
    return [
      {
        p0: { ...pts[0] },
        p1: lerpVec(pts[0], pts[1], 1 / 3),
        p2: lerpVec(pts[0], pts[1], 2 / 3),
        p3: { ...pts[1] },
      },
    ];
  }

  const segCap =
    maxSegments !== undefined && Number.isFinite(maxSegments)
      ? Math.max(1, Math.floor(maxSegments))
      : 24;

  // Sparse polyline: exact centripetal Catmull-Rom interpolation
  if (n - 1 <= segCap && n <= 16) {
    return fitCentripetalCatmullRom(pts, 0.5, 0);
  }

  // Dense sampled curve: arc-length knot partitioning + least-squares Hermite handles
  const cumS = new Float64Array(n);
  cumS[0] = 0;
  for (let i = 1; i < n; i++) {
    cumS[i] = cumS[i - 1] + distVec(pts[i - 1], pts[i]);
  }
  const totalLen = cumS[n - 1];
  if (totalLen < 1e-9) {
    return [
      {
        p0: { ...pts[0] },
        p1: { ...pts[0] },
        p2: { ...pts[n - 1] },
        p3: { ...pts[n - 1] },
      },
    ];
  }

  const segCount = Math.max(1, Math.min(segCap, n - 1));
  const knotIndices: number[] = [0];
  let searchIdx = 0;
  for (let k = 1; k < segCount; k++) {
    const targetS = (k / segCount) * totalLen;
    while (searchIdx + 1 < n - 1 && cumS[searchIdx + 1] < targetS) {
      searchIdx++;
    }
    const cand =
      searchIdx + 1 < n - 1 &&
      Math.abs(cumS[searchIdx + 1] - targetS) <
        Math.abs(cumS[searchIdx] - targetS)
        ? searchIdx + 1
        : searchIdx;
    if (cand > knotIndices[knotIndices.length - 1] && cand < n - 1) {
      knotIndices.push(cand);
    }
  }
  knotIndices.push(n - 1);

  const m = knotIndices.length;
  const tangentsOut: Vec2[] = new Array(m);
  const tangentsIn: Vec2[] = new Array(m);

  for (let k = 0; k < m; k++) {
    const idx = knotIndices[k];
    if (k === 0) {
      tangentsOut[k] = estimateDenseTangentAt(pts, cumS, idx, 'forward');
      tangentsIn[k] = tangentsOut[k];
    } else if (k === m - 1) {
      tangentsIn[k] = estimateDenseTangentAt(pts, cumS, idx, 'backward');
      tangentsOut[k] = tangentsIn[k];
    } else {
      const tPrev = normVec(subVec(pts[idx], pts[Math.max(0, idx - 1)]));
      const tNext = normVec(subVec(pts[Math.min(n - 1, idx + 1)], pts[idx]));
      if (dotVec(tPrev, tNext) < 0.5) {
        // Preserve authentic sharp cusp / corner
        tangentsIn[k] = estimateDenseTangentAt(pts, cumS, idx, 'backward');
        tangentsOut[k] = estimateDenseTangentAt(pts, cumS, idx, 'forward');
      } else {
        const tShared = estimateDenseTangentAt(pts, cumS, idx, 'both');
        tangentsIn[k] = tShared;
        tangentsOut[k] = tShared;
      }
    }
  }

  const segs: CubicBezier[] = [];
  for (let k = 0; k < m - 1; k++) {
    segs.push(
      fitHermiteSpanLeastSquares(
        pts,
        cumS,
        knotIndices[k],
        knotIndices[k + 1],
        tangentsOut[k],
        tangentsIn[k + 1],
      ),
    );
  }
  return segs;
}

function resolveSpineEntryTangent(spine: CubicBezier[]): Vec2 {
  if (spine.length === 0) return { x: 1, y: 0 };
  const seg = spine[0];
  const d0 = subVec(seg.p1, seg.p0);
  if (lenVec(d0) > 1e-8) return normVec(d0);
  const dNear = evalCubicDeriv1(seg, 0.002);
  if (lenVec(dNear) > 1e-8) return normVec(dNear);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-8) return normVec(chord);
  return { x: 1, y: 0 };
}

function resolveSpineExitTangent(spine: CubicBezier[]): Vec2 {
  if (spine.length === 0) return { x: 1, y: 0 };
  const seg = spine[spine.length - 1];
  const d1 = subVec(seg.p3, seg.p2);
  if (lenVec(d1) > 1e-8) return normVec(d1);
  const dNear = evalCubicDeriv1(seg, 0.998);
  if (lenVec(dNear) > 1e-8) return normVec(dNear);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-8) return normVec(chord);
  return { x: 1, y: 0 };
}

/**
 * Translates and rotates a cubic spine so `spine[0].p0` sits at `(0, 0)` with
 * its entry tangent aligned cleanly along `+x`.
 */
export function normalizeSpineToOrigin(spine: CubicBezier[]): CubicBezier[] {
  if (spine.length === 0) return [];
  const origin = spine[0].p0;
  const t0 = resolveSpineEntryTangent(spine);
  const angle = Math.atan2(t0.y, t0.x);
  const transformPt = (p: Vec2): Vec2 => rotVec(subVec(p, origin), -angle);
  return spine.map((seg) => ({
    p0: transformPt(seg.p0),
    p1: transformPt(seg.p1),
    p2: transformPt(seg.p2),
    p3: transformPt(seg.p3),
  }));
}

/**
 * Normalizes a spine to `(0, 0) / +x` and rigidly maps it onto `socket`.
 */
export function transformSpineToSocket(
  spine: CubicBezier[],
  socket: SocketFrame,
): CubicBezier[] {
  const normalized = normalizeSpineToOrigin(spine);
  const t = normVec(socket.tangent);
  const angle = Math.atan2(t.y, t.x);
  const mapPt = (p: Vec2): Vec2 => addVec(socket.pos, rotVec(p, angle));
  return normalized.map((seg) => ({
    p0: mapPt(seg.p0),
    p1: mapPt(seg.p1),
    p2: mapPt(seg.p2),
    p3: mapPt(seg.p3),
  }));
}

export function buildGeneratedCurveResult(
  generatorId: string,
  rawSpine: CubicBezier[],
  metadata: Record<string, unknown> = {},
  options?: CurveGenerateOptions,
): GeneratedCurveResult {
  let spine: CubicBezier[] = rawSpine.map((seg) => ({
    p0: { x: finiteGuard(seg.p0.x), y: finiteGuard(seg.p0.y) },
    p1: { x: finiteGuard(seg.p1.x), y: finiteGuard(seg.p1.y) },
    p2: { x: finiteGuard(seg.p2.x), y: finiteGuard(seg.p2.y) },
    p3: { x: finiteGuard(seg.p3.x), y: finiteGuard(seg.p3.y) },
  }));

  if (spine.length === 0) {
    spine = [
      {
        p0: { x: 0, y: 0 },
        p1: { x: 10, y: 0 },
        p2: { x: 20, y: 0 },
        p3: { x: 30, y: 0 },
      },
    ];
  }

  if (options?.attachToSocket) {
    spine = transformSpineToSocket(spine, options.attachToSocket);
  } else if (options?.normalizeOrigin) {
    spine = normalizeSpineToOrigin(spine);
  }

  const stepMm =
    options?.sampleStepMm !== undefined && Number.isFinite(options.sampleStepMm)
      ? Math.max(0.05, options.sampleStepMm)
      : 0.5;
  const samples = sampleSpineByArcLength(spine, stepMm);
  const arcLengthMm = spineArcLength(spine);

  const cont: Continuity = options?.continuity ?? 'G2';
  const entryPos = spine[0].p0;
  const entryTan = resolveSpineEntryTangent(spine);
  const entryKappa = evalCubicCurvature(spine[0], 0);

  const lastSeg = spine[spine.length - 1];
  const exitPos = lastSeg.p3;
  const exitTan = resolveSpineExitTangent(spine);
  const exitKappa = evalCubicCurvature(lastSeg, 1);

  const entry = createSocket(entryPos, entryTan, 'free', cont, entryKappa);
  const exit = createSocket(exitPos, exitTan, 'free', cont, exitKappa);

  return {
    generatorId,
    spine,
    samples,
    entry,
    exit,
    arcLengthMm,
    metadata: {
      ...metadata,
      segmentCount: spine.length,
      normalizedOrigin: Boolean(options?.normalizeOrigin || options?.attachToSocket),
    },
  };
}

// ---------------------------------------------------------------------------
// Internal Param Extraction & Vector Field Shared Evaluator
// ---------------------------------------------------------------------------

function numParam(
  params: Record<string, unknown>,
  key: string,
  fallback: number,
  min = -1e9,
  max = 1e9,
): number {
  const raw = params[key];
  const val = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(val)) return fallback;
  return clampNum(val, min, max);
}

function strParam(
  params: Record<string, unknown>,
  key: string,
  fallback: string,
): string {
  const raw = params[key];
  return typeof raw === 'string' && raw.trim().length > 0 ? raw : fallback;
}

function parseWaypointsParam(
  params: Record<string, unknown>,
  options?: CurveGenerateOptions,
): Vec2[] | undefined {
  if (options?.waypoints && options.waypoints.length >= 2) {
    return options.waypoints;
  }
  const raw = params.waypoints;
  if (Array.isArray(raw) && raw.length >= 2) {
    const out: Vec2[] = [];
    for (const pt of raw) {
      if (
        pt &&
        typeof pt === 'object' &&
        typeof (pt as Vec2).x === 'number' &&
        typeof (pt as Vec2).y === 'number'
      ) {
        out.push({ x: (pt as Vec2).x, y: (pt as Vec2).y });
      }
    }
    if (out.length >= 2) return out;
  }
  return undefined;
}

function presetWaypoints(
  preset: string,
  scaleMm: number,
  ampMm: number,
): Vec2[] {
  const L = Math.max(4, scaleMm);
  const A = ampMm;
  switch (preset) {
    case 's-flourish':
      return [
        { x: 0, y: 0 },
        { x: L * 0.25, y: A * 0.9 },
        { x: L * 0.55, y: -A * 0.7 },
        { x: L * 0.85, y: A * 0.55 },
        { x: L, y: A * 0.1 },
      ];
    case 'botanical-arch':
      return [
        { x: 0, y: 0 },
        { x: L * 0.22, y: A * 0.7 },
        { x: L * 0.55, y: A * 1.1 },
        { x: L * 0.86, y: A * 0.72 },
        { x: L, y: A * 0.2 },
      ];
    case 'loop-wave':
      return [
        { x: 0, y: 0 },
        { x: L * 0.3, y: A * 1.15 },
        { x: L * 0.18, y: A * 0.25 },
        { x: L * 0.62, y: -A * 0.5 },
        { x: L, y: A * 0.35 },
      ];
    case 'calligraphic-stem':
    default:
      return [
        { x: 0, y: 0 },
        { x: L * 0.3, y: A * 0.55 },
        { x: L * 0.68, y: -A * 0.35 },
        { x: L, y: A * 0.25 },
      ];
  }
}

export type VectorFieldPresetId =
  | 'wind-gravity'
  | 'curl-flow'
  | 'vortex-spiral'
  | 'dipole'
  | 'radial-attractor'
  | 'custom-field';

export interface VectorFieldEvaluatorConfig {
  preset: VectorFieldPresetId;
  exprVx?: string;
  exprVy?: string;
  a?: number;
  b?: number;
  c?: number;
  d?: number;
  seed?: number | string;
}

/**
 * Creates a safe 2D vector field evaluator `(x, y, s?, u?) -> Vec2` shared
 * between the `vector-field-streamline` curve generator and `vector-field-warp`
 * node behavior.
 */
export function createVectorFieldEvaluator(
  cfg: VectorFieldEvaluatorConfig,
): {
  evaluate: (x: number, y: number, s?: number, u?: number) => Vec2;
  error?: string;
} {
  const a = cfg.a ?? 1.0;
  const b = cfg.b ?? -0.35;
  const c = cfg.c ?? 0.5;
  const d = cfg.d ?? 1.0;
  const seedNum = hashSeed(cfg.seed ?? 'vector-field');

  if (cfg.preset === 'custom-field') {
    const resVx = safeCompileMathExpr(cfg.exprVx ?? '1');
    const resVy = safeCompileMathExpr(cfg.exprVy ?? '0');
    if (!resVx.ok || !resVy.ok) {
      const msg = !resVx.ok ? resVx.error : !resVy.ok ? resVy.error : '';
      return {
        evaluate: () => ({ x: 1, y: 0 }),
        error: msg,
      };
    }
    const evalVx = resVx.compiled.evaluate;
    const evalVy = resVy.compiled.evaluate;
    return {
      evaluate: (x, y, s = 0, u = 0) => ({
        x: evalVx({ x, y, s, u, t: u, a, b, c, d }),
        y: evalVy({ x, y, s, u, t: u, a, b, c, d }),
      }),
    };
  }

  switch (cfg.preset) {
    case 'wind-gravity':
      return {
        evaluate: (x, y) => ({
          x: a + 0.35 * c * Math.sin(0.08 * y),
          y: b - 0.014 * x * Math.max(0.1, Math.abs(c)),
        }),
      };

    case 'curl-flow': {
      const freq = Math.max(0.005, Math.abs(a) * 0.035);
      const driftX = b;
      const curlAmp = Math.max(0.1, Math.abs(c) + 0.5);
      const eps = 0.25;
      return {
        evaluate: (x, y) => {
          const sx = x * freq;
          const sy = y * freq;
          const dEps = eps * freq;
          const psiYp = fbm2D(sx, sy + dEps, seedNum, 3);
          const psiYm = fbm2D(sx, sy - dEps, seedNum, 3);
          const psiXp = fbm2D(sx + dEps, sy, seedNum, 3);
          const psiXm = fbm2D(sx - dEps, sy, seedNum, 3);
          const dPsiDy = (psiYp - psiYm) / (2 * dEps);
          const dPsiDx = (psiXp - psiXm) / (2 * dEps);
          return {
            x: driftX + curlAmp * dPsiDy,
            y: -curlAmp * dPsiDx,
          };
        },
      };
    }

    case 'vortex-spiral': {
      const cx = 24;
      const cy = 0;
      const swirl = Math.abs(a) < 1e-4 ? 1.0 : a;
      const radial = b;
      return {
        evaluate: (x, y) => {
          const dx = x - cx;
          const dy = y - cy;
          const r = Math.hypot(dx, dy) + 1e-4;
          const invR = 1 / r;
          return {
            x: (-swirl * dy + radial * dx) * invR,
            y: (swirl * dx + radial * dy) * invR,
          };
        },
      };
    }

    case 'dipole': {
      const cx = 26;
      const cy = 0;
      const soft2 = Math.max(4, b * b * 36 + 9);
      const rotRad = c * Math.PI;
      const cosR = Math.cos(rotRad);
      const sinR = Math.sin(rotRad);
      return {
        evaluate: (x, y) => {
          const rx = x - cx;
          const ry = y - cy;
          const dx = rx * cosR + ry * sinR;
          const dy = -rx * sinR + ry * cosR;
          const r2 = dx * dx + dy * dy + soft2;
          const invR4 = (a * 400) / (r2 * r2);
          const lx = (dx * dx - dy * dy) * invR4;
          const ly = 2 * dx * dy * invR4;
          return {
            x: lx * cosR - ly * sinR,
            y: lx * sinR + ly * cosR,
          };
        },
      };
    }

    case 'radial-attractor': {
      const ax = 48;
      const ay = 16;
      const pull = Math.abs(a) < 1e-4 ? 1.0 : a;
      const twist = b;
      return {
        evaluate: (x, y) => {
          const dx = ax - x;
          const dy = ay - y;
          const r = Math.hypot(dx, dy);
          if (r < 0.25) return { x: 0, y: 0 };
          return {
            x: (pull * dx - twist * dy) / r,
            y: (pull * dy + twist * dx) / r,
          };
        },
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Clamped Rational B-Spline / NURBS Evaluator (Homogeneous de Boor)
// ---------------------------------------------------------------------------

function buildClampedUniformKnots(numCtrl: number, degree: number): number[] {
  const m = numCtrl + degree + 1;
  const knots = new Array<number>(m);
  const interior = numCtrl - degree - 1;
  for (let i = 0; i <= degree; i++) knots[i] = 0;
  for (let j = 1; j <= interior; j++) {
    knots[degree + j] = j / (interior + 1);
  }
  for (let i = numCtrl; i < m; i++) knots[i] = 1;
  return knots;
}

function evaluateNurbsPoint(
  ctrl: Vec2[],
  weights: number[],
  degree: number,
  knots: number[],
  uRaw: number,
): Vec2 {
  const n = ctrl.length - 1;
  const p = degree;
  const u = clampNum(uRaw, 0, 1);

  if (u <= 0) return { ...ctrl[0] };
  if (u >= 1) return { ...ctrl[n] };

  // Find knot span k such that knots[k] <= u < knots[k + 1]
  let k = p;
  for (let i = p; i <= n; i++) {
    if (u >= knots[i] && u < knots[i + 1]) {
      k = i;
      break;
    }
  }

  // Homogeneous control points for span [k - p .. k]
  const hx = new Float64Array(p + 1);
  const hy = new Float64Array(p + 1);
  const hw = new Float64Array(p + 1);
  for (let j = 0; j <= p; j++) {
    const idx = k - p + j;
    const w = Math.max(1e-4, weights[idx] ?? 1);
    hx[j] = ctrl[idx].x * w;
    hy[j] = ctrl[idx].y * w;
    hw[j] = w;
  }

  for (let r = 1; r <= p; r++) {
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const denom = knots[i + p - r + 1] - knots[i];
      const alpha = denom > 1e-12 ? (u - knots[i]) / denom : 0;
      hx[j] = (1 - alpha) * hx[j - 1] + alpha * hx[j];
      hy[j] = (1 - alpha) * hy[j - 1] + alpha * hy[j];
      hw[j] = (1 - alpha) * hw[j - 1] + alpha * hw[j];
    }
  }

  const wFinal = Math.abs(hw[p]) > 1e-12 ? hw[p] : 1;
  return { x: hx[p] / wFinal, y: hy[p] / wFinal };
}

// ---------------------------------------------------------------------------
// 8 Built-In Curve Generator Descriptors
// ---------------------------------------------------------------------------

const bezierControlGenerator: CurveGeneratorDescriptor = {
  id: 'bezier-control',
  name: 'Cubic Bézier (Control Points)',
  family: 'spline',
  description:
    'Parametric single or chained cubic Bézier defined by handle angles, handle ratios, or explicit control points.',
  supportsWaypoints: true,
  paramSchema: [
    {
      key: 'shapeMode',
      label: 'Shape Mode',
      type: 'select',
      default: 'single',
      options: [
        { value: 'single', label: 'Single Cubic' },
        { value: 's-curve', label: 'S-Curve (2 Segments)' },
        { value: 'arch', label: 'Symmetric Arch' },
      ],
    },
    { key: 'lengthMm', label: 'Span Length', type: 'range', default: 52, min: 6, max: 200, step: 1, unit: 'mm' },
    { key: 'endYMm', label: 'End Elevation', type: 'range', default: 6, min: -100, max: 100, step: 1, unit: 'mm' },
    { key: 'handle1AngleDeg', label: 'Start Handle Angle', type: 'range', default: 34, min: -140, max: 140, step: 1, unit: '°' },
    { key: 'handle1Ratio', label: 'Start Handle Ratio', type: 'range', default: 0.4, min: 0.05, max: 1.4, step: 0.02 },
    { key: 'handle2AngleDeg', label: 'End Handle Angle', type: 'range', default: -28, min: -140, max: 140, step: 1, unit: '°' },
    { key: 'handle2Ratio', label: 'End Handle Ratio', type: 'range', default: 0.4, min: 0.05, max: 1.4, step: 0.02 },
  ],
  generate: (params, options) => {
    const wp = parseWaypointsParam(params, options);
    let spine: CubicBezier[];

    if (wp && wp.length >= 4 && (wp.length - 1) % 3 === 0) {
      spine = [];
      for (let i = 0; i < wp.length - 1; i += 3) {
        spine.push({
          p0: { ...wp[i] },
          p1: { ...wp[i + 1] },
          p2: { ...wp[i + 2] },
          p3: { ...wp[i + 3] },
        });
      }
    } else if (wp && wp.length >= 2) {
      spine = fitCentripetalCatmullRom(wp, 0.5, 0);
    } else {
      const shapeMode = strParam(params, 'shapeMode', 'single');
      const L = numParam(params, 'lengthMm', 52, 2, 500);
      const endY = numParam(params, 'endYMm', 6, -300, 300);
      const a1 = (numParam(params, 'handle1AngleDeg', 34, -175, 175) * Math.PI) / 180;
      const r1 = numParam(params, 'handle1Ratio', 0.4, 0.05, 1.8);
      const a2 = (numParam(params, 'handle2AngleDeg', -28, -175, 175) * Math.PI) / 180;
      const r2 = numParam(params, 'handle2Ratio', 0.4, 0.05, 1.8);

      const p0: Vec2 = { x: 0, y: 0 };
      const p3: Vec2 = { x: L, y: endY };

      if (shapeMode === 's-curve') {
        const mid: Vec2 = { x: L * 0.5, y: endY * 0.5 };
        const h1 = L * 0.5 * r1;
        const h2 = L * 0.5 * r2;
        const midTangent = normVec({ x: L * 0.5, y: -Math.sin(a1) * L * 0.45 });
        const seg1: CubicBezier = {
          p0,
          p1: { x: Math.cos(a1) * h1, y: Math.sin(a1) * h1 },
          p2: subVec(mid, scaleVec(midTangent, h1 * 0.75)),
          p3: mid,
        };
        const seg2: CubicBezier = {
          p0: { ...mid },
          p1: addVec(mid, scaleVec(midTangent, h2 * 0.75)),
          p2: { x: p3.x - Math.cos(a2) * h2, y: p3.y - Math.sin(a2) * h2 },
          p3,
        };
        spine = [seg1, seg2];
      } else if (shapeMode === 'arch') {
        const archH = Math.sin(a1) * L * r1 * 1.4;
        spine = [
          {
            p0,
            p1: { x: L * 0.28, y: archH },
            p2: { x: L * 0.72, y: archH + endY * 0.5 },
            p3,
          },
        ];
      } else {
        spine = [
          {
            p0,
            p1: { x: Math.cos(a1) * L * r1, y: Math.sin(a1) * L * r1 },
            p2: { x: p3.x - Math.cos(a2) * L * r2, y: p3.y - Math.sin(a2) * L * r2 },
            p3,
          },
        ];
      }
    }

    return buildGeneratedCurveResult(
      'bezier-control',
      spine,
      {
        family: 'bezier-control',
        controlPoints: spine.map((s) => [s.p0, s.p1, s.p2, s.p3]),
      },
      options,
    );
  },
};

const hobbySplineGenerator: CurveGeneratorDescriptor = {
  id: 'hobby-spline',
  name: 'Hobby G2 Tension Spline',
  family: 'spline',
  description:
    'John D. Hobby (1986, MetaPost) mock-curvature interpolating G2 spline with configurable tension and endpoint curl.',
  supportsWaypoints: true,
  paramSchema: [
    {
      key: 'preset',
      label: 'Waypoint Preset',
      type: 'select',
      default: 'calligraphic-stem',
      options: [
        { value: 'calligraphic-stem', label: 'Calligraphic Stem' },
        { value: 's-flourish', label: 'S-Flourish' },
        { value: 'botanical-arch', label: 'Botanical Arch' },
        { value: 'loop-wave', label: 'Loop Wave' },
      ],
    },
    { key: 'tension', label: 'Tension', type: 'range', default: 1.0, min: 0.75, max: 4.0, step: 0.05 },
    { key: 'curl', label: 'Endpoint Curl', type: 'range', default: 1.0, min: 0.0, max: 4.0, step: 0.05 },
    { key: 'scaleMm', label: 'Span Scale', type: 'range', default: 54, min: 10, max: 180, step: 2, unit: 'mm' },
    { key: 'amplitudeMm', label: 'Wave Amplitude', type: 'range', default: 16, min: 0, max: 70, step: 1, unit: 'mm' },
  ],
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 'calligraphic-stem');
    const tension = numParam(params, 'tension', 1.0, 0.75, 10);
    const curl = numParam(params, 'curl', 1.0, 0, 100);
    const scaleMm = numParam(params, 'scaleMm', 54, 4, 400);
    const amplitudeMm = numParam(params, 'amplitudeMm', 16, 0, 200);

    const pts =
      parseWaypointsParam(params, options) ??
      presetWaypoints(preset, scaleMm, amplitudeMm);
    const spine = fitHobbySpline(pts, tension, curl);

    return buildGeneratedCurveResult(
      'hobby-spline',
      spine,
      {
        algorithm: 'hobby-1986',
        preset,
        tension,
        curl,
        waypoints: pts,
      },
      options,
    );
  },
};

const catmullRomGenerator: CurveGeneratorDescriptor = {
  id: 'catmull-rom',
  name: 'Centripetal Catmull-Rom (α=0.5)',
  family: 'spline',
  description:
    'Cusp-free centripetal Catmull-Rom spline interpolating waypoints with configurable parameterization α and tension.',
  supportsWaypoints: true,
  paramSchema: [
    {
      key: 'preset',
      label: 'Waypoint Preset',
      type: 'select',
      default: 's-flourish',
      options: [
        { value: 's-flourish', label: 'S-Flourish' },
        { value: 'calligraphic-stem', label: 'Calligraphic Stem' },
        { value: 'botanical-arch', label: 'Botanical Arch' },
        { value: 'loop-wave', label: 'Loop Wave' },
      ],
    },
    { key: 'alpha', label: 'Parameterization α', type: 'range', default: 0.5, min: 0, max: 1, step: 0.05 },
    { key: 'tension', label: 'Tension', type: 'range', default: 0.0, min: 0, max: 0.9, step: 0.05 },
    { key: 'scaleMm', label: 'Span Scale', type: 'range', default: 54, min: 10, max: 180, step: 2, unit: 'mm' },
    { key: 'amplitudeMm', label: 'Wave Amplitude', type: 'range', default: 16, min: 0, max: 70, step: 1, unit: 'mm' },
  ],
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 's-flourish');
    const alpha = numParam(params, 'alpha', 0.5, 0, 1);
    const tension = numParam(params, 'tension', 0.0, 0, 0.95);
    const scaleMm = numParam(params, 'scaleMm', 54, 4, 400);
    const amplitudeMm = numParam(params, 'amplitudeMm', 16, 0, 200);

    const pts =
      parseWaypointsParam(params, options) ??
      presetWaypoints(preset, scaleMm, amplitudeMm);
    const spine = fitCentripetalCatmullRom(pts, alpha, tension);

    return buildGeneratedCurveResult(
      'catmull-rom',
      spine,
      {
        algorithm: 'centripetal-catmull-rom',
        preset,
        alpha,
        tension,
        waypoints: pts,
      },
      options,
    );
  },
};

const bsplineNurbsGenerator: CurveGeneratorDescriptor = {
  id: 'bspline-nurbs',
  name: 'Clamped B-Spline / NURBS',
  family: 'spline',
  description:
    'Clamped rational B-spline (NURBS) evaluated via homogeneous de Boor with control-point weights w_i for exact conics and soft sculptural tension.',
  supportsWaypoints: true,
  paramSchema: [
    {
      key: 'preset',
      label: 'Control Polygon Preset',
      type: 'select',
      default: 'botanical-nurbs',
      options: [
        { value: 'botanical-nurbs', label: 'Botanical S-NURBS' },
        { value: 'conic-arc', label: 'Exact Conic Quarter-Arc (w=√2/2)' },
        { value: 'weighted-arch', label: 'Weighted Gothic Arch' },
        { value: 'calligraphic-loop', label: 'Calligraphic Ribbon' },
      ],
    },
    { key: 'degree', label: 'Degree', type: 'range', default: 3, min: 2, max: 4, step: 1 },
    { key: 'midWeight', label: 'Interior Weight w_i', type: 'range', default: 1.4, min: 0.1, max: 6.0, step: 0.05 },
    { key: 'scaleMm', label: 'Span Scale', type: 'range', default: 54, min: 10, max: 180, step: 2, unit: 'mm' },
    { key: 'amplitudeMm', label: 'Height / Pull', type: 'range', default: 22, min: 2, max: 80, step: 1, unit: 'mm' },
  ],
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 'botanical-nurbs');
    const requestedDeg = Math.round(numParam(params, 'degree', 3, 2, 5));
    const midWeight = numParam(params, 'midWeight', 1.4, 0.05, 20);
    const L = numParam(params, 'scaleMm', 54, 4, 400);
    const A = numParam(params, 'amplitudeMm', 22, 1, 200);

    let ctrl = parseWaypointsParam(params, options);
    let weights: number[] | undefined =
      options?.weights ??
      (Array.isArray(params.weights)
        ? (params.weights as number[]).filter((v) => Number.isFinite(v) && v > 0)
        : undefined);
    let effectiveDeg = requestedDeg;

    if (!ctrl) {
      switch (preset) {
        case 'conic-arc': {
          // Exact rational quadratic quarter-circle of radius R = L * 0.65
          const R = L * 0.65;
          ctrl = [
            { x: 0, y: 0 },
            { x: R, y: 0 },
            { x: R, y: R },
          ];
          weights = weights && weights.length === 3 ? weights : [1, Math.SQRT1_2, 1];
          effectiveDeg = 2;
          break;
        }
        case 'weighted-arch':
          ctrl = [
            { x: 0, y: 0 },
            { x: L * 0.25, y: A * 1.15 },
            { x: L * 0.5, y: A * 1.35 },
            { x: L * 0.75, y: A * 1.15 },
            { x: L, y: 0 },
          ];
          break;
        case 'calligraphic-loop':
          ctrl = [
            { x: 0, y: 0 },
            { x: L * 0.2, y: A * 1.1 },
            { x: L * 0.42, y: -A * 0.85 },
            { x: L * 0.72, y: A * 0.9 },
            { x: L * 0.9, y: -A * 0.2 },
            { x: L, y: A * 0.3 },
          ];
          break;
        case 'botanical-nurbs':
        default:
          ctrl = [
            { x: 0, y: 0 },
            { x: L * 0.24, y: A * 0.85 },
            { x: L * 0.52, y: -A * 0.45 },
            { x: L * 0.8, y: A * 0.65 },
            { x: L, y: A * 0.15 },
          ];
          break;
      }
    }

    const p = Math.max(1, Math.min(effectiveDeg, ctrl.length - 1));
    const resolvedWeights = new Array<number>(ctrl.length);
    for (let i = 0; i < ctrl.length; i++) {
      if (weights && weights[i] !== undefined && Number.isFinite(weights[i]) && weights[i] > 0) {
        resolvedWeights[i] = weights[i];
      } else if (i === 0 || i === ctrl.length - 1) {
        resolvedWeights[i] = 1;
      } else {
        resolvedWeights[i] = midWeight;
      }
    }

    const knots = buildClampedUniformKnots(ctrl.length, p);
    const sampleCount = 128;
    const sampled: Vec2[] = new Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      const u = i / (sampleCount - 1);
      sampled[i] = evaluateNurbsPoint(ctrl, resolvedWeights, p, knots, u);
    }

    const maxSegs = options?.maxSegments ?? Math.max(6, Math.min(20, ctrl.length * 3));
    const spine = fitCubicChainToSamples(sampled, maxSegs);

    return buildGeneratedCurveResult(
      'bspline-nurbs',
      spine,
      {
        preset,
        degree: p,
        controlPolygon: ctrl,
        weights: resolvedWeights,
        knotVector: knots,
      },
      options,
    );
  },
};

const cesaroCurvatureGenerator: CurveGeneratorDescriptor = {
  id: 'cesaro-curvature',
  name: 'Cesàro Intrinsic κ(s) (RK4)',
  family: 'intrinsic',
  description:
    'Prescribes intrinsic curvature κ(s) directly and integrates θ′(s)=κ(s), x′=cos θ, y′=sin θ via 4th-order Runge-Kutta.',
  paramSchema: [
    {
      key: 'preset',
      label: 'Intrinsic Law κ(s)',
      type: 'select',
      default: 'euler-clothoid',
      options: [
        { value: 'euler-clothoid', label: 'Euler Clothoid (κ = a·s + b)' },
        { value: 'log-aesthetic', label: 'Log-Aesthetic Curve (LAC)' },
        { value: 'trig-aesthetic', label: 'Trig-Aesthetic (a·cos(b·s + c))' },
        { value: 'catenary', label: 'Catenary (a / ((s-s₀)² + a²))' },
        { value: 'custom-kappa', label: 'Custom κ(s, u) Expression' },
      ],
    },
    { key: 'lengthMm', label: 'Arc Length', type: 'range', default: 60, min: 5, max: 240, step: 1, unit: 'mm' },
    { key: 'a', label: 'Param a', type: 'number', default: 0.0022, min: -1, max: 100, step: 0.0005 },
    { key: 'b', label: 'Param b', type: 'number', default: 0.01, min: -2, max: 2, step: 0.005 },
    { key: 'c', label: 'Param c (α / phase)', type: 'number', default: 1.0, min: -5, max: 10, step: 0.05 },
    { key: 'initialAngleDeg', label: 'Initial Heading', type: 'range', default: 0, min: -180, max: 180, step: 1, unit: '°' },
    {
      key: 'exprKappa',
      label: 'Custom κ(s, u, a, b, c)',
      type: 'expr',
      default: 'a * s + b * sin(c * u * tau)',
      showWhen: { key: 'preset', equals: 'custom-kappa' },
    },
  ],
  presetDefaults: {
    'euler-clothoid': { lengthMm: 60, a: 0.0022, b: 0.01, c: 1.0 },
    'log-aesthetic': { lengthMm: 60, a: 0.035, b: 0.06, c: 1.0 },
    'trig-aesthetic': { lengthMm: 64, a: 0.055, b: 0.11, c: 0 },
    catenary: { lengthMm: 60, a: 18, b: 0, c: 0 },
    'custom-kappa': {
      lengthMm: 60,
      a: 0.0018,
      b: 0.025,
      c: 1.0,
      exprKappa: 'a * s + b * sin(c * u * tau)',
    },
  },
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 'euler-clothoid');
    const L = numParam(params, 'lengthMm', 60, 1, 500);
    const a = numParam(params, 'a', preset === 'catenary' ? 18 : preset === 'trig-aesthetic' ? 0.055 : 0.0022, -100, 100);
    const b = numParam(params, 'b', preset === 'trig-aesthetic' ? 0.11 : preset === 'log-aesthetic' ? 0.06 : 0.01, -100, 100);
    const c = numParam(params, 'c', preset === 'trig-aesthetic' ? 0 : 1.0, -100, 100);
    const initAngleRad = (numParam(params, 'initialAngleDeg', 0, -360, 360) * Math.PI) / 180;
    const exprKappaStr = strParam(params, 'exprKappa', 'a * s + b * sin(c * u * tau)');

    let customEval: ((vars: MathExprVars) => number) | undefined;
    let exprError: string | undefined;
    if (preset === 'custom-kappa') {
      const compiled = safeCompileMathExpr(exprKappaStr);
      if (compiled.ok) {
        customEval = compiled.compiled.evaluate;
      } else {
        exprError = compiled.error;
      }
    }

    const evalKappa = (sVal: number): number => {
      const s = clampNum(sVal, 0, L);
      const u = L > 1e-9 ? s / L : 0;
      let k = 0;
      switch (preset) {
        case 'euler-clothoid':
          k = a * s + b;
          break;
        case 'log-aesthetic': {
          // Miura / Yoshida Log-Aesthetic Curve:
          // kappa(s) = kappa0 * (1 + rate * s)^(-1 / alpha), limiting to kappa0 * exp(-rate * s) as alpha -> 0
          const kappa0 = Math.abs(b) > 1e-6 ? b : 0.05;
          const rate = a;
          const alpha = c;
          if (Math.abs(alpha) < 1e-3) {
            k = kappa0 * Math.exp(clampNum(-rate * s, -8, 8));
          } else {
            const base = Math.max(0.08, 1 + rate * s);
            k = kappa0 * Math.pow(base, -1 / alpha);
          }
          break;
        }
        case 'trig-aesthetic':
          k = a * Math.cos(b * s + c);
          break;
        case 'catenary': {
          const scaleA = Math.max(1.5, Math.abs(a) < 1e-3 ? 18 : Math.abs(a));
          const sCentered = s - 0.5 * L + b;
          const sign = a < 0 ? -1 : 1;
          k = (sign * scaleA) / (sCentered * sCentered + scaleA * scaleA);
          break;
        }
        case 'custom-kappa':
          k = customEval ? customEval({ s, u, t: u, a, b, c }) : 0;
          break;
        default:
          k = a * s + b;
          break;
      }
      // Guard curvature against pathological numerical blow-up while preserving realistic spirals
      return clampNum(finiteGuard(k), -2.5, 2.5);
    };

    const steps = Math.max(120, Math.min(600, Math.ceil(L / 0.3)));
    const ds = L / steps;
    const pts: Vec2[] = new Array(steps + 1);
    const kappas: number[] = new Array(steps + 1);

    let x = 0;
    let y = 0;
    let theta = initAngleRad;
    pts[0] = { x, y };
    kappas[0] = evalKappa(0);

    // Classic 4th-order Runge-Kutta integration of intrinsic Cesaro ODE
    for (let i = 0; i < steps; i++) {
      const s0 = i * ds;
      const sMid = s0 + 0.5 * ds;
      const s1 = (i + 1) * ds;

      const k1Th = evalKappa(s0);
      const k1X = Math.cos(theta);
      const k1Y = Math.sin(theta);

      const th2 = theta + 0.5 * ds * k1Th;
      const k2Th = evalKappa(sMid);
      const k2X = Math.cos(th2);
      const k2Y = Math.sin(th2);

      const th3 = theta + 0.5 * ds * k2Th;
      const k3Th = k2Th;
      const k3X = Math.cos(th3);
      const k3Y = Math.sin(th3);

      const th4 = theta + ds * k3Th;
      const k4Th = evalKappa(s1);
      const k4X = Math.cos(th4);
      const k4Y = Math.sin(th4);

      theta += (ds / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
      x += (ds / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
      y += (ds / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);

      pts[i + 1] = { x, y };
      kappas[i + 1] = k4Th;
    }

    const maxSegs = options?.maxSegments ?? 24;
    const spine = fitCubicChainToSamples(pts, maxSegs);

    return buildGeneratedCurveResult(
      'cesaro-curvature',
      spine,
      {
        preset,
        rk4Steps: steps,
        requestedLengthMm: L,
        kappaStart: kappas[0],
        kappaMid: kappas[Math.floor(steps / 2)],
        kappaEnd: kappas[steps],
        ...(exprError ? { exprError } : {}),
      },
      options,
    );
  },
};

const parametricEquationGenerator: CurveGeneratorDescriptor = {
  id: 'parametric-equation',
  name: 'Parametric & Polar Equations',
  family: 'parametric',
  description:
    'Vector (x(t), y(t)) and polar r(θ) curves including Gielis Superformula, Rhodonea rose, golden spiral, Lissajous, Fourier epicycles, catenary arch, and safe custom expressions.',
  paramSchema: [
    {
      key: 'preset',
      label: 'Equation Preset',
      type: 'select',
      default: 'gielis-superformula',
      options: [
        { value: 'gielis-superformula', label: 'Gielis Superformula (Petals)' },
        { value: 'rhodonea-rose', label: 'Rhodonea Rose r=cos(kθ)' },
        { value: 'golden-spiral', label: 'Golden Logarithmic Spiral' },
        { value: 'lissajous', label: 'Lissajous Harmonic' },
        { value: 'fourier-epicycle', label: 'Fourier Epicycle' },
        { value: 'catenary-arch', label: 'Catenary Arch' },
        { value: 'custom-vector', label: 'Custom (exprX, exprY)' },
      ],
    },
    { key: 'scaleMm', label: 'Scale Radius / Span', type: 'range', default: 24, min: 4, max: 140, step: 1, unit: 'mm' },
    { key: 'tMin', label: 't Min', type: 'number', default: 0, min: -100, max: 100, step: 0.1 },
    { key: 'tMax', label: 't Max', type: 'number', default: 6.2831853, min: -100, max: 100, step: 0.1 },
    { key: 'a', label: 'Param a', type: 'number', default: 5, min: -50, max: 50, step: 0.1 },
    { key: 'b', label: 'Param b', type: 'number', default: 1.2, min: -50, max: 50, step: 0.1 },
    { key: 'c', label: 'Param c', type: 'number', default: 1.8, min: -50, max: 50, step: 0.1 },
    { key: 'd', label: 'Param d', type: 'number', default: 1.8, min: -50, max: 50, step: 0.1 },
    {
      key: 'exprX',
      label: 'x(t, u, a, b, c, d)',
      type: 'expr',
      default: '36 * u + a * sin(b * t)',
      showWhen: { key: 'preset', equals: 'custom-vector' },
    },
    {
      key: 'exprY',
      label: 'y(t, u, a, b, c, d)',
      type: 'expr',
      default: '14 * sin(c * u * tau) * cos(d * u * pi * 0.5)',
      showWhen: { key: 'preset', equals: 'custom-vector' },
    },
  ],
  presetDefaults: {
    'gielis-superformula': { scaleMm: 24, tMin: 0, tMax: Math.PI * 2, a: 5, b: 1.2, c: 1.8, d: 1.8 },
    'rhodonea-rose': { scaleMm: 24, tMin: 0, tMax: Math.PI * 2, a: 3, b: 0, c: 1, d: 1 },
    'golden-spiral': {
      scaleMm: 24,
      tMin: 0,
      tMax: Math.PI * 2.5,
      a: 2.5,
      b: (2 * Math.log((1 + Math.sqrt(5)) / 2)) / Math.PI,
      c: 1,
      d: 1,
    },
    lissajous: { scaleMm: 24, tMin: 0, tMax: Math.PI * 2, a: 3, b: 2, c: Math.PI * 0.5, d: 0.85 },
    'fourier-epicycle': { scaleMm: 24, tMin: 0, tMax: Math.PI * 2, a: 0.4, b: 3, c: 0.18, d: -5 },
    'catenary-arch': { scaleMm: 24, tMin: 0, tMax: 1, a: 18, b: 1, c: 0, d: 0 },
    'custom-vector': { scaleMm: 24, tMin: 0, tMax: Math.PI * 2, a: 4, b: 2, c: 1, d: 1 },
  },
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 'gielis-superformula');
    const scaleMm = numParam(params, 'scaleMm', 24, 1, 300);
    const hasCustomTMax = params.tMax !== undefined && Number.isFinite(Number(params.tMax));
    const tMin = numParam(params, 'tMin', 0, -200, 200);
    const defaultTMax =
      preset === 'golden-spiral'
        ? Math.PI * 2.5
        : preset === 'catenary-arch'
          ? 1
          : Math.PI * 2;
    const tMax = hasCustomTMax
      ? numParam(params, 'tMax', defaultTMax, -200, 200)
      : defaultTMax;

    const a = numParam(params, 'a', preset === 'lissajous' ? 3 : preset === 'fourier-epicycle' ? 0.4 : preset === 'rhodonea-rose' ? 3 : preset === 'golden-spiral' ? 3 : 5, -100, 100);
    const b = numParam(params, 'b', preset === 'lissajous' ? 2 : preset === 'fourier-epicycle' ? 3 : preset === 'golden-spiral' ? (2 * Math.log((1 + Math.sqrt(5)) / 2)) / Math.PI : preset === 'rhodonea-rose' ? 0 : 1.2, -100, 100);
    const c = numParam(params, 'c', preset === 'lissajous' ? Math.PI * 0.5 : preset === 'fourier-epicycle' ? 0.18 : 1.8, -100, 100);
    const d = numParam(params, 'd', preset === 'lissajous' ? 0.85 : preset === 'fourier-epicycle' ? -5 : 1.8, -100, 100);

    let evalX: ((vars: MathExprVars) => number) | undefined;
    let evalY: ((vars: MathExprVars) => number) | undefined;
    let exprError: string | undefined;

    if (preset === 'custom-vector') {
      const cx = safeCompileMathExpr(strParam(params, 'exprX', '36 * u'));
      const cy = safeCompileMathExpr(strParam(params, 'exprY', '12 * sin(u * tau)'));
      if (cx.ok && cy.ok) {
        evalX = cx.compiled.evaluate;
        evalY = cy.compiled.evaluate;
      } else {
        exprError = !cx.ok ? cx.error : !cy.ok ? cy.error : undefined;
      }
    }

    const spanT = Math.abs(tMax - tMin) > 1e-6 ? tMax - tMin : Math.PI * 2;
    const nSamples = 180;
    const pts: Vec2[] = new Array(nSamples);

    for (let i = 0; i < nSamples; i++) {
      const u = i / (nSamples - 1);
      const t = tMin + spanT * u;
      let px = 0;
      let py = 0;

      switch (preset) {
        case 'gielis-superformula': {
          const m = a;
          const n1 = Math.max(0.15, Math.abs(b));
          const n2 = Math.max(0.15, Math.abs(c));
          const n3 = Math.max(0.15, Math.abs(d));
          const term1 = Math.pow(Math.abs(Math.cos((m * t) * 0.25)), n2);
          const term2 = Math.pow(Math.abs(Math.sin((m * t) * 0.25)), n3);
          const sum = term1 + term2;
          const r = sum > 1e-9 ? Math.pow(sum, -1 / n1) : 0;
          const rClamped = clampNum(finiteGuard(r), 0, 5) * scaleMm;
          px = rClamped * Math.cos(t);
          py = rClamped * Math.sin(t);
          break;
        }
        case 'rhodonea-rose': {
          const r = scaleMm * Math.cos(a * t + b);
          px = r * Math.cos(t);
          py = r * Math.sin(t);
          break;
        }
        case 'golden-spiral': {
          const r0 = Math.max(0.5, Math.abs(a));
          const growth = clampNum(b, -0.6, 0.6);
          const r = Math.min(scaleMm * 4, r0 * Math.exp(clampNum(growth * t, -6, 6)));
          px = r * Math.cos(t);
          py = r * Math.sin(t);
          break;
        }
        case 'lissajous': {
          px = scaleMm * Math.sin(a * t + c);
          py = scaleMm * (Math.abs(d) > 1e-4 ? d : 1) * Math.sin(b * t);
          break;
        }
        case 'fourier-epicycle': {
          const norm = 1 / (1 + Math.abs(a) + Math.abs(c));
          const rScale = scaleMm * norm;
          px = rScale * (Math.cos(t) + a * Math.cos(b * t) + c * Math.cos(d * t));
          py = rScale * (Math.sin(t) + a * Math.sin(b * t) + c * Math.sin(d * t));
          break;
        }
        case 'catenary-arch': {
          const halfSpan = scaleMm;
          const sagParam = Math.max(3, Math.abs(a) < 1e-2 ? scaleMm * 0.7 : Math.abs(a));
          const xLocal = (2 * u - 1) * halfSpan;
          const sign = b < 0 ? -1 : 1; // +1 = upward arch, -1 = hanging chain
          const coshEdge = Math.cosh(clampNum(halfSpan / sagParam, -6, 6));
          const coshHere = Math.cosh(clampNum(xLocal / sagParam, -6, 6));
          px = xLocal + halfSpan;
          py = sign * sagParam * (coshEdge - coshHere);
          break;
        }
        case 'custom-vector': {
          if (evalX && evalY) {
            const vars: MathExprVars = { t, u, theta: t, s: u, a, b, c, d };
            px = evalX(vars);
            py = evalY(vars);
          } else {
            px = u * scaleMm * 2;
            py = 0;
          }
          break;
        }
        default: {
          px = scaleMm * Math.cos(t);
          py = scaleMm * Math.sin(t);
          break;
        }
      }

      pts[i] = { x: finiteGuard(px), y: finiteGuard(py) };
    }

    const maxSegs = options?.maxSegments ?? 28;
    const spine = fitCubicChainToSamples(pts, maxSegs);

    return buildGeneratedCurveResult(
      'parametric-equation',
      spine,
      {
        preset,
        tMin,
        tMax: tMin + spanT,
        sampleCount: nSamples,
        ...(exprError ? { exprError } : {}),
      },
      options,
    );
  },
};

const vectorFieldStreamlineGenerator: CurveGeneratorDescriptor = {
  id: 'vector-field-streamline',
  name: '2D Vector Field Streamline (RK4)',
  family: 'field',
  description:
    'Integrates streamlines through 2D physical, curl-noise, or custom mathematical vector fields (Vx(x,y), Vy(x,y)) via 4th-order Runge-Kutta.',
  paramSchema: [
    {
      key: 'preset',
      label: 'Vector Field Preset',
      type: 'select',
      default: 'wind-gravity',
      options: [
        { value: 'wind-gravity', label: 'Wind + Gravity' },
        { value: 'curl-flow', label: 'Divergence-Free Curl Flow' },
        { value: 'vortex-spiral', label: 'Vortex Spiral' },
        { value: 'dipole', label: 'Magnetic Dipole' },
        { value: 'radial-attractor', label: 'Radial Attractor' },
        { value: 'custom-field', label: 'Custom (exprVx, exprVy)' },
      ],
    },
    { key: 'lengthMm', label: 'Streamline Length', type: 'range', default: 60, min: 5, max: 240, step: 1, unit: 'mm' },
    { key: 'stepMm', label: 'RK4 Step', type: 'range', default: 0.6, min: 0.1, max: 4.0, step: 0.1, unit: 'mm' },
    { key: 'startX', label: 'Start X', type: 'number', default: 0, min: -200, max: 200, step: 1, unit: 'mm' },
    { key: 'startY', label: 'Start Y', type: 'number', default: 0, min: -200, max: 200, step: 1, unit: 'mm' },
    { key: 'a', label: 'Field Param a', type: 'number', default: 1.0, min: -20, max: 20, step: 0.1 },
    { key: 'b', label: 'Field Param b', type: 'number', default: -0.35, min: -20, max: 20, step: 0.05 },
    { key: 'c', label: 'Field Param c', type: 'number', default: 0.5, min: -20, max: 20, step: 0.1 },
    {
      key: 'exprVx',
      label: 'Vx(x, y, a, b, c)',
      type: 'expr',
      default: 'a + 0.4 * sin(0.08 * y * c)',
      showWhen: { key: 'preset', equals: 'custom-field' },
    },
    {
      key: 'exprVy',
      label: 'Vy(x, y, a, b, c)',
      type: 'expr',
      default: 'b + 0.5 * cos(0.08 * x * c)',
      showWhen: { key: 'preset', equals: 'custom-field' },
    },
  ],
  presetDefaults: {
    'wind-gravity': { lengthMm: 60, stepMm: 0.6, a: 1.0, b: -0.35, c: 0.5 },
    'curl-flow': { lengthMm: 60, stepMm: 0.6, a: 1.0, b: 0.55, c: 0.8 },
    'vortex-spiral': { lengthMm: 60, stepMm: 0.6, a: 1.0, b: -0.22, c: 0.5 },
    dipole: { lengthMm: 60, stepMm: 0.6, a: 1.0, b: 0.35, c: 0.15 },
    'radial-attractor': { lengthMm: 52, stepMm: 0.6, a: 1.0, b: 0.45, c: 0.5 },
    'custom-field': { lengthMm: 60, stepMm: 0.6, a: 1.0, b: 0.0, c: 1.0 },
  },
  generate: (params, options) => {
    const preset = strParam(params, 'preset', 'wind-gravity') as VectorFieldPresetId;
    const lengthMm = numParam(params, 'lengthMm', 60, 1, 500);
    const stepMm = numParam(params, 'stepMm', 0.6, 0.05, 10);
    const startX = numParam(params, 'startX', 0, -500, 500);
    const startY = numParam(params, 'startY', 0, -500, 500);
    const a = numParam(params, 'a', 1.0, -100, 100);
    const b = numParam(params, 'b', -0.35, -100, 100);
    const c = numParam(params, 'c', 0.5, -100, 100);

    const field = createVectorFieldEvaluator({
      preset,
      exprVx: strParam(params, 'exprVx', 'a + 0.4 * sin(0.08 * y * c)'),
      exprVy: strParam(params, 'exprVy', 'b + 0.5 * cos(0.08 * x * c)'),
      a,
      b,
      c,
      seed: options?.seed ?? 'streamline',
    });

    const unitDir = (px: number, py: number, s: number): Vec2 | null => {
      const u = lengthMm > 1e-9 ? clampNum(s / lengthMm, 0, 1) : 0;
      const v = field.evaluate(px, py, s, u);
      const mag = Math.hypot(v.x, v.y);
      if (!Number.isFinite(mag) || mag < 1e-9) return null;
      return { x: v.x / mag, y: v.y / mag };
    };

    const maxSteps = Math.max(8, Math.min(800, Math.ceil(lengthMm / stepMm)));
    const h = lengthMm / maxSteps;
    const pts: Vec2[] = [{ x: startX, y: startY }];
    let px = startX;
    let py = startY;
    let sAcc = 0;
    let stoppedAtSingularity = false;

    for (let i = 0; i < maxSteps; i++) {
      const k1 = unitDir(px, py, sAcc);
      if (!k1) {
        stoppedAtSingularity = true;
        break;
      }
      const k2 = unitDir(px + 0.5 * h * k1.x, py + 0.5 * h * k1.y, sAcc + 0.5 * h) ?? k1;
      const k3 = unitDir(px + 0.5 * h * k2.x, py + 0.5 * h * k2.y, sAcc + 0.5 * h) ?? k2;
      const k4 = unitDir(px + h * k3.x, py + h * k3.y, sAcc + h) ?? k3;

      const dx = (h / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x);
      const dy = (h / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y);
      const stepDist = Math.hypot(dx, dy);
      if (!Number.isFinite(stepDist) || stepDist < 1e-9) {
        stoppedAtSingularity = true;
        break;
      }
      px += dx;
      py += dy;
      sAcc += stepDist;
      pts.push({ x: px, y: py });
    }

    const maxSegs = options?.maxSegments ?? 24;
    const spine = fitCubicChainToSamples(pts, maxSegs);

    return buildGeneratedCurveResult(
      'vector-field-streamline',
      spine,
      {
        preset,
        stepsTaken: pts.length - 1,
        streamlineLengthMm: sAcc,
        stoppedAtSingularity,
        ...(field.error ? { exprError: field.error } : {}),
      },
      options,
    );
  },
};

interface Complex2 {
  re: number;
  im: number;
}

function cMul(a: Complex2, b: Complex2): Complex2 {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

function evalBernsteinVec(ctrl: Vec2[], t: number): Vec2 {
  const n = ctrl.length;
  const workX = new Float64Array(n);
  const workY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    workX[i] = ctrl[i].x;
    workY[i] = ctrl[i].y;
  }
  const mt = 1 - t;
  for (let r = 1; r < n; r++) {
    for (let i = 0; i < n - r; i++) {
      workX[i] = mt * workX[i] + t * workX[i + 1];
      workY[i] = mt * workY[i] + t * workY[i + 1];
    }
  }
  return { x: workX[0], y: workY[0] };
}

const pythagoreanHodographGenerator: CurveGeneratorDescriptor = {
  id: 'pythagorean-hodograph',
  name: 'Pythagorean-Hodograph (PH)',
  family: 'hodograph',
  description:
    'Planar cubic or quintic Pythagorean-Hodograph curve constructed via complex squaring r′(t)=(u(t)+iv(t))² with exact closed-form polynomial arc length.',
  paramSchema: [
    {
      key: 'degree',
      label: 'PH Degree',
      type: 'select',
      default: '5',
      options: [
        { value: '3', label: 'Cubic PH (Exact Single Cubic)' },
        { value: '5', label: 'Quintic PH (Inflection-Capable)' },
      ],
    },
    { key: 'u0', label: 'u₀ (Re start)', type: 'range', default: 6.8, min: -15, max: 15, step: 0.1 },
    { key: 'v0', label: 'v₀ (Im start)', type: 'range', default: 1.6, min: -15, max: 15, step: 0.1 },
    { key: 'u1', label: 'u₁ (Re mid/end)', type: 'range', default: 4.8, min: -15, max: 15, step: 0.1 },
    { key: 'v1', label: 'v₁ (Im mid/end)', type: 'range', default: -4.2, min: -15, max: 15, step: 0.1 },
    {
      key: 'u2',
      label: 'u₂ (Re end, quintic)',
      type: 'range',
      default: 6.6,
      min: -15,
      max: 15,
      step: 0.1,
      showWhen: { key: 'degree', equals: '5' },
    },
    {
      key: 'v2',
      label: 'v₂ (Im end, quintic)',
      type: 'range',
      default: 2.4,
      min: -15,
      max: 15,
      step: 0.1,
      showWhen: { key: 'degree', equals: '5' },
    },
    { key: 'scale', label: 'Explicit Scale', type: 'range', default: 1.0, min: 0.2, max: 3.0, step: 0.05 },
  ],
  generate: (params, options) => {
    const rawDeg = params.degree;
    const degree =
      rawDeg === 3 || rawDeg === '3' ? 3 : 5;
    const scale = numParam(params, 'scale', 1.0, 0.05, 10);
    const sqrtS = Math.sqrt(scale);

    const u0 = numParam(params, 'u0', 6.8, -50, 50) * sqrtS;
    const v0 = numParam(params, 'v0', 1.6, -50, 50) * sqrtS;
    const u1 = numParam(params, 'u1', 4.8, -50, 50) * sqrtS;
    const v1 = numParam(params, 'v1', -4.2, -50, 50) * sqrtS;

    if (degree === 3) {
      // Exact planar cubic PH: r'(t) = (w0*(1-t) + w1*t)^2
      const w0: Complex2 = { re: u0, im: v0 };
      const w1: Complex2 = { re: u1, im: v1 };
      const h0 = cMul(w0, w0);
      const h1 = cMul(w0, w1);
      const h2 = cMul(w1, w1);

      const p0: Vec2 = { x: 0, y: 0 };
      const p1: Vec2 = { x: p0.x + h0.re / 3, y: p0.y + h0.im / 3 };
      const p2: Vec2 = { x: p1.x + h1.re / 3, y: p1.y + h1.im / 3 };
      const p3: Vec2 = { x: p2.x + h2.re / 3, y: p2.y + h2.im / 3 };

      const sigma0 = u0 * u0 + v0 * v0;
      const sigma1 = u0 * u1 + v0 * v1;
      const sigma2 = u1 * u1 + v1 * v1;
      const exactArcLengthMm = (sigma0 + sigma1 + sigma2) / 3;

      const spine: CubicBezier[] = [{ p0, p1, p2, p3 }];
      const lutLen = buildSpineArcLut(spine).totalLen;

      return buildGeneratedCurveResult(
        'pythagorean-hodograph',
        spine,
        {
          degree: 3,
          exactArcLengthMm,
          lutArcLengthMm: lutLen,
          arcLengthErrorMm: Math.abs(lutLen - exactArcLengthMm),
          sigmaBernstein: [sigma0, sigma1, sigma2],
          hodographPoly: { u: [u0, u1], v: [v0, v1] },
        },
        options,
      );
    }

    // Exact planar quintic PH: r'(t) = (w0*B0^2(t) + w1*B1^2(t) + w2*B2^2(t))^2
    const u2 = numParam(params, 'u2', 6.6, -50, 50) * sqrtS;
    const v2 = numParam(params, 'v2', 2.4, -50, 50) * sqrtS;

    const w0: Complex2 = { re: u0, im: v0 };
    const w1: Complex2 = { re: u1, im: v1 };
    const w2: Complex2 = { re: u2, im: v2 };

    const w0w2 = cMul(w0, w2);
    const w1Sq = cMul(w1, w1);

    const h: Complex2[] = [
      cMul(w0, w0),
      cMul(w0, w1),
      {
        re: w0w2.re / 3 + (2 * w1Sq.re) / 3,
        im: w0w2.im / 3 + (2 * w1Sq.im) / 3,
      },
      cMul(w1, w2),
      cMul(w2, w2),
    ];

    const qCtrl: Vec2[] = [{ x: 0, y: 0 }];
    for (let k = 0; k < 5; k++) {
      const prev = qCtrl[k];
      qCtrl.push({ x: prev.x + h[k].re / 5, y: prev.y + h[k].im / 5 });
    }
    const hVecs: Vec2[] = h.map((c) => ({ x: c.re, y: c.im }));

    // Exact degree-4 Bernstein speed polynomial sigma(t) = |w(t)|^2
    const sigma0 = u0 * u0 + v0 * v0;
    const sigma1 = u0 * u1 + v0 * v1;
    const sigma2 = (u0 * u2 + v0 * v2) / 3 + (2 * (u1 * u1 + v1 * v1)) / 3;
    const sigma3 = u1 * u2 + v1 * v2;
    const sigma4 = u2 * u2 + v2 * v2;
    const exactArcLengthMm = (sigma0 + sigma1 + sigma2 + sigma3 + sigma4) / 5;

    // Exact Hermite cubic subdivision of the degree-5 PH polynomial -> ultra-tight arc-length fidelity
    const segCount = Math.max(6, Math.min(24, options?.maxSegments ?? 12));
    const spine: CubicBezier[] = new Array(segCount);
    const dt = 1 / segCount;
    for (let i = 0; i < segCount; i++) {
      const tA = i * dt;
      const tB = (i + 1) * dt;
      const pA = evalBernsteinVec(qCtrl, tA);
      const pB = evalBernsteinVec(qCtrl, tB);
      const dA = evalBernsteinVec(hVecs, tA);
      const dB = evalBernsteinVec(hVecs, tB);
      spine[i] = {
        p0: pA,
        p1: addVec(pA, scaleVec(dA, dt / 3)),
        p2: subVec(pB, scaleVec(dB, dt / 3)),
        p3: pB,
      };
    }

    const lutLen = buildSpineArcLut(spine).totalLen;

    return buildGeneratedCurveResult(
      'pythagorean-hodograph',
      spine,
      {
        degree: 5,
        exactArcLengthMm,
        lutArcLengthMm: lutLen,
        arcLengthErrorMm: Math.abs(lutLen - exactArcLengthMm),
        sigmaBernstein: [sigma0, sigma1, sigma2, sigma3, sigma4],
        hodographPoly: { u: [u0, u1, u2], v: [v0, v1, v2] },
        quinticControlPoints: qCtrl,
      },
      options,
    );
  },
};

// ---------------------------------------------------------------------------
// Open Extensible CurveGeneratorRegistry
// ---------------------------------------------------------------------------

const curveGeneratorRegistry = new Map<string, CurveGeneratorDescriptor>();

export function registerCurveGenerator(
  descriptor: CurveGeneratorDescriptor,
): void {
  if (!descriptor || typeof descriptor.id !== 'string' || !descriptor.id.trim()) {
    throw new Error('Curve generator descriptor must have a non-empty string id');
  }
  curveGeneratorRegistry.set(descriptor.id, descriptor);
}

export function unregisterCurveGenerator(id: string): boolean {
  return curveGeneratorRegistry.delete(id);
}

export function getCurveGenerator(
  id: string,
): CurveGeneratorDescriptor | undefined {
  return curveGeneratorRegistry.get(id);
}

export function listCurveGenerators(): CurveGeneratorDescriptor[] {
  return Array.from(curveGeneratorRegistry.values());
}

export function getCurveGeneratorDefaults(
  id: string,
): Record<string, unknown> {
  const desc = curveGeneratorRegistry.get(id);
  if (!desc) return {};
  const defaults: Record<string, unknown> = {};
  for (const field of desc.paramSchema) {
    defaults[field.key] = field.default;
  }
  return defaults;
}

export function getCurveGeneratorPresetDefaults(
  id: string,
  preset: string,
): Record<string, unknown> {
  const desc = curveGeneratorRegistry.get(id);
  if (!desc) return {};
  return {
    ...getCurveGeneratorDefaults(id),
    ...(desc.presetDefaults?.[preset] ?? {}),
    preset,
  };
}

export function generateCurve(
  id: string,
  params: Record<string, unknown> = {},
  options?: CurveGenerateOptions,
): GeneratedCurveResult {
  const desc = curveGeneratorRegistry.get(id);
  if (!desc) {
    throw new Error(`Unknown curve generator "${id}"`);
  }
  const baseDefaults = getCurveGeneratorDefaults(id);
  const presetKey =
    typeof params.preset === 'string' && params.preset.length > 0
      ? params.preset
      : typeof baseDefaults.preset === 'string'
        ? baseDefaults.preset
        : undefined;
  const presetOverrides =
    presetKey && desc.presetDefaults?.[presetKey]
      ? desc.presetDefaults[presetKey]
      : {};
  const mergedParams: Record<string, unknown> = {
    ...baseDefaults,
    ...presetOverrides,
  };
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined) {
      mergedParams[key] = val;
    }
  }
  return desc.generate(mergedParams, options);
}

// Register all 8 built-in curve generators on module load
registerCurveGenerator(bezierControlGenerator);
registerCurveGenerator(hobbySplineGenerator);
registerCurveGenerator(catmullRomGenerator);
registerCurveGenerator(bsplineNurbsGenerator);
registerCurveGenerator(cesaroCurvatureGenerator);
registerCurveGenerator(parametricEquationGenerator);
registerCurveGenerator(vectorFieldStreamlineGenerator);
registerCurveGenerator(pythagoreanHodographGenerator);

// ---------------------------------------------------------------------------
// What every line has: one name for the same quantity (list 149)
// ---------------------------------------------------------------------------

/**
 * The names the families use for the same quantity, in the order they are looked for.
 * How long a line is depends on `lengthMm` in one family, on `maxLengthMm`, `spanMm`,
 * `scaleMm` or a plain scale in others; the direction it starts with has four names too.
 * A new family that uses one of these names is recognised with no other step; one that
 * uses another name declares it in `commonParams`.
 */
export const COMMON_CURVE_PARAM_NAMES: Record<CommonCurveRole, readonly string[]> = {
  length: ['lengthMm', 'maxLengthMm', 'spanMm', 'scaleMm', 'lengthScale', 'scale'],
  startAngle: ['startAngleDeg', 'initialAngleDeg', 'rootAngleDeg', 'launchAngleDeg'],
};

/** The parameter that plays `role` in a family, or `null` when the family has none. */
export function commonCurveParam(familyId: string, role: CommonCurveRole): string | null {
  const desc = getCurveGenerator(familyId);
  if (!desc) return null;
  const declared = desc.commonParams?.[role];
  if (declared && desc.paramSchema.some((f) => f.key === declared)) return declared;
  for (const name of COMMON_CURVE_PARAM_NAMES[role]) {
    if (desc.paramSchema.some((f) => f.key === name && typeof f.default === 'number')) return name;
  }
  return null;
}

/** A parameter as a plain number: itself, or the fixed part of a value that varies (`{ fisso }`). */
function plainNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (value && typeof value === 'object' && typeof (value as { fisso?: unknown }).fisso === 'number') {
    return (value as { fisso: number }).fisso;
  }
  return undefined;
}

/** How long the line of a family comes out, in mm, with the plain numbers of `params`; `null` if it cannot be drawn. */
function drawnLengthMm(familyId: string, params: Readonly<Record<string, unknown>>): number | null {
  try {
    const plain: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) plain[k] = plainNumber(v) ?? v;
    const length = spineArcLength(generateCurve(familyId, plain, {}).spine);
    return Number.isFinite(length) && length > 1e-6 ? length : null;
  } catch {
    return null;
  }
}

/**
 * The parameters a line keeps when its family changes: how long it is and which way it
 * starts, written under the names of the new family (list 149).
 *
 * - The direction is the one the old family was using (written, or its own default).
 * - The length is the one the old line really has on the sheet. Where the new family has a
 *   true length it gets that number; where it has a span or a scale, that is set so that
 *   the new line comes out as long as the old one (measured, a few tries).
 * - A value that varies from copy to copy is carried as it is between two true lengths or
 *   two directions; a plain number stays inside the range of the new family.
 * - What the new family does not have is left out.
 */
export function carryCommonCurveParams(
  fromFamilyId: string,
  fromParams: Readonly<Record<string, unknown>> | undefined,
  toFamilyId: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const from = getCurveGenerator(fromFamilyId);
  const to = getCurveGenerator(toFamilyId);
  if (!from || !to) return out;
  const inRange = (key: string, value: number): number => {
    const field = to.paramSchema.find((f) => f.key === key);
    return Math.max(field?.min ?? -Infinity, Math.min(field?.max ?? Infinity, value));
  };

  const fromAngle = commonCurveParam(fromFamilyId, 'startAngle');
  const toAngle = commonCurveParam(toFamilyId, 'startAngle');
  if (fromAngle && toAngle) {
    const written = fromParams?.[fromAngle];
    const value = written !== undefined ? written : from.paramSchema.find((f) => f.key === fromAngle)?.default;
    if (typeof value === 'number') out[toAngle] = inRange(toAngle, value);
    else if (value !== undefined) out[toAngle] = value;
  }

  const fromLength = commonCurveParam(fromFamilyId, 'length');
  const toLength = commonCurveParam(toFamilyId, 'length');
  if (toLength) {
    const TRUE_LENGTHS = ['lengthMm', 'maxLengthMm'];
    const written = fromLength ? fromParams?.[fromLength] : undefined;
    if (written !== undefined && typeof written !== 'number' && fromLength && TRUE_LENGTHS.includes(fromLength) && TRUE_LENGTHS.includes(toLength)) {
      out[toLength] = written;
      return out;
    }
    // A length written as a number is the length: no need to measure it back from the drawing.
    const target =
      typeof written === 'number' && Number.isFinite(written) && fromLength && TRUE_LENGTHS.includes(fromLength)
        ? written
        : drawnLengthMm(fromFamilyId, fromParams ?? {});
    if (target !== null) {
      // A family with a true length gets the number. One with a span or a scale is resized
      // whole: every measure in mm it has grows or shrinks together, so its shape stays its own.
      const sizes = TRUE_LENGTHS.includes(toLength)
        ? [toLength]
        : to.paramSchema.filter((f) => typeof f.default === 'number' && (f.key === toLength || f.unit === 'mm' || /Mm$/.test(f.key))).map((f) => f.key);
      const starts = new Map(sizes.map((key) => [key, to.paramSchema.find((f) => f.key === key)!.default as number]));
      const sized = (factor: number): Record<string, number> =>
        Object.fromEntries(sizes.map((key) => [key, inRange(key, TRUE_LENGTHS.includes(toLength) ? target * factor : starts.get(key)! * factor)]));
      let factor = 1;
      for (let i = 0; i < 8; i++) {
        const drawn = drawnLengthMm(toFamilyId, { ...out, ...sized(factor) });
        if (drawn === null || Math.abs(drawn - target) < 0.05) break;
        factor *= target / drawn;
      }
      for (const [key, value] of Object.entries(sized(factor))) out[key] = Math.round(value * 1000) / 1000;
    }
  }
  return out;
}
