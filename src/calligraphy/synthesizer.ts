import type {
  CompositionScene,
  Continuity,
  PenParams,
  PenStrategyId,
  SocketFrame,
  Stroke,
  Vec2,
  WobbleConfig,
} from '../core/types';
import {
  computeSpineBounds,
  connectSocketsFair,
  createSocket,
  evalCubicCurvature,
  hashSeed,
} from '../core/index';
import { PEN_PRESETS } from '../pen/presets';
import {
  buildGlyphRecipe,
  isGlyphAvailable,
  isPunctuationChar,
  isUppercaseLetter,
  recipeSocketToMm,
} from './glyphs';
import {
  CALLIGRAPHY_SCALES,
  type CalligraphyScale,
  SEGNO_B1_METRICS,
  buildMetricLinesMm,
  getBaseCursiveChar,
  isHighExitChar,
  unitsToMm,
} from './metrics';

export interface CalligraphyOptions {
  penId?: PenStrategyId;
  inkColor?: string;
  scale?: CalligraphyScale;
  continuity?: Continuity;
  variantRotation?: boolean;
  slantDeg?: number;
  seed?: string | number;
  wobble?: Partial<WobbleConfig>;
  originMm?: Vec2;
  /** Inter-glyph advance multiplier (default 1.0) */
  tracking?: number;
  /** Optional inter-line spacing in mm (defaults to SEGNO_B1_METRICS.lineAdvanceU in mm) */
  lineHeightMm?: number;
  title?: string;
  subtitle?: string;
}

export interface SynthesizedGlyphToken {
  char: string;
  baseChar: string;
  glyphName: string;
  highEntry: boolean;
  highExit: boolean;
  variantIndex: number;
  lineIndex: number;
  wordIndex: number;
}

