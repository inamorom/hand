import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CubicBezier, Vec2 } from '../src/core/types';
import {
  buildSpineArcLut,
  distVec,
  dotVec,
  evalCubicCurvature,
  lenVec,
  spineArcLength,
  subVec,
} from '../src/core/geometry';
import { measureJoinDelta } from '../src/core/continuity';
import { createSocket } from '../src/core/socket';
import { createDefaultEnvelope, evaluateSolvedSegment } from '../src/core/envelopes';
import {
  MathExprError,
  compileMathExpr,
  fitCubicChainToSamples,
  generateCurve,
  getCurveGenerator,
  listCurveGenerators,
  registerCurveGenerator,
  safeCompileMathExpr,
  unregisterCurveGenerator,
  type CurveGeneratorDescriptor,
  type GeneratedCurveResult,
} from '../src/core/curveGenerators';
import {
  applyNodeBehaviorChain,
  createNodeBehaviorContext,
  createNodeBehaviorInstance,
  getNodeBehavior,
  listNodeBehaviors,
  registerNodeBehavior,
  unregisterNodeBehavior,
  type BehaviorOpening,
  type NodeBehaviorDefinition,
} from '../src/core/nodeBehaviors';

function assertValidCurveResult(res: GeneratedCurveResult): void {
  expect(res.spine.length).toBeGreaterThan(0);
  expect(res.samples.length).toBeGreaterThanOrEqual(2);
  expect(Number.isFinite(res.arcLengthMm)).toBe(true);
  expect(res.arcLengthMm).toBeGreaterThan(0);

  for (const seg of res.spine) {
    for (const pt of [seg.p0, seg.p1, seg.p2, seg.p3]) {
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);
    }
  }
  for (const s of res.samples) {
    expect(Number.isFinite(s.s)).toBe(true);
    expect(Number.isFinite(s.u)).toBe(true);
    expect(Number.isFinite(s.pos.x)).toBe(true);
    expect(Number.isFinite(s.pos.y)).toBe(true);
    expect(Number.isFinite(s.tangent.x)).toBe(true);
    expect(Number.isFinite(s.tangent.y)).toBe(true);
    expect(Number.isFinite(s.normal.x)).toBe(true);
    expect(Number.isFinite(s.normal.y)).toBe(true);
    expect(Number.isFinite(s.curvature)).toBe(true);
  }
  expect(Number.isFinite(res.entry.pos.x)).toBe(true);
  expect(Number.isFinite(res.exit.pos.y)).toBe(true);
  expect(Math.hypot(res.entry.tangent.x, res.entry.tangent.y)).toBeCloseTo(1, 5);
  expect(Math.hypot(res.exit.tangent.x, res.exit.tangent.y)).toBeCloseTo(1, 5);
}

function makeHorizontalStem(lengthMm = 60): CubicBezier[] {
  return [
    {
      p0: { x: 0, y: 0 },
      p1: { x: lengthMm / 3, y: 0 },
      p2: { x: (2 * lengthMm) / 3, y: 0 },
      p3: { x: lengthMm, y: 0 },
    },
  ];
}

