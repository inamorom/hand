import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, scaleVec } from '../../core/geometry';
import { fbm1D, fbm2D, hashSeed } from '../../core/prng';
import { computeStrokeWidthMm } from '../dynamics';
import { getPaperField, samplePaperGradient, samplePaperHeight } from '../paper';
import { parseInkColorRgb, resolvePaperTileScaleMm } from './woodyWax';

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

const NB_DX = [-1, 1, 0, 0, -1, 1, -1, 1] as const;
const NB_DY = [0, 0, -1, 1, -1, -1, 1, 1] as const;
const NB_UX = [-1, 1, 0, 0, -Math.SQRT1_2, Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2] as const;
const NB_UY = [0, 0, -1, 1, -Math.SQRT1_2, -Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2] as const;
const NB_WDIST = [1, 1, 1, 1, 0.48, 0.48, 0.48, 0.48] as const;

function sampleGridBilinear(
  buf: Float32Array,
  w: number,
  h: number,
  fx: number,
  fy: number,
): number {
  const x = clamp(fx, 0, w - 1);
  const y = clamp(fy, 0, h - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const r0 = y0 * w;
  const r1 = y1 * w;
  const top = buf[r0 + x0] + (buf[r0 + x1] - buf[r0 + x0]) * tx;
  const bot = buf[r1 + x0] + (buf[r1 + x1] - buf[r1 + x0]) * tx;
  return top + (bot - top) * ty;
}

/**
 * Computes sharp, ridged anisotropic cellulose fiber channels in [0, 1]
 * tailored to the physical sheet grain (`laid` vergelle lines, `raw-rice` tangled
 * Xuan mulberry bast strands, `cold-press` / `sketch` cotton fibers).
 * Produces crisp discrete ink-conducting filaments separated by clean paper pores
 * (never a smooth isotropic fog).
 */
function sampleSharpCelluloseFiber(
  xMm: number,
  yMm: number,
  paperKind: PenParams['paperKind'],
  anisotropy: number,
  seedNum: number,
): number {
  const aniso01 = clamp01(anisotropy);
  if (paperKind === 'laid') {
    // Crisp horizontal laid vergelle wire tracks (~0.56 mm spacing) broken organically into fibrous dashes/tendrils
    const warpY = yMm + 0.16 * fbm2D(xMm * 0.45, yMm * 0.45, seedNum + 19, 2);
    const wirePhase =
      (warpY / 0.56) * Math.PI * 2 + 0.45 * fbm2D(xMm * 0.65, yMm * 0.65, seedNum + 37, 2);
    const wireBreak = smoothstep(
      0.26,
      0.78,
      0.5 + 0.5 * fbm2D(xMm * 1.15, warpY * 1.8, seedNum + 43, 2),
    );
    const wireGroove = Math.pow(0.5 + 0.5 * Math.cos(wirePhase), 4.0) * (0.18 + 0.82 * wireBreak);
    const laidFilament = Math.pow(
      clamp01(1 - Math.abs(fbm2D(xMm * 0.36, warpY * 3.1, seedNum + 59, 2)) * 1.48),
      2.6,
    );
    const fineLaid = Math.pow(
      clamp01(1 - Math.abs(fbm2D(xMm * 0.72, warpY * 5.8, seedNum + 89, 2)) * 1.52),
      2.9,
    );
    const crossSpur = Math.pow(
      clamp01(1 - Math.abs(fbm2D(xMm * 3.4, yMm * 0.65, seedNum + 113, 2)) * 1.55),
      3.2,
    );
    const horiz = Math.max(laidFilament, wireGroove * (0.68 + 0.32 * fineLaid), fineLaid * 0.72);
    return clamp01(
      Math.max(horiz * (0.76 + 0.24 * aniso01), crossSpur * (0.56 - 0.2 * aniso01)),
    );
  }

  // Tangled crisp Xuan / mulberry / cotton cellulose bast strands across 3 organic orientations
  const wx = xMm + 0.2 * fbm2D(xMm * 0.55, yMm * 0.55, seedNum + 131, 2);
  const wy = yMm + 0.2 * fbm2D(xMm * 0.55, yMm * 0.55, seedNum + 149, 2);

  const c1 = 0.9659; // +15 deg
  const s1 = 0.2588;
  const ax = wx * c1 - wy * s1;
  const ay = wx * s1 + wy * c1;

  const c2 = 0.4384; // +64 deg
  const s2 = 0.8988;
  const bx = wx * c2 - wy * s2;
  const by = wx * s2 + wy * c2;

  const c3 = 0.7431; // -42 deg
  const s3 = -0.6691;
  const cx = wx * c3 - wy * s3;
  const cy = wx * s3 + wy * c3;

  const freqAcross = paperKind === 'smooth' ? 2.8 : 3.2 + 1.1 * aniso01;
  const freqAlong = paperKind === 'raw-rice' ? 0.42 : 0.52;
  const pA = paperKind === 'raw-rice' ? 3.5 : 2.7;
  const pB = paperKind === 'raw-rice' ? 3.8 : 2.9;
  const pC = paperKind === 'raw-rice' ? 4.1 : 3.1;

  const strandA = Math.pow(
    clamp01(1 - Math.abs(fbm2D(ax * freqAlong, ay * freqAcross, seedNum + 157, 2)) * 1.56),
    pA,
  );
  const strandB = Math.pow(
    clamp01(1 - Math.abs(fbm2D(bx * freqAlong * 1.05, by * freqAcross * 0.94, seedNum + 311, 2)) * 1.62),
    pB,
  );
  const strandC = Math.pow(
    clamp01(1 - Math.abs(fbm2D(cx * freqAlong * 1.12, cy * freqAcross * 1.08, seedNum + 463, 2)) * 1.66),
    pC,
  );

  // Sharp branching web: max selects crisp discrete cellulose strands separated by clean paper pores
  return clamp01(Math.max(strandA, strandB * 0.88, strandC * 0.78));
}

/**
 * Chu & Tai *MoXi* (SIGGRAPH 2005) inspired fibrous sumi capillary wicking strategy:
 * stamps a rich, slightly deckled carbon core with 3-tone sanbokuho fade and crisp
 * fast-sweep kasure dry-brush gaps, transports free moisture M(x,y) and mobile carbon C(x,y)
 * through anisotropic capillary relaxation with controlled fiber adsorption, and resolves
 * sharp anisotropic cellulose tendrils & edge spurs at full resolution (zero smooth Gaussian blur).
 */
export function generateSumiWickStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
  pxPerMm = 14,
): {
  rasterLayers: RasterStampLayer[];
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
} {
  if (kinematics.length === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [] };
  }

  const seedNum = hashSeed(seed);
  const [baseR, baseG, baseB] = parseInkColorRgb(inkColor || params.defaultInkColor);
  const wickDistanceMm = clamp(finiteOr(params.wickDistanceMm, 2.2), 0.2, 18.0);
  const fiberAnisotropy = clamp(finiteOr(params.fiberAnisotropy, 0.65), 0, 1.5);
  const rawWater = finiteOr(params.wetWaterAmount, 0.72);
  const waterAmt = clamp(rawWater > 0 ? rawWater : 0.72, 0.1, 3.0);
  const rawGrain = finiteOr(params.grainContrast, 0.68);
  const grainContrast = clamp(rawGrain > 0 ? rawGrain : 0.68, 0.05, 3.5);
  const rawFill = finiteOr(params.pressureFill, 0.82);
  const pressureFill = clamp(rawFill > 0 ? rawFill : 0.82, 0.05, 2.5);

  const n = kinematics.length;
  const halfWidths = new Float64Array(n);
  const leftEdge: Vec2[] = [];
  const rightEdge: Vec2[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const hw = clamp(Math.max(0.16, 0.5 * finiteOr(computeStrokeWidthMm(k, params), 2.3)), 0.16, 30);
    halfWidths[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    leftEdge.push(addVec(k.pos, scaleVec(k.normal, hw)));
    rightEdge.push(addVec(k.pos, scaleVec(k.normal, -hw)));

    if (k.pos.x - hw < minX) minX = k.pos.x - hw;
    if (k.pos.y - hw < minY) minY = k.pos.y - hw;
    if (k.pos.x + hw > maxX) maxX = k.pos.x + hw;
    if (k.pos.y + hw > maxY) maxY = k.pos.y + hw;
  }

  // Generous padding for full organic capillary wicking tendrils without tile clipping (strictly <= 26 mm)
  const padMm = clamp(Math.max(1.8, wickDistanceMm * 1.48 + 0.9), 1.8, 26);
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(finiteOr(pxPerMm, 14), 4, 28);
  const maxDimPx = 2000;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm),
    );
    effPxPerMm = Math.max(0.5, effPxPerMm * scaleDown);
  }

  const widthPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawWidth * effPxPerMm)));
  const heightPx = Math.max(1, Math.min(maxDimPx, Math.ceil(rawHeight * effPxPerMm)));
  const invPxPerMm = 1 / effPxPerMm;

  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };
  const topMm = boundsMm.y + boundsMm.height;

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const segCount = Math.max(1, n - 1);

  // --- Step 1: Resolve full-res core distance + local edge coordinates across the wicking zone ---
  const nPx = widthPx * heightPx;
  const minEdgeDistMm = new Float32Array(nPx);
  minEdgeDistMm.fill(1e6);
  const minRNorm = new Float32Array(nPx);
  minRNorm.fill(10);
  const nearAlongMm = new Float32Array(nPx);
  const nearLatSign = new Float32Array(nPx);
  const corePressure = new Float32Array(nPx);
  const coreSpeed = new Float32Array(nPx);
  const coreDwell = new Float32Array(nPx);
  const coreU = new Float32Array(nPx);
  const coreCurv = new Float32Array(nPx);

  const outerSearchPadMm = Math.min(padMm - 0.15, wickDistanceMm * 1.38 + 0.45);

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, n - 1)];
    const segMaxR = Math.max(r0, r1) + outerSearchPadMm;

    const px0 = clamp(
      Math.floor((Math.min(k0.pos.x, k1.pos.x) - segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1,
    );
    const px1 = clamp(
      Math.ceil((Math.max(k0.pos.x, k1.pos.x) + segMaxR - boundsMm.x) * effPxPerMm),
      0,
      widthPx - 1,
    );
    const py0 = clamp(
      Math.floor((topMm - (Math.max(k0.pos.y, k1.pos.y) + segMaxR)) * effPxPerMm),
      0,
      heightPx - 1,
    );
    const py1 = clamp(
      Math.ceil((topMm - (Math.min(k0.pos.y, k1.pos.y) - segMaxR)) * effPxPerMm),
      0,
      heightPx - 1,
    );

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;

    for (let py = py0; py <= py1; py++) {
      const yMm = topMm - (py + 0.5) * invPxPerMm;
      const rowOff = py * widthPx;
      for (let px = px0; px <= px1; px++) {
        const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
            : 0;
        const cx = k0.pos.x + t * dx;
        const cy = k0.pos.y + t * dy;
        const r = Math.max(0.05, r0 + (r1 - r0) * t);
        const ox = xMm - cx;
        const oy = yMm - cy;
        const distSq = ox * ox + oy * oy;
        const maxD = r + outerSearchPadMm;
        if (distSq > maxD * maxD) continue;

        const dist = Math.sqrt(distSq);
        const edgeDist = dist - r;
        const idx = rowOff + px;
        if (edgeDist < minEdgeDistMm[idx]) {
          minEdgeDistMm[idx] = edgeDist;
          minRNorm[idx] = dist / r;
          const nx = k0.normal.x + (k1.normal.x - k0.normal.x) * t;
          const ny = k0.normal.y + (k1.normal.y - k0.normal.y) * t;
          nearLatSign[idx] = ox * nx + oy * ny >= 0 ? 1 : -1;
          nearAlongMm[idx] = k0.s + (k1.s - k0.s) * t;
          corePressure[idx] = k0.pressure + (k1.pressure - k0.pressure) * t;
          coreSpeed[idx] = k0.speed + (k1.speed - k0.speed) * t;
          coreDwell[idx] = Math.max(
            k0.dwellStart + (k1.dwellStart - k0.dwellStart) * t,
            k0.dwellEnd + (k1.dwellEnd - k0.dwellEnd) * t,
          );
          coreU[idx] = k0.u + (k1.u - k0.u) * t;
          coreCurv[idx] = Math.abs(k0.curvature + (k1.curvature - k0.curvature) * t);
        }
      }
    }
  }

  // --- Step 2: Allocate world-aligned capillary relaxation grid scaled to wickDistanceMm ---
  const simCellMm = clamp(wickDistanceMm / 6.0, invPxPerMm, 1.4);
  const simW = clamp(Math.ceil(boundsMm.width / simCellMm), 8, 512);
  const simH = clamp(Math.ceil(boundsMm.height / simCellMm), 8, 512);
  const simDx = boundsMm.width / simW;
  const simDy = boundsMm.height / simH;
  const simCount = simW * simH;

  let M = new Float32Array(simCount);
  let MNext = new Float32Array(simCount);
  let C = new Float32Array(simCount);
  let CNext = new Float32Array(simCount);
  const adsorbedHalo = new Float32Array(simCount);

  const simPaperH = new Float32Array(simCount);
  const simFiber = new Float32Array(simCount);
  const simCond = new Float32Array(simCount);
  const simCosA = new Float32Array(simCount);
  const simSinA = new Float32Array(simCount);

  // Seed initial moisture mass M(x,y) and mobile pigment C(x,y) inside stroke footprint
  const simMinRNorm = new Float32Array(simCount);
  simMinRNorm.fill(10);
  const simWetSupply = new Float32Array(simCount);

  for (let i = 0; i < segCount; i++) {
    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const r0 = halfWidths[i];
    const r1 = halfWidths[Math.min(i + 1, n - 1)];
    const segMaxR = Math.max(r0, r1) * 1.15 + Math.max(simDx, simDy);

    const gx0 = clamp(
      Math.floor((Math.min(k0.pos.x, k1.pos.x) - segMaxR - boundsMm.x) / simDx),
      1,
      simW - 2,
    );
    const gx1 = clamp(
      Math.ceil((Math.max(k0.pos.x, k1.pos.x) + segMaxR - boundsMm.x) / simDx),
      1,
      simW - 2,
    );
    const gy0 = clamp(
      Math.floor((topMm - (Math.max(k0.pos.y, k1.pos.y) + segMaxR)) / simDy),
      1,
      simH - 2,
    );
    const gy1 = clamp(
      Math.ceil((topMm - (Math.min(k0.pos.y, k1.pos.y) - segMaxR)) / simDy),
      1,
      simH - 2,
    );

    const dx = k1.pos.x - k0.pos.x;
    const dy = k1.pos.y - k0.pos.y;
    const segLenSq = dx * dx + dy * dy;

    for (let gy = gy0; gy <= gy1; gy++) {
      const yMm = topMm - (gy + 0.5) * simDy;
      const rowOff = gy * simW;
      for (let gx = gx0; gx <= gx1; gx++) {
        const xMm = boundsMm.x + (gx + 0.5) * simDx;
        const t =
          segLenSq > 1e-10
            ? clamp01(((xMm - k0.pos.x) * dx + (yMm - k0.pos.y) * dy) / segLenSq)
            : 0;
        const cx = k0.pos.x + t * dx;
        const cy = k0.pos.y + t * dy;
        const r = Math.max(0.08, r0 + (r1 - r0) * t);
        const effR = Math.max(r, simDx * 0.85);
        const dist = Math.hypot(xMm - cx, yMm - cy);
        const rNorm = dist / effR;
        if (rNorm > 1.12) continue;

        const cIdx = rowOff + gx;
        if (rNorm < simMinRNorm[cIdx]) {
          simMinRNorm[cIdx] = rNorm;
          const pressure = k0.pressure + (k1.pressure - k0.pressure) * t;
          const speed = k0.speed + (k1.speed - k0.speed) * t;
          const dwell = Math.max(
            k0.dwellStart + (k1.dwellStart - k0.dwellStart) * t,
            k0.dwellEnd + (k1.dwellEnd - k0.dwellEnd) * t,
          );
          const curv = Math.abs(k0.curvature + (k1.curvature - k0.curvature) * t);
          const uVal = k0.u + (k1.u - k0.u) * t;
          // Deepened slow/dwell vs fast contrast: pauses & slow bends pool wet ink into lush nijimi,
          // while brisk fast sweeps & flicks stay taut and dry for crisp kasure gaps
          const flickDry =
            params.capStyle === 'taper-flick'
              ? 1 - 0.84 * smoothstep(0.72, 0.96, uVal)
              : 1;
          const speedWet = clamp(1.86 * Math.exp(-0.7 * Math.max(0, speed)), 0.12, 2.0);
          const fastSuppress = 1 - 0.54 * smoothstep(1.12, 1.92, speed) * (1 - clamp01(dwell));
          const bendBoost = 1 + clamp(curv * 0.36, 0, 0.55);
          const waterSupply =
            0.56 + 0.72 * Math.min(waterAmt, 2.4) + Math.max(0, waterAmt - 2.4) * 0.25;
          simWetSupply[cIdx] =
            (0.76 + 0.5 * clamp(pressure, 0, 1.5) + 0.88 * clamp01(dwell)) *
            speedWet *
            fastSuppress *
            bendBoost *
            flickDry *
            waterSupply;
        }
      }
    }
  }

  // Populate world paper height, strongly anisotropic valley conductivity, and cellulose orientation field
  for (let gy = 0; gy < simH; gy++) {
    const yMm = topMm - (gy + 0.5) * simDy;
    const rowOff = gy * simW;
    for (let gx = 0; gx < simW; gx++) {
      const xMm = boundsMm.x + (gx + 0.5) * simDx;
      const cIdx = rowOff + gx;

      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      const grad = samplePaperGradient(paper, xMm, yMm, tileScaleMm, Math.max(0.08, simDx * 0.5));
      const slopeMag = Math.hypot(grad.gx, grad.gy);
      const flatness = 1 / (1 + slopeMag * 1.4);
      const fiber = sampleSharpCelluloseFiber(xMm, yMm, params.paperKind, fiberAnisotropy, seedNum);
      // Macro organic permeability patches create uneven branching sumi feather lobes
      const macroChannel = 0.5 + 0.5 * fbm2D(xMm * 0.62, yMm * 0.62, seedNum + 547, 2);

      simPaperH[cIdx] = h;
      simFiber[cIdx] = fiber;
      const valleyCond = Math.pow(Math.max(0, 1 - h), 1.08) * (0.4 + 0.6 * flatness);
      simCond[cIdx] = clamp(
        (0.06 +
          valleyCond * (0.44 + 0.38 * Math.min(grainContrast, 2.4)) +
          fiber * (0.82 + 0.14 * Math.max(0, fiberAnisotropy - 0.5))) *
          (0.42 + 1.08 * macroChannel),
        0.03,
        1.85,
      );

      let angle: number;
      if (params.paperKind === 'laid') {
        angle = 0.12 * fbm2D(xMm * 0.35, yMm * 0.35, seedNum + 409, 2);
      } else if (params.paperKind === 'smooth') {
        angle = Math.PI * 0.5 * fbm2D(xMm * 0.3, yMm * 0.3, seedNum + 433, 2);
      } else {
        angle = Math.PI * fbm2D(xMm * 0.32, yMm * 0.32, seedNum + 613, 2);
      }
      simCosA[cIdx] = Math.cos(angle);
      simSinA[cIdx] = Math.sin(angle);

      if (simMinRNorm[cIdx] <= 1.1) {
        const fill = 1 - smoothstep(0.42, 1.1, simMinRNorm[cIdx]);
        const m0 = fill * simWetSupply[cIdx];
        M[cIdx] = m0;
        C[cIdx] = m0 * 0.9;
      }
    }
  }

  // --- Step 3: Fast iterative anisotropic capillary relaxation steps (MoXi inspired) ---
  const STEPS = clamp(
    Math.round(8 + Math.max(0, waterAmt - 1) * 3 + Math.max(0, wickDistanceMm - 6) * 0.45),
    8,
    16,
  );
  const baseRate = 0.32 * (0.64 + 0.56 * Math.min(waterAmt, 2.2));
  const pigmentMobility = 0.85;
  const effAniso = clamp01(
    params.paperKind === 'laid'
      ? Math.max(fiberAnisotropy, 0.82)
      : params.paperKind === 'smooth'
        ? fiberAnisotropy * 0.65
        : Math.max(fiberAnisotropy, 0.68),
  );
  const pinContrastScale = 0.72 + 0.28 * Math.min(grainContrast, 2.4);
  const fluxes = new Float32Array(8);

  for (let step = 0; step < STEPS; step++) {
    MNext.set(M);
    CNext.set(C);

    for (let gy = 1; gy < simH - 1; gy++) {
      const rowOff = gy * simW;
      for (let gx = 1; gx < simW - 1; gx++) {
        const cIdx = rowOff + gx;
        const mHere = M[cIdx];
        // Paper crests pin thin moisture films so wicking stalls organically in irregular lobes
        const pinThreshold = 0.017 + 0.044 * simPaperH[cIdx] * pinContrastScale;
        if (mHere <= pinThreshold) continue;

        const cHere = C[cIdx];
        const conc = cHere / Math.max(1e-5, mHere);
        const condHere = simCond[cIdx];
        const cosA = simCosA[cIdx];
        const sinA = simSinA[cIdx];

        let totalFlux = 0;
        for (let k = 0; k < 8; k++) {
          const nbIdx = (gy + NB_DY[k]) * simW + (gx + NB_DX[k]);
          const diff = mHere - M[nbIdx];
          if (diff <= 0.002) {
            fluxes[k] = 0;
            continue;
          }

          // Strong directional fiber preference + valley conductivity coupling
          const align = Math.abs(NB_UX[k] * cosA + NB_UY[k] * sinA);
          const anisoWeight = (1 - 0.72 * effAniso) + 1.48 * effAniso * align * align;
          const kFlow = 0.5 * (condHere + simCond[nbIdx]);
          const f = diff * kFlow * anisoWeight * NB_WDIST[k] * baseRate;
          fluxes[k] = f;
          totalFlux += f;
        }

        if (totalFlux <= 1e-6) continue;

        const maxOut = 0.58 * (mHere - pinThreshold * 0.4);
        const scaleFlux = totalFlux > maxOut ? maxOut / totalFlux : 1;

        let outM = 0;
        let outC = 0;
        for (let k = 0; k < 8; k++) {
          const f = fluxes[k] * scaleFlux;
          if (f <= 0) continue;
          const nbIdx = (gy + NB_DY[k]) * simW + (gx + NB_DX[k]);
          const pf = f * conc * pigmentMobility;
          MNext[nbIdx] += f;
          CNext[nbIdx] += pf;
          outM += f;
          outC += pf;
        }

        MNext[cIdx] -= outM;
        CNext[cIdx] -= Math.min(cHere, outC);

        // Controlled carbon adsorption preferentially binding to cellulose fibers & paper valleys
        const adsorb =
          cHere * 0.068 * (0.38 + 0.46 * (1 - simPaperH[cIdx]) + 0.32 * simFiber[cIdx]);
        adsorbedHalo[cIdx] += adsorb;
      }
    }

    const tmpM = M;
    M = MNext;
    MNext = tmpM;
    const tmpC = C;
    C = CNext;
    CNext = tmpC;
  }

  // --- Step 4: Composite deckled carbon core (kasure + 3-tone sanbokuho) + sharp fibrous tendrils ---
  const rgba = new Uint8ClampedArray(nPx * 4);
  const invSimDx = 1 / simDx;
  const invSimDy = 1 / simDy;
  const isFlickCap = params.capStyle === 'taper-flick';
  const maxHaloReachMm = Math.min(padMm - 0.35, wickDistanceMm * 1.48 + 0.45);
  const fillSuppress = clamp(1.16 - 0.52 * Math.min(pressureFill, 2.1), 0.12, 1.25);
  const coreFillBoost = clamp(0.72 + 0.35 * pressureFill, 0.55, 1.55);

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    const simFy = (topMm - yMm) * invSimDy - 0.5;

    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const simFx = (xMm - boundsMm.x) * invSimDx - 0.5;

      const mVal = sampleGridBilinear(M, simW, simH, simFx, simFy);
      const cMobile = sampleGridBilinear(C, simW, simH, simFx, simFy);
      const cFixed = sampleGridBilinear(adsorbedHalo, simW, simH, simFx, simFy);
      const rNorm = minRNorm[idx];
      const outDistMm = Math.max(0, minEdgeDistMm[idx]);

      if (rNorm > 1.08 && mVal < 0.01 && cMobile + cFixed < 0.008) continue;

      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      const paperFiber = sampleSharpCelluloseFiber(
        xMm,
        yMm,
        params.paperKind,
        fiberAnisotropy,
        seedNum + 73,
      );
      const fineFiber = sampleSharpCelluloseFiber(
        xMm * 1.65 + 3.1,
        yMm * 1.65 - 2.4,
        params.paperKind,
        fiberAnisotropy,
        seedNum + 211,
      );
      const celluloseStrand = Math.max(paperFiber, fineFiber * 0.78);

      // Rich, deckled carbon core with crisp kasure (flying-white) dry gaps on fast sweeps/flicks
      let coreAlpha = 0;
      if (rNorm <= 1.12) {
        const edgeDeckle = (celluloseStrand - 0.35) * 0.16 + (0.5 - h) * 0.11;
        const coreEnv = 1 - smoothstep(0.74, 1.04, rNorm - edgeDeckle);
        const speedThin = clamp(1.1 - 0.16 * coreSpeed[idx], 0.66, 1.16);
        const flickTooth = isFlickCap
          ? 1 - smoothstep(0.78, 0.98, coreU[idx]) * Math.pow(Math.max(0, 1 - h), 1.15) * 0.45
          : 1;

        const speedDry = smoothstep(1.0, 1.72, coreSpeed[idx]);
        const pressDry = smoothstep(0.52, 0.15, corePressure[idx]);
        const flickDryCore = isFlickCap ? smoothstep(0.64, 0.96, coreU[idx]) : 0;
        const contrastDry = Math.max(0, grainContrast - 0.82) * 0.48;
        const kasureDrive = clamp01(
          (speedDry * 0.68 + pressDry * 0.54 + flickDryCore * 0.72 + contrastDry) *
            fillSuppress *
            (1 - 0.72 * clamp01(coreDwell[idx])),
        );
        let kasureMask = 1;
        if (kasureDrive > 0.01) {
          const bristleCoord = nearLatSign[idx] * rNorm * 6.8;
          const bristleStreak =
            0.5 + 0.5 * fbm2D(nearAlongMm[idx] * 0.22, bristleCoord, seedNum + 619, 2);
          const fineTooth = 0.5 + 0.5 * fbm2D(xMm * 8.4, yMm * 8.4, seedNum + 1277, 2);
          const dryField = h * 0.58 + (1 - bristleStreak) * 0.44 + fineTooth * 0.18;
          const gapCut = smoothstep(
            0.76 - 0.42 * kasureDrive,
            0.96 - 0.36 * kasureDrive,
            dryField,
          );
          kasureMask = 1 - gapCut * (0.82 + 0.16 * kasureDrive);
        }

        const coreLoad =
          (0.82 + 0.2 * corePressure[idx] + 0.14 * coreDwell[idx]) *
          speedThin *
          flickTooth *
          coreFillBoost *
          kasureMask;
        coreAlpha = clamp01(coreEnv * coreLoad * (0.93 + 0.07 * (1 - h * 0.35)));
      }

      // Sharp, anisotropic fibrous capillary tendrils & stochastic directional spurs (ZERO smooth Gaussian blur!)
      let haloAlpha = 0;
      const pigmentSignal = cMobile * 1.3 + cFixed * 1.15;
      if (pigmentSignal > 0.005 && mVal > 0.007) {
        const along = nearAlongMm[idx];
        const sideOff = nearLatSign[idx] > 0 ? 17.3 : 83.7;
        const uVal = coreU[idx];
        const flickTight = isFlickCap ? 1 - 0.88 * smoothstep(0.74, 0.95, uVal) : 1;
        const poolBoost = clamp(
          0.58 +
            0.62 * clamp(1.12 - coreSpeed[idx], 0, 1.1) +
            0.64 * coreDwell[idx] +
            0.36 * clamp(coreCurv[idx] * 0.65, 0, 1),
          0.24,
          1.95,
        );

        // Uneven macro bleeding bundles along the edge so slow bends/pools sprout lush branching dendrites
        const spurBundle = smoothstep(
          0.18,
          0.86,
          0.5 + 0.5 * fbm1D(along * 0.75 + sideOff, seedNum + 701, 3),
        );
        const diagSkew = 0.42 * fbm1D(along * 0.62 + sideOff, seedNum + 743, 2);
        const skewedAlong = along + outDistMm * diagSkew;

        // Distinct primary capillary spurs (~0.35 mm spacing) + secondary fine needles (~0.18 mm)
        const needlePrimary = Math.pow(
          clamp01(1 - Math.abs(fbm2D(skewedAlong * 2.45, outDistMm * 0.34, seedNum + 829, 2)) * 1.48),
          2.6,
        );
        const needleFine = Math.pow(
          clamp01(1 - Math.abs(fbm2D(skewedAlong * 5.2, outDistMm * 0.58, seedNum + 953, 2)) * 1.54),
          2.9,
        );
        const edgeSpur =
          Math.max(needlePrimary, needleFine * 0.85) *
          (0.24 + 1.05 * spurBundle) *
          Math.exp(-outDistMm / Math.max(0.65, wickDistanceMm * 1.08));

        // Crisp branching dendrites: laid/Xuan cellulose strands + radiating needle spurs; ZERO isotropic fog!
        const fiberChannel = Math.max(
          celluloseStrand * (0.65 + 0.55 * spurBundle),
          edgeSpur * 1.12,
        );
        const immediateFringe =
          outDistMm < 0.16 ? (1 - outDistMm / 0.16) * (0.22 + 0.48 * (1 - h)) : 0;
        const channelStrength = Math.max(fiberChannel, immediateFringe);

        // Sharp fiber threshold leaves crisp paper-white gaps between discrete ink-wicking fibers
        const gateLo = params.paperKind === 'raw-rice' ? 0.26 : 0.18;
        const gateHi = params.paperKind === 'raw-rice' ? 0.54 : 0.48;
        const fiberGate = smoothstep(gateLo, gateHi, channelStrength);
        const valleyHelp = 0.56 + 0.62 * (1 - h);
        const tendrilDrive =
          pigmentSignal * channelStrength * valleyHelp * poolBoost * flickTight * 1.75;
        const wetFront = smoothstep(
          0.018,
          0.072,
          mVal * (0.04 + 1.38 * channelStrength) * poolBoost * flickTight,
        );

        const sharpTendril = smoothstep(0.075, 0.24, tendrilDrive) * fiberGate;
        const tipFade = clamp01(1 - outDistMm / Math.max(0.5, maxHaloReachMm));
        haloAlpha = clamp01(
          sharpTendril *
            wetFront *
            (0.28 + 0.66 * channelStrength) *
            (0.42 + 0.58 * tipFade) *
            (0.58 + 0.32 * Math.min(waterAmt, 2.4)),
        );
      }

      const totalAlpha = clamp01(coreAlpha + haloAlpha * (1 - coreAlpha * 0.88));
      if (totalAlpha <= 0.004) continue;

      // 3-tone Sanbokuho (三墨法) sumi gradation:
      // 1. Noboku (dense velvet carbon heart / slow dwell pools)
      // 2. Chuboku (luminous mid-grey body shoulders & concentrated fiber veins)
      // 3. Tanboku (cool pale watery mineral-ash capillary tendrils)
      const coreShare = clamp01(coreAlpha / Math.max(0.01, totalAlpha));
      const shoulderFade = 1 - 0.3 * smoothstep(0.58, 0.98, rNorm);
      const strokeDeplete = 1 - 0.22 * smoothstep(0.55, 1.0, coreU[idx]) * (1 - 0.65 * clamp01(coreDwell[idx]));
      const nobokuW = clamp01(
        coreShare * smoothstep(0.44, 0.88, coreAlpha) * shoulderFade * strokeDeplete,
      );
      const veinFocus = smoothstep(0.3, 0.78, haloAlpha) * 0.44;
      const chubokuW = clamp01(coreShare * (1 - nobokuW) + (1 - coreShare) * veinFocus);
      const tanbokuW = Math.max(0, 1 - nobokuW - chubokuW);
      const wNorm = Math.max(1e-5, nobokuW + chubokuW + tanbokuW);

      const nR = baseR * 0.86;
      const nG = baseG * 0.86;
      const nB = baseB * 0.88;

      const cR = baseR + (86 - baseR) * 0.28;
      const cG = baseG + (90 - baseG) * 0.3;
      const cB = baseB + (98 - baseB) * 0.32;

      const tanLift = 0.28 + 0.16 * (1 - haloAlpha);
      const tR = baseR + (152 - baseR) * tanLift;
      const tG = baseG + (158 - baseG) * (tanLift * 1.04);
      const tB = baseB + (170 - baseB) * (tanLift * 1.1);

      const finalR = (nR * nobokuW + cR * chubokuW + tR * tanbokuW) / wNorm;
      const finalG = (nG * nobokuW + cG * chubokuW + tG * tanbokuW) / wNorm;
      const finalB = (nB * nobokuW + cB * chubokuW + tB * tanbokuW) / wNorm;

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(finalR), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(finalG), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(finalB), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(totalAlpha * 255), 0, 255);
    }
  }

  return {
    rasterLayers: [
      {
        boundsMm,
        widthPx,
        heightPx,
        pxPerMm: effPxPerMm,
        rgba,
        kind: 'sumi-wick',
        blendMode: 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
  };
}