function mergeBounds(
  a: { x: number; y: number; width: number; height: number } | null,
  b: { x: number; y: number; width: number; height: number }
): { x: number; y: number; width: number; height: number } {
  if (!a) return { ...b };
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function synthesizeCalligraphy(
  text: string,
  options: CalligraphyOptions = {}
): CompositionScene {
  const penId: PenStrategyId = options.penId ?? 's5-pointed-flex';
  const preset = PEN_PRESETS[penId] ?? PEN_PRESETS['s1-fineliner-308'];
  const inkColor = options.inkColor ?? preset.defaultInkColor ?? '#1B1917';
  const scale: CalligraphyScale = options.scale ?? 'M';
  const continuity: Continuity = options.continuity ?? 'G1';
  const variantRotation = options.variantRotation ?? true;
  const slantDeg = options.slantDeg ?? SEGNO_B1_METRICS.defaultSlantDeg;
  const seed = options.seed ?? 'segno-calligraphy';
  const originMm: Vec2 = options.originMm ?? { x: 0, y: 0 };
  const tracking = options.tracking ?? 1.0;

  const uPerMm = CALLIGRAPHY_SCALES[scale].unitsPerMm;
  const lineStepMm =
    options.lineHeightMm ?? unitsToMm(SEGNO_B1_METRICS.lineAdvanceU, scale);

  const lines = (text || 'studio').split(/\r?\n/);
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [];
  const metricLinesMm: NonNullable<CompositionScene['metricLinesMm']> = [];
  const tokens: SynthesizedGlyphToken[] = [];
  const missingChars: string[] = [];

  // Rolling 4-slot variant tracker across whole passage (mirrors OpenType `calt` cyclic rotation)
  const charOccurrence = new Map<string, number>();
  const baseSeedOffset = hashSeed(seed) % 4;
  let orderCounter = 0;

  // Scale wide nibs/brushes harmoniously with S/M/L x-height so counters stay crisp
  const scalePenFactor =
    preset.baseWidthMm > 0.8 || preset.maxWidthMm > 1.5
      ? scale === 'S'
        ? 0.52
        : scale === 'M'
          ? 0.72
          : 1.0
      : 1.0;

  const makeSizeOverrides = (
    isConnectedInternal: boolean,
    isConnectorBridge = false
  ): Partial<PenParams> | undefined => {
    const out: Partial<PenParams> = {};
    let hasOverride = false;

    if (scalePenFactor !== 1.0) {
      out.baseWidthMm = preset.baseWidthMm * scalePenFactor;
      out.maxWidthMm = preset.maxWidthMm * scalePenFactor;
      out.minWidthMm = Math.max(0.11, preset.minWidthMm * Math.max(0.75, scalePenFactor));
      hasOverride = true;
    }

    if (penId === 's5-pointed-flex') {
      // Prevent sporadic mid-downstroke railroading gaps on normal script strokes
      out.railroadThreshold = 2.4;
      hasOverride = true;
    }

    if (isConnectorBridge || (isConnectedInternal && preset.capStyle === 'taper-flick')) {
      // Prevent mid-word taper-pinch or dark dwell blobs at socket bridges
      out.capStyle = 'round';
      out.dwellPoolFactor = 0.0;
      hasOverride = true;
    } else if (isConnectedInternal) {
      out.dwellPoolFactor = 0.0;
      hasOverride = true;
    }

    return hasOverride ? out : undefined;
  };

  let lastExitSocket: SocketFrame | null = null;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineText = lines[lineIdx];
    const lineBaselineY = originMm.y - lineIdx * lineStepMm;
    const lineOriginMm: Vec2 = { x: originMm.x, y: lineBaselineY };

    metricLinesMm.push(
      ...buildMetricLinesMm(
        lineBaselineY,
        scale,
        lines.length > 1 ? `L${lineIdx + 1}` : ''
      )
    );

    let cursorX_u = 0;
    let prevExitSocket: SocketFrame | null = null;
    let prevExitRightU: number | null = null;
    let prevChar: string | null = null;
    let wordIndex = 0;
    let inWord = false;

    const chars = Array.from(lineText);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];

      if (ch === ' ' || ch === '\t') {
        cursorX_u += SEGNO_B1_METRICS.wordSpaceU * (ch === '\t' ? 2 : 1);
        prevExitSocket = null;
        prevExitRightU = null;
        prevChar = null;
        if (inWord) {
          wordIndex++;
          inWord = false;
        }
        continue;
      }

      inWord = true;
      const isPunct = isPunctuationChar(ch);
      const isUpper = isUppercaseLetter(ch);
      const baseChar = getBaseCursiveChar(ch);

      // Determine deterministic 4-slot variant rotation
      let variantIndex = 0;
      if (variantRotation && !isPunct) {
        const seen = charOccurrence.get(baseChar) ?? 0;
        variantIndex = (baseSeedOffset + seen) % 4;
        charOccurrence.set(baseChar, seen + 1);
      }

      // High-exit -> `.alta` high-entry trigger after b, o, v, w, r
      const highEntry =
        !isPunct &&
        !isUpper &&
        prevChar !== null &&
        isHighExitChar(prevChar);

      const recipe = buildGlyphRecipe(ch, {
        highEntry,
        variantIndex,
        seed: `${seed}:L${lineIdx}:i${i}`,
      });

      const entrySpec =
        highEntry && recipe.entryHigh ? recipe.entryHigh : recipe.entryLow;

      if (recipe.missing && !missingChars.includes(ch)) missingChars.push(ch);

      const canJoinFromPrev =
        prevExitSocket !== null &&
        prevExitSocket.heightClass !== 'free' &&
        !isPunct &&
        !isUpper &&
        !recipe.missing;

      // Never allow tight tracking (< 1.0) to push nextEntry behind prevExit and create Z-loops
      if (canJoinFromPrev && prevExitRightU !== null) {
        const minCursorU = prevExitRightU - entrySpec.pos.x + 6;
        if (cursorX_u < minCursorU) {
          cursorX_u = minCursorU;
        }
      }

      const entryMm = recipeSocketToMm(
        entrySpec.pos,
        entrySpec.tangent,
        cursorX_u,
        lineOriginMm,
        scale,
        slantDeg
      );
      const entrySocket = createSocket(
        entryMm.pos,
        entryMm.tangent,
        highEntry ? 'high' : 'low',
        continuity
      );

      const exitMm = recipeSocketToMm(
        recipe.exit.pos,
        recipe.exit.tangent,
        cursorX_u,
        lineOriginMm,
        scale,
        slantDeg
      );
      const exitSocket = createSocket(
        exitMm.pos,
        exitMm.tangent,
        recipe.exit.heightClass,
        continuity
      );

      // Look ahead to check if next character continues the connected word
      const nextCh = i + 1 < chars.length ? chars[i + 1] : null;
      const hasConnectedNext =
        nextCh !== null &&
        nextCh !== ' ' &&
        nextCh !== '\t' &&
        !isPunctuationChar(nextCh) &&
        !isUppercaseLetter(nextCh) &&
        isGlyphAvailable(nextCh) &&
        recipe.exit.heightClass !== 'free';

      if (canJoinFromPrev && prevExitSocket) {
        const joinCubic = connectSocketsFair(prevExitSocket, entrySocket, continuity);
        joinCubic.p0 = { ...prevExitSocket.pos };
        joinCubic.p3 = { ...entrySocket.pos };
        const joinCurv = evalCubicCurvature(joinCubic, 1);
        entrySocket.curvature = joinCurv;

        const joinOverrides = makeSizeOverrides(true, true);
        strokes.push({
          id: `callig-join-L${lineIdx}-${i}`,
          spine: [joinCubic],
          direction: 1,
          order: orderCounter++,
          seed: `${seed}:join:${lineIdx}:${i}`,
          penId,
          inkColor,
          penUpBefore: false,
          ...(options.wobble ? { wobble: { ...options.wobble } } : {}),
          ...(joinOverrides ? { penOverrides: joinOverrides } : {}),
          meta: {
            role: 'connector',
            glyph: `${prevChar}->${recipe.glyphName}`,
            module: highEntry ? 'alta-join' : 'bassa-join',
            groupId: `L${lineIdx}-W${wordIndex}`,
          },
        });
      }

      sockets.push({
        ...entrySocket,
        label: `${recipe.glyphName}.in (${highEntry ? 'alta' : 'bassa'})`,
      });

      // Emit primary and secondary (pen-up dots, crossbars, accents) strokes
      for (let sIdx = 0; sIdx < recipe.strokes.length; sIdx++) {
        const sub = recipe.strokes[sIdx];
        const mmSpine = sub.spine.map((seg) => ({
          p0: recipeSocketToMm(seg.p0, { x: 1, y: 0 }, cursorX_u, lineOriginMm, scale, slantDeg).pos,
          p1: recipeSocketToMm(seg.p1, { x: 1, y: 0 }, cursorX_u, lineOriginMm, scale, slantDeg).pos,
          p2: recipeSocketToMm(seg.p2, { x: 1, y: 0 }, cursorX_u, lineOriginMm, scale, slantDeg).pos,
          p3: recipeSocketToMm(seg.p3, { x: 1, y: 0 }, cursorX_u, lineOriginMm, scale, slantDeg).pos,
        }));

        const isFirstStrokeOfWord = !canJoinFromPrev && sIdx === 0;
        const penUpBefore =
          sIdx === 0
            ? isFirstStrokeOfWord && (lineIdx > 0 || i > 0)
            : Boolean(sub.penUpBefore);

        const isInternalBody = sIdx === 0 && (hasConnectedNext || canJoinFromPrev);
        const penOverrides = makeSizeOverrides(isInternalBody, false);

        strokes.push({
          id: `callig-L${lineIdx}-${i}-${sIdx}-${recipe.glyphName}`,
          spine: mmSpine,
          direction: 1,
          order: orderCounter++,
          seed: `${seed}:g:${lineIdx}:${i}:${sIdx}`,
          penId,
          inkColor,
          penUpBefore,
          ...(options.wobble ? { wobble: { ...options.wobble } } : {}),
          ...(penOverrides ? { penOverrides } : {}),
          meta: {
            role: sub.role,
            glyph: ch,
            module: recipe.glyphName,
            groupId: `L${lineIdx}-W${wordIndex}`,
          },
        });
      }

      if (!isPunct && recipe.exit.heightClass !== 'free') {
        // Store actual curvature of the glyph's terminal cubic segment on exitSocket for true G2 chaining
        const bodyStroke = strokes.find(
          (st) => st.id === `callig-L${lineIdx}-${i}-0-${recipe.glyphName}`
        );
        if (bodyStroke && bodyStroke.spine.length > 0) {
          const lastSeg = bodyStroke.spine[bodyStroke.spine.length - 1];
          exitSocket.curvature = evalCubicCurvature(lastSeg, 1);
        }
        sockets.push({
          ...exitSocket,
          label: `${recipe.glyphName}.out (${recipe.exit.heightClass})`,
        });
        lastExitSocket = exitSocket;
      }

      tokens.push({
        char: ch,
        baseChar,
        glyphName: recipe.glyphName,
        highEntry,
        highExit: recipe.exit.heightClass === 'high',
        variantIndex,
        lineIndex: lineIdx,
        wordIndex,
      });

      const prevExitX_u = cursorX_u + recipe.exit.pos.x;
      cursorX_u += recipe.advanceWidth * tracking;
      prevExitSocket = recipe.exit.heightClass === 'free' ? null : exitSocket;
      prevExitRightU = recipe.exit.heightClass === 'free' ? null : prevExitX_u;
      prevChar = isPunct || isUpper ? null : ch;
    }
  }

  let bounds: { x: number; y: number; width: number; height: number } | null = null;
  for (const st of strokes) {
    bounds = mergeBounds(bounds, computeSpineBounds(st.spine));
  }

  if (metricLinesMm.length > 0 && bounds) {
    const minMetricY = Math.min(...metricLinesMm.map((m) => m.y));
    const maxMetricY = Math.max(...metricLinesMm.map((m) => m.y));
    bounds = mergeBounds(bounds, {
      x: bounds.x,
      y: minMetricY,
      width: Math.max(bounds.width, 10),
      height: Math.max(1, maxMetricY - minMetricY),
    });
  }

  const finalBounds = bounds
    ? {
        x: bounds.x - 4,
        y: bounds.y - 4,
        width: Math.max(20, bounds.width + 8),
        height: Math.max(15, bounds.height + 8),
      }
    : {
        x: originMm.x - 4,
        y: originMm.y - unitsToMm(350, scale),
        width: 80,
        height: unitsToMm(1100, scale),
      };

  return {
    id: `calligraphy-${hashSeed(`${text}:${penId}:${scale}`)}`,
    title: options.title ?? `Calligraphy · ${text.replace(/\n/g, ' / ')}`,
    subtitle:
      options.subtitle ??
      `Segno B1 (${scale}, ${uPerMm.toFixed(1)} u/mm) · ${continuity} joins · ${slantDeg.toFixed(1)}° slant`,
    boundsMm: finalBounds,
    strokes,
    sockets,
    metricLinesMm,
    metadata: {
      text,
      scale,
      penId,
      continuity,
      slantDeg,
      variantRotation,
      tokens,
      // Characters of the text that have no shape yet, in order of appearance, each once
      ...(missingChars.length > 0 ? { missingChars } : {}),
      ...(lastExitSocket ? { lastExitSocket } : {}),
    },
  };
}