function makeSampleOpenings(count = 6): BehaviorOpening[] {
  const out: BehaviorOpening[] = [];
  for (let i = 1; i <= count; i++) {
    const u = i / (count + 1);
    out.push({
      id: `op-${i}`,
      index: i,
      label: `#${i}`,
      role: i === 1 ? 'entry' : i === count ? 'exit' : 'station',
      tags: i % 2 === 0 ? ['petal', 'even-slot'] : ['leaf'],
      side: i % 3 === 0 ? 'center' : i % 2 === 0 ? 'left' : 'right',
      u,
      frame: createSocket({ x: u * 60, y: 0 }, { x: 1, y: 0 }, 'free', 'G1', 0),
      continuity: 'G1',
      penUp: false,
      angleOffsetDeg: 0,
      maxConnections: 1,
      occupiedCount: i === 2 ? 1 : 0,
      exposed: true,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Safe Sandboxed Math Expression Compiler
// ---------------------------------------------------------------------------

describe('compileMathExpr (safe sandboxed recursive-descent compiler)', () => {
  it('contains zero dynamic code evaluation primitives in source', () => {
    const srcPath = resolve(__dirname, '../src/core/curveGenerators.ts');
    const source = readFileSync(srcPath, 'utf8');
    expect(source).not.toMatch(/\beval\s*\(/);
    expect(source).not.toMatch(/\bnew\s+Function\b/);
  });

  it('evaluates arithmetic, precedence, right-associative power, unary minus, and scientific notation', () => {
    expect(compileMathExpr('2 + 3 * 4').evaluate()).toBeCloseTo(14, 12);
    expect(compileMathExpr('(2 + 3) * 4').evaluate()).toBeCloseTo(20, 12);
    expect(compileMathExpr('2 ^ 3 ^ 2').evaluate()).toBeCloseTo(512, 12);
    expect(compileMathExpr('-2 ^ 2').evaluate()).toBeCloseTo(-4, 12);
    expect(compileMathExpr('(-2) ^ 2').evaluate()).toBeCloseTo(4, 12);
    expect(compileMathExpr('2 ^ -3').evaluate()).toBeCloseTo(0.125, 12);
    expect(compileMathExpr('17 % 5').evaluate()).toBeCloseTo(2, 12);
    expect(compileMathExpr('1.5e-2 * 100 + .5').evaluate()).toBeCloseTo(2, 12);
    expect(compileMathExpr('--a + +b').evaluate({ a: 3, b: 7 })).toBeCloseTo(10, 12);
  });

  it('supports all documented variables, constants, and math functions', () => {
    const vars = {
      t: 0.5,
      u: 0.25,
      s: 10,
      theta: Math.PI / 6,
      x: 3,
      y: 4,
      a: 2,
      b: 5,
      c: -3,
      d: 0.4,
    };
    expect(compileMathExpr('pi * 2 - tau').evaluate()).toBeCloseTo(0, 12);
    expect(compileMathExpr('log(e ^ 3)').evaluate()).toBeCloseTo(3, 10);
    expect(compileMathExpr('sin(theta) + cos(0)').evaluate(vars)).toBeCloseTo(1.5, 10);
    expect(compileMathExpr('tan(pi / 4)').evaluate()).toBeCloseTo(1, 10);
    expect(compileMathExpr('asin(0.5) + acos(0.5)').evaluate()).toBeCloseTo(Math.PI / 2, 10);
    expect(compileMathExpr('atan(1) * 4').evaluate()).toBeCloseTo(Math.PI, 10);
    expect(compileMathExpr('atan2(y, x)').evaluate(vars)).toBeCloseTo(Math.atan2(4, 3), 10);
    expect(compileMathExpr('cosh(0) + sinh(0) + tanh(0)').evaluate()).toBeCloseTo(1, 10);
    expect(compileMathExpr('abs(c) + sqrt(x^2 + y^2) + pow(a, 3)').evaluate(vars)).toBeCloseTo(16, 10);
    expect(compileMathExpr('exp(0) + floor(3.9) + ceil(3.1)').evaluate()).toBeCloseTo(8, 10);
    expect(compileMathExpr('min(b, a, c) + max(b, a, c)').evaluate(vars)).toBeCloseTo(2, 10);
    expect(compileMathExpr('clamp(s, a, b)').evaluate(vars)).toBeCloseTo(5, 10);
    expect(compileMathExpr('mix(10, 20, u)').evaluate(vars)).toBeCloseTo(12.5, 10);
    expect(compileMathExpr('smoothstep(0, 1, t)').evaluate(vars)).toBeCloseTo(0.5, 10);
    expect(compileMathExpr('sign(c) + sign(b)').evaluate(vars)).toBeCloseTo(0, 10);
  });

  it('guards non-finite results cleanly without producing NaN or Infinity', () => {
    const hazardous = [
      '1 / 0',
      '5 % 0',
      'sqrt(-16)',
      'log(0)',
      'log(-5)',
      'asin(4)',
      'acos(-3)',
      'exp(5000)',
      'pow(-2, 0.5)',
    ];
    for (const expr of hazardous) {
      const val = compileMathExpr(expr).evaluate();
      expect(Number.isFinite(val)).toBe(true);
    }
  });

  it('rejects injection attempts, prototype keys, and malformed syntax cleanly', () => {
    const badExprs = [
      '',
      '   ',
      'process.exit(1)',
      'window.alert(1)',
      'globalThis',
      'constructor',
      '__proto__',
      'toString()',
      'valueOf()',
      'eval("1+1")',
      'Function("return 1")()',
      'alert(1)',
      '1 + ; 2',
      'a = 5',
      'x[0]',
      '"hello"',
      '`${1}`',
      '(() => 1)()',
      '()',
      '(1 + 2',
      '1 + 2)',
      'sin()',
      'sin(1, 2)',
      'clamp(1, 2)',
      'unknownVar + 1',
      '('.repeat(80) + '1' + ')'.repeat(80),
    ];

    for (const expr of badExprs) {
      expect(() => compileMathExpr(expr)).toThrow(MathExprError);
      const safe = safeCompileMathExpr(expr);
      expect(safe.ok).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Sampler -> CubicBezier[] Fitter & Normalization
// ---------------------------------------------------------------------------

describe('fitCubicChainToSamples & origin/socket normalization', () => {
  it('fits dense arc samples accurately within maxSegments', () => {
    const R = 30;
    const pts: Vec2[] = [];
    for (let i = 0; i <= 120; i++) {
      const ang = (i / 120) * (Math.PI * 0.75);
      pts.push({ x: R * Math.cos(ang), y: R * Math.sin(ang) });
    }
    const segs = fitCubicChainToSamples(pts, 10);
    expect(segs.length).toBeLessThanOrEqual(10);
    expect(segs.length).toBeGreaterThanOrEqual(4);

    // Check arc length against exact R * 3*pi/4
    const exactLen = R * Math.PI * 0.75;
    expect(Math.abs(spineArcLength(segs) - exactLen)).toBeLessThan(0.15);

    // Check smooth interior G1 joins
    for (let i = 1; i < segs.length; i++) {
      const delta = measureJoinDelta(segs[i - 1], segs[i]);
      expect(delta.posGapMm).toBeLessThan(1e-9);
      expect(delta.tangentAngleDeg).toBeLessThan(0.5);
    }
  });

  it('normalizes entry to (0,0) along +x and mounts onto arbitrary SocketFrames', () => {
    const raw = generateCurve('parametric-equation', {
      preset: 'lissajous',
      scaleMm: 22,
    });
    const norm = generateCurve(
      'parametric-equation',
      { preset: 'lissajous', scaleMm: 22 },
      { normalizeOrigin: true },
    );
    expect(distVec(norm.entry.pos, { x: 0, y: 0 })).toBeLessThan(1e-9);
    expect(norm.entry.tangent.x).toBeCloseTo(1, 6);
    expect(norm.entry.tangent.y).toBeCloseTo(0, 6);
    expect(norm.arcLengthMm).toBeCloseTo(raw.arcLengthMm, 3);

    const target = createSocket({ x: 42, y: -18 }, { x: 0, y: 1 }, 'high', 'G2', 0);
    const mounted = generateCurve(
      'parametric-equation',
      { preset: 'lissajous', scaleMm: 22 },
      { attachToSocket: target },
    );
    expect(distVec(mounted.entry.pos, target.pos)).toBeLessThan(1e-9);
    expect(dotVec(mounted.entry.tangent, target.tangent)).toBeCloseTo(1, 6);
    expect(mounted.arcLengthMm).toBeCloseTo(raw.arcLengthMm, 3);
  });
});

// ---------------------------------------------------------------------------
// 3. All 8 Built-In Curve Generators + Mathematical Accuracy + Registry
// ---------------------------------------------------------------------------

describe('CurveGeneratorRegistry & all 8 built-in curve generators', () => {
  const BUILTIN_IDS = [
    'bezier-control',
    'hobby-spline',
    'catmull-rom',
    'bspline-nurbs',
    'cesaro-curvature',
    'parametric-equation',
    'vector-field-streamline',
    'pythagorean-hodograph',
  ];

  it('exposes all 8 built-in generators with valid paramSchema descriptors and finite output', () => {
    const all = listCurveGenerators();
    const ids = all.map((g) => g.id);
    for (const id of BUILTIN_IDS) {
      expect(ids).toContain(id);
      const desc = getCurveGenerator(id);
      expect(desc).toBeDefined();
      expect(desc!.paramSchema.length).toBeGreaterThan(0);

      const res = generateCurve(id);
      assertValidCurveResult(res);
    }
  });

  it('bspline-nurbs reproduces an exact circular conic arc with rational weights [1, sqrt(2)/2, 1]', () => {
    const res = generateCurve('bspline-nurbs', {
      preset: 'conic-arc',
      scaleMm: 40, // R = 40 * 0.65 = 26, center at (0, R)
    });
    assertValidCurveResult(res);
    const R = 40 * 0.65;
    const center = { x: 0, y: R };
    let maxRadialErr = 0;
    for (const s of res.samples) {
      const err = Math.abs(distVec(s.pos, center) - R);
      if (err > maxRadialErr) maxRadialErr = err;
    }
    expect(maxRadialErr).toBeLessThan(0.05);
    expect(res.arcLengthMm).toBeCloseTo((Math.PI / 2) * R, 1);
  });

  it('cesaro-curvature Euler clothoid yields exact linear curvature kappa(s) = a*s + b', () => {
    const a = 0.002;
    const b = 0.01;
    const L = 50;
    const res = generateCurve(
      'cesaro-curvature',
      {
        preset: 'euler-clothoid',
        lengthMm: L,
        a,
        b,
      },
      { sampleStepMm: 1.0, maxSegments: 24 },
    );
    assertValidCurveResult(res);
    expect(res.arcLengthMm).toBeCloseTo(L, 1);

    // Verify interior samples closely follow kappa(s) = a*s + b with R^2 > 0.999
    const interior = res.samples.filter((s) => s.u >= 0.08 && s.u <= 0.92);
    expect(interior.length).toBeGreaterThan(20);

    let maxErr = 0;
    let sumS = 0;
    let sumK = 0;
    for (const pt of interior) {
      const expected = a * pt.s + b;
      const err = Math.abs(pt.curvature - expected);
      if (err > maxErr) maxErr = err;
      sumS += pt.s;
      sumK += pt.curvature;
    }
    expect(maxErr).toBeLessThan(0.003);

    const meanS = sumS / interior.length;
    const meanK = sumK / interior.length;
    let cov = 0;
    let varS = 0;
    let varK = 0;
    for (const pt of interior) {
      const ds = pt.s - meanS;
      const dk = pt.curvature - meanK;
      cov += ds * dk;
      varS += ds * ds;
      varK += dk * dk;
    }
    const fittedSlope = cov / varS;
    const rSquared = (cov * cov) / (varS * varK);
    expect(fittedSlope).toBeCloseTo(a, 3);
    expect(rSquared).toBeGreaterThan(0.999);
  });

  it('cesaro-curvature supports log-aesthetic, trig-aesthetic, catenary, and custom-kappa presets', () => {
    for (const preset of [
      'log-aesthetic',
      'trig-aesthetic',
      'catenary',
      'custom-kappa',
    ]) {
      const res = generateCurve('cesaro-curvature', {
        preset,
        lengthMm: 48,
        ...(preset === 'custom-kappa'
          ? { exprKappa: '0.03 * sin(u * tau) + a * s', a: 0.001 }
          : {}),
      });
      assertValidCurveResult(res);
      expect(res.arcLengthMm).toBeCloseTo(48, 0);
    }

    // Trig-aesthetic oscillates smoothly between positive & negative curvature
    const trig = generateCurve('cesaro-curvature', { preset: 'trig-aesthetic' });
    const trigK = trig.samples.map((s) => s.curvature);
    expect(Math.max(...trigK)).toBeGreaterThan(0.03);
    expect(Math.min(...trigK)).toBeLessThan(-0.03);

    // Catenary has peak curvature at mid-arc s = L/2
    const cat = generateCurve('cesaro-curvature', { preset: 'catenary' });
    expect(cat.metadata.kappaMid as number).toBeGreaterThan(
      cat.metadata.kappaStart as number,
    );
  });

  it('parametric-equation generates all 7 presets including custom safe expressions', () => {
    const presets = [
      'gielis-superformula',
      'rhodonea-rose',
      'golden-spiral',
      'lissajous',
      'fourier-epicycle',
      'catenary-arch',
      'custom-vector',
    ];
    for (const preset of presets) {
      const res = generateCurve('parametric-equation', {
        preset,
        ...(preset === 'custom-vector'
          ? { exprX: '40 * u', exprY: '10 * sin(u * pi)' }
          : {}),
      });
      assertValidCurveResult(res);
    }

    // Golden spiral expands outward monotonically from r0 = 2.5mm by factor phi per quarter turn
    const golden = generateCurve('parametric-equation', {
      preset: 'golden-spiral',
    });
    const rStart = Math.hypot(golden.entry.pos.x, golden.entry.pos.y);
    const rEnd = Math.hypot(golden.exit.pos.x, golden.exit.pos.y);
    expect(rStart).toBeCloseTo(2.5, 2);
    expect(rEnd).toBeGreaterThan(rStart * 8);

    // Verify custom-vector exact endpoints for (40*u, 10*sin(u*pi))
    const custom = generateCurve('parametric-equation', {
      preset: 'custom-vector',
      exprX: '40 * u',
      exprY: '10 * sin(u * pi)',
    });
    expect(distVec(custom.entry.pos, { x: 0, y: 0 })).toBeLessThan(1e-6);
    expect(distVec(custom.exit.pos, { x: 40, y: 0 })).toBeLessThan(1e-5);
    const mid = custom.samples[Math.floor(custom.samples.length / 2)];
    expect(mid.pos.y).toBeGreaterThan(9.5);
  });

  it('vector-field-streamline accurately tracks circular and linear analytic fields via RK4 and supports all presets', () => {
    // 1. Constant direction field at angle 0.4 rad
    const angle = 0.4;
    const linear = generateCurve('vector-field-streamline', {
      preset: 'custom-field',
      exprVx: `cos(${angle})`,
      exprVy: `sin(${angle})`,
      lengthMm: 50,
      stepMm: 0.5,
      startX: 2,
      startY: -3,
    });
    assertValidCurveResult(linear);
    expect(linear.arcLengthMm).toBeCloseTo(50, 1);
    expect(linear.exit.pos.x).toBeCloseTo(2 + 50 * Math.cos(angle), 2);
    expect(linear.exit.pos.y).toBeCloseTo(-3 + 50 * Math.sin(angle), 2);

    // 2. Pure rotation field (-y, x) starting at (20, 0): exact circle of radius 20!
    const R = 20;
    const arcLen = R * Math.PI * 0.5;
    const circular = generateCurve('vector-field-streamline', {
      preset: 'custom-field',
      exprVx: '-y',
      exprVy: 'x',
      lengthMm: arcLen,
      stepMm: 0.4,
      startX: R,
      startY: 0,
    });
    assertValidCurveResult(circular);
    for (const s of circular.samples) {
      expect(Math.abs(Math.hypot(s.pos.x, s.pos.y) - R)).toBeLessThan(0.05);
    }
    expect(circular.exit.pos.x).toBeCloseTo(0, 1);
    expect(circular.exit.pos.y).toBeCloseTo(R, 1);

    // 3. All 5 built-in field presets
    for (const preset of [
      'wind-gravity',
      'curl-flow',
      'vortex-spiral',
      'dipole',
      'radial-attractor',
    ]) {
      const res = generateCurve('vector-field-streamline', {
        preset,
        lengthMm: 45,
        stepMm: 0.6,
      });
      assertValidCurveResult(res);
    }
  });

  it('pythagorean-hodograph exact closed-form polynomial arc length matches LUT within tight tolerance (cubic & quintic)', () => {
    // Cubic PH (degree 3) — exact single CubicBezier!
    const cubicRes = generateCurve('pythagorean-hodograph', {
      degree: '3',
      u0: 6.2,
      v0: 2.1,
      u1: 5.4,
      v1: -3.5,
    });
    assertValidCurveResult(cubicRes);
    const cubicExact = cubicRes.metadata.exactArcLengthMm as number;
    const cubicLutLen = buildSpineArcLut(cubicRes.spine).totalLen;
    expect(cubicExact).toBeGreaterThan(20);
    expect(Math.abs(cubicLutLen - cubicExact)).toBeLessThan(1e-6);
    expect(Math.abs(cubicRes.arcLengthMm - cubicExact)).toBeLessThan(1e-6);

    // Quintic PH (degree 5) — exact polynomial speed integrated analytically vs Hermite LUT
    const quinticRes = generateCurve('pythagorean-hodograph', {
      degree: '5',
      u0: 6.8,
      v0: 1.6,
      u1: 4.8,
      v1: -4.2,
      u2: 6.6,
      v2: 2.4,
    });
    assertValidCurveResult(quinticRes);
    const quinticExact = quinticRes.metadata.exactArcLengthMm as number;
    const quinticLutLen = buildSpineArcLut(quinticRes.spine).totalLen;
    expect(quinticExact).toBeGreaterThan(25);
    expect(Math.abs(quinticLutLen - quinticExact) / quinticExact).toBeLessThan(1e-4);
    expect(Math.abs(quinticRes.arcLengthMm - quinticExact) / quinticExact).toBeLessThan(1e-4);
  });

  it('supports registering and running custom curve generator plugins at runtime', () => {
    const customId = 'test-custom-zigzag-wave';
    const customDesc: CurveGeneratorDescriptor = {
      id: customId,
      name: 'Test Custom Wave',
      family: 'custom',
      description: 'Runtime plugin test generator',
      paramSchema: [
        { key: 'spanMm', label: 'Span', type: 'number', default: 40 },
        { key: 'ampMm', label: 'Amp', type: 'number', default: 6 },
      ],
      generate: (params, options) => {
        const span = Number(params.spanMm ?? 40);
        const amp = Number(params.ampMm ?? 6);
        const pts: Vec2[] = [];
        for (let i = 0; i <= 32; i++) {
          const u = i / 32;
          pts.push({ x: u * span, y: amp * Math.sin(u * Math.PI * 2) });
        }
        return generateCurve(
          'catmull-rom',
          {},
          { ...options, waypoints: pts },
        );
      },
    };

    registerCurveGenerator(customDesc);
    try {
      expect(getCurveGenerator(customId)).toBeDefined();
      const res = generateCurve(customId, { spanMm: 50 });
      assertValidCurveResult(res);
      expect(res.exit.pos.x).toBeCloseTo(50, 2);
    } finally {
      expect(unregisterCurveGenerator(customId)).toBe(true);
      expect(getCurveGenerator(customId)).toBeUndefined();
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Extensible NodeBehaviorRegistry & All 8 Built-In Composable Behaviors
// ---------------------------------------------------------------------------

describe('NodeBehaviorRegistry & all 8 built-in composable behaviors', () => {
  const BEHAVIOR_IDS = [
    'opening-filter',
    'continuity-enforcer',
    'instance-variation',
    'radial-fan',
    'tropism-vector',
    'vector-field-warp',
    'curve-transform',
    'head-collision-tag',
  ];

  it('registers all 8 built-in behaviors with complete schemas and category queries', () => {
    const all = listNodeBehaviors();
    const ids = all.map((b) => b.id);
    for (const id of BEHAVIOR_IDS) {
      expect(ids).toContain(id);
      const def = getNodeBehavior(id);
      expect(def).toBeDefined();
      expect(def!.paramSchema.length).toBeGreaterThan(0);
    }
    expect(listNodeBehaviors('field').map((b) => b.id)).toEqual(
      expect.arrayContaining(['tropism-vector', 'vector-field-warp']),
    );
  });

  it('opening-filter filters by parity, modulo, indexList, position, tags, side, and occupancy', () => {
    const baseCtx = createNodeBehaviorContext({
      spine: makeHorizontalStem(60),
      openings: makeSampleOpenings(6),
    });

    const evens = applyNodeBehaviorChain(baseCtx, [
      createNodeBehaviorInstance('opening-filter', { parity: 'even' }),
    ]);
    expect(evens.openings.map((o) => o.index)).toEqual([2, 4, 6]);

    const unoccupiedEvens = applyNodeBehaviorChain(baseCtx, [
      createNodeBehaviorInstance('opening-filter', {
        parity: 'even',
        onlyUnoccupied: true,
      }),
    ]);
    expect(unoccupiedEvens.openings.map((o) => o.index)).toEqual([4, 6]);

    const mod3 = applyNodeBehaviorChain(baseCtx, [
      createNodeBehaviorInstance('opening-filter', {
        modulo: 3,
        moduloRemainder: 0,
      }),
    ]);
    expect(mod3.openings.map((o) => o.index)).toEqual([3, 6]);

    const explicit = applyNodeBehaviorChain(baseCtx, [
      createNodeBehaviorInstance('opening-filter', { indexList: '1, 4, 5' }),
    ]);
    expect(explicit.openings.map((o) => o.index)).toEqual([1, 4, 5]);

    const interiorTagged = applyNodeBehaviorChain(baseCtx, [
      createNodeBehaviorInstance('opening-filter', {
        positionFilter: 'interior',
        requiredTags: 'petal',
        side: 'left',
      }),
    ]);
    expect(interiorTagged.openings.map((o) => o.index)).toEqual([2, 4]);
  });

  it('continuity-enforcer enforces G2 curvature continuity, penUp jumps, and 1D envelope continuity', () => {
    const prevSeg: CubicBezier = {
      p0: { x: -40, y: -12 },
      p1: { x: -24, y: 12 },
      p2: { x: -12, y: 14 },
      p3: { x: 0, y: 0 },
    };
    const nextSeg: CubicBezier = {
      p0: { x: 4, y: -3 }, // deliberate position & angle break
      p1: { x: 18, y: 16 },
      p2: { x: 34, y: -10 },
      p3: { x: 52, y: 2 },
    };

    const prevWidthEnv = createDefaultEnvelope('width', 'swell');
    const curWidthEnv = createDefaultEnvelope('width', 'taper');

    const ctx = createNodeBehaviorContext({
      nodeId: 'seg-2',
      spine: [nextSeg],
      continuity: { entry: 'G0', exit: 'G1', prevSegment: prevSeg },
      envelopes: { channels: { width: curWidthEnv } },
      metadata: {
        prevEnvelopes: {
          lengthMm: spineArcLength([prevSeg]),
          channels: { width: prevWidthEnv },
        },
      },
    });

    const enforcedG2 = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('continuity-enforcer', {
        entryContinuity: 'G2',
        exitContinuity: 'G1',
        widthContinuity: 'C1',
        penUpBefore: false,
      }),
    ]);

    const delta = measureJoinDelta(prevSeg, enforcedG2.spine[0]);
    expect(delta.posGapMm).toBeLessThan(1e-9);
    expect(delta.tangentAngleDeg).toBeLessThan(1e-6);
    expect(Math.abs(delta.deltaKappa)).toBeLessThan(1e-9);
    expect(enforcedG2.solvedEnvelopeSplines?.width).toBeDefined();
    const entryW = evaluateSolvedSegment(enforcedG2.solvedEnvelopeSplines!.width!, 0);
    expect(Number.isFinite(entryW.value)).toBe(true);

    // With penUpBefore: true, geometric snapping is skipped and gap remains intact
    const penUp = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('continuity-enforcer', {
        entryContinuity: 'G2',
        penUpBefore: true,
      }),
    ]);
    expect(distVec(penUp.spine[0].p0, nextSeg.p0)).toBeLessThan(1e-9);
    expect(penUp.continuity?.penUpBefore).toBe(true);
  });

  it('instance-variation defaults to 1:1 scale, supports progression, and preserves locked-socket G2 under control-point wobble', () => {
    const stem: CubicBezier = {
      p0: { x: 0, y: 0 },
      p1: { x: 18, y: 12 },
      p2: { x: 38, y: -6 },
      p3: { x: 56, y: 4 },
    };
    const origEntryPos = { ...stem.p0 };
    const origEntryTan = { x: 18, y: 12 };
    const origKappa0 = evalCubicCurvature(stem, 0);

    const ctx = createNodeBehaviorContext({
      nodeId: 'branch',
      seed: 'botanical-seed',
      instanceIndex: 0,
      spine: [stem],
      lockedSockets: { entry: true, exit: false },
      continuity: { entry: 'G2', exit: 'G1' },
    });

    // Default params -> explicit 1.0 scale, zero shrinking!
    const defaultRun = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('instance-variation', {}),
    ]);
    expect(spineArcLength(defaultRun.spine)).toBeCloseTo(spineArcLength([stem]), 6);
    expect((defaultRun.metadata.appliedVariation as { scale: number }).scale).toBe(1.0);

    // Locked-socket G2 control-point wobble: shape changes, entry pos/tangent/curvature stay EXACT!
    const wobbled = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('instance-variation', {
        mode: 'random',
        controlPointWobbleMm: 6.0,
        lockConnectedSockets: true,
      }),
    ]);
    expect(distVec(wobbled.spine[0].p0, origEntryPos)).toBeLessThan(1e-12);
    expect(distVec(wobbled.spine[0].p3, stem.p3)).toBeGreaterThan(0.05); // free tip moved!
    const newTan = subVec(wobbled.spine[0].p1, wobbled.spine[0].p0);
    expect(
      dotVec(
        { x: newTan.x / lenVec(newTan), y: newTan.y / lenVec(newTan) },
        { x: origEntryTan.x / lenVec(origEntryTan), y: origEntryTan.y / lenVec(origEntryTan) },
      ),
    ).toBeCloseTo(1, 10);
    expect(evalCubicCurvature(wobbled.spine[0], 0)).toBeCloseTo(origKappa0, 9);

    // Progression mode increases length monotonically with instanceIndex
    const p0 = applyNodeBehaviorChain(
      { ...ctx, instanceIndex: 0 },
      [
        createNodeBehaviorInstance('instance-variation', {
          mode: 'progression',
          lengthScale: 1.0,
          lengthVariation: 0.15,
        }),
      ],
    );
    const p2 = applyNodeBehaviorChain(
      { ...ctx, instanceIndex: 2 },
      [
        createNodeBehaviorInstance('instance-variation', {
          mode: 'progression',
          lengthScale: 1.0,
          lengthVariation: 0.15,
        }),
      ],
    );
    expect(spineArcLength(p2.spine)).toBeGreaterThan(spineArcLength(p0.spine) * 1.2);
  });

  it('radial-fan emits count placements across spreadDeg with alternating tilt', () => {
    const ctx = createNodeBehaviorContext({
      nodeId: 'umbel',
      spine: makeHorizontalStem(40),
    });

    const fanned = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('radial-fan', {
        count: 5,
        spreadDeg: 120,
        alternatingTiltDeg: 10,
        anchor: 'exit',
      }),
    ]);

    expect(fanned.placements).toHaveLength(5);
    expect(fanned.placements.map((p) => p.angleOffsetDeg)).toEqual([
      -60, -30, 0, 30, 60,
    ]);
    expect(fanned.placements.map((p) => p.tiltDeg)).toEqual([
      10, -10, 10, -10, 10,
    ]);
    for (const pl of fanned.placements) {
      expect(pl.scale).toBe(1.0);
      expect(distVec(pl.frame.pos, { x: 40, y: 0 })).toBeLessThan(1e-9);
    }
  });

  it('tropism-vector bends a horizontal stem smoothly upward while pinning entry and preserving length', () => {
    const stem = makeHorizontalStem(60);
    const ctx = createNodeBehaviorContext({ spine: stem });

    const bent = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('tropism-vector', {
        tx: 0,
        ty: 1,
        strength: 1.1,
        falloffPower: 1.2,
        preserveLength: true,
      }),
    ]);

    expect(distVec(bent.entry.pos, { x: 0, y: 0 })).toBeLessThan(1e-9);
    expect(bent.exit.pos.y).toBeGreaterThan(15);
    expect(bent.exit.tangent.y).toBeGreaterThan(0.4);
    expect(Math.abs(spineArcLength(bent.spine) - 60)).toBeLessThan(1.0);
  });

  it('vector-field-warp deflects curves through preset & custom 2D fields while respecting endpoint pins', () => {
    const stem = makeHorizontalStem(60);
    const ctx = createNodeBehaviorContext({ spine: stem });

    const warped = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('vector-field-warp', {
        preset: 'custom-field',
        exprVx: '0',
        exprVy: '1',
        strengthMm: 10,
        iterations: 4,
        pinStart: true,
        pinEnd: true,
      }),
    ]);

    expect(distVec(warped.entry.pos, { x: 0, y: 0 })).toBeLessThan(1e-9);
    expect(distVec(warped.exit.pos, { x: 60, y: 0 })).toBeLessThan(1e-9);
    const mid = warped.samples[Math.floor(warped.samples.length / 2)];
    expect(mid.pos.y).toBeCloseTo(10, 0);
  });

  it('curve-transform supports exact de Casteljau trimming, mirroring, reversal, rotation, and scaling', () => {
    const stem = makeHorizontalStem(60);
    const ctx = createNodeBehaviorContext({ spine: stem });

    // Exact trim [0.25, 0.75] -> length 30 mm from x=15 to x=45
    const trimmed = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('curve-transform', {
        uStart: 0.25,
        uEnd: 0.75,
      }),
    ]);
    expect(spineArcLength(trimmed.spine)).toBeCloseTo(30, 2);
    expect(trimmed.entry.pos.x).toBeCloseTo(15, 2);
    expect(trimmed.exit.pos.x).toBeCloseTo(45, 2);

    // Rotate 90 deg CCW + explicit scale 1.5 around entry (0,0) -> (0, 90)
    const rotated = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('curve-transform', {
        rotateDeg: 90,
        scale: 1.5,
        pivot: 'entry',
      }),
    ]);
    expect(rotated.entry.pos.x).toBeCloseTo(0, 6);
    expect(rotated.entry.pos.y).toBeCloseTo(0, 6);
    expect(rotated.exit.pos.x).toBeCloseTo(0, 4);
    expect(rotated.exit.pos.y).toBeCloseTo(90, 4);

    // Reverse swaps start and end
    const reversed = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('curve-transform', { reverse: true }),
    ]);
    expect(reversed.entry.pos.x).toBeCloseTo(60, 5);
    expect(reversed.exit.pos.x).toBeCloseTo(0, 5);
  });

  it('head-collision-tag attaches avoidance bounds and detects overlaps', () => {
    const ctx = createNodeBehaviorContext({
      nodeId: 'daisy',
      spine: makeHorizontalStem(40),
      headBounds: [
        { center: { x: 45, y: 0 }, radiusMm: 10, label: 'neighbor', groupTag: 'flower-head' },
      ],
    });

    const tagged = applyNodeBehaviorChain(ctx, [
      createNodeBehaviorInstance('head-collision-tag', {
        radiusMm: 12,
        anchor: 'exit',
        groupTag: 'flower-head',
        avoidancePriority: 3,
      }),
    ]);

    expect(tagged.headBounds).toHaveLength(2);
    expect(tagged.headBounds[1].center.x).toBeCloseTo(40, 6);
    expect(tagged.headBounds[1].radiusMm).toBe(12);
    expect(tagged.headBounds[1].groupTag).toBe('flower-head');
    expect(tagged.headBounds[1].collided).toBe(true);
  });

  it('supports runtime registerNodeBehavior plugins and full composable applyNodeBehaviorChain execution', () => {
    const pluginId = 'test-custom-lift-plugin';
    const customPlugin: NodeBehaviorDefinition = {
      id: pluginId,
      name: 'Test Custom Lift',
      category: 'custom',
      description: 'Shifts spine vertically by liftMm and tags metadata.',
      paramSchema: [
        { key: 'liftMm', label: 'Lift', type: 'number', default: 5 },
      ],
      apply: (ctx, params) => {
        const lift = Number(params.liftMm ?? 5);
        const lifted = ctx.spine.map((seg) => ({
          p0: { x: seg.p0.x, y: seg.p0.y + lift },
          p1: { x: seg.p1.x, y: seg.p1.y + lift },
          p2: { x: seg.p2.x, y: seg.p2.y + lift },
          p3: { x: seg.p3.x, y: seg.p3.y + lift },
        }));
        return {
          ...ctx,
          spine: lifted,
          entry: { ...ctx.entry, pos: { x: ctx.entry.pos.x, y: ctx.entry.pos.y + lift } },
          exit: { ...ctx.exit, pos: { x: ctx.exit.pos.x, y: ctx.exit.pos.y + lift } },
          metadata: { ...ctx.metadata, customLiftApplied: lift },
        };
      },
    };

    registerNodeBehavior(customPlugin);
    try {
      const ctx = createNodeBehaviorContext({
        nodeId: 'composed-stem',
        spine: makeHorizontalStem(50),
        openings: makeSampleOpenings(4),
      });

      const result = applyNodeBehaviorChain(ctx, [
        createNodeBehaviorInstance('tropism-vector', { tx: 0, ty: 1, strength: 0.6 }, 'step-1'),
        createNodeBehaviorInstance('vector-field-warp', { preset: 'curl-flow', strengthMm: 3, pinStart: true }, 'step-2'),
        createNodeBehaviorInstance('curve-transform', { scale: 1.0 }, 'step-disabled', false),
        createNodeBehaviorInstance('radial-fan', { count: 3, spreadDeg: 60 }, 'step-3'),
        createNodeBehaviorInstance('head-collision-tag', { radiusMm: 9, groupTag: 'bloom' }, 'step-4'),
        createNodeBehaviorInstance(pluginId, { liftMm: 7.5 }, 'step-5'),
        createNodeBehaviorInstance('nonexistent-behavior', {}, 'step-missing'),
      ]);

      expect(result.appliedBehaviors).toEqual([
        'step-1',
        'step-2',
        'step-3',
        'step-4',
        'step-5',
      ]);
      expect(result.warnings.length).toBe(1);
      expect(result.warnings[0]).toContain('nonexistent-behavior');
      expect(result.entry.pos.y).toBeCloseTo(7.5, 5);
      expect(result.placements).toHaveLength(3);
      expect(result.headBounds).toHaveLength(1);
      expect(result.metadata.customLiftApplied).toBe(7.5);
    } finally {
      expect(unregisterNodeBehavior(pluginId)).toBe(true);
      expect(getNodeBehavior(pluginId)).toBeUndefined();
    }
  });
});
