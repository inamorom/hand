import type { CubicBezier, PenStrategyId, Stroke, Vec2 } from './types';

const PEN_ID_REGISTRY: Record<PenStrategyId, true> = {
  's1-fineliner-308': true,
  's1-lumocolor-halo': true,
  's2-pocket-brush': true,
  's-pentel-hyperreal': true,
  's3-woody-dry': true,
  's3-woody-dry-side': true,
  's3-woody-wet': true,
  's-bic-ballpoint': true,
  's-gesso-pastel': true,
  's-gesso-conte': true,
  's4-quilted-exemplar': true,
  's-sumi-wick': true,
  's-sailor-fude': true,
  's-kakimori-brass': true,
  's-pilot-parallel': true,
  's-ruling-pen': true,
  's5-broad-nib': true,
  's5-pointed-flex': true,
  's5-architect-nib': true,
  's-dip-quill': true,
  's-bamboo-reed': true,
  's-graphite-pencil': true,
  's-charcoal-vine': true,
  's5-skeletal-brush': true,
  's6-hybrid-grain': true,
  's-ink-hatch': true,
  's-stipple-pointillism': true,
  's-engraving-burin': true,
  's-sketchy-multipass': true,
  's-calligraphic-ribbon-3d': true,
};

const VALID_PEN_IDS: ReadonlySet<PenStrategyId> = new Set<PenStrategyId>(
  Object.keys(PEN_ID_REGISTRY) as PenStrategyId[],
);

function isFiniteVec2(v: unknown): v is Vec2 {
  if (typeof v !== 'object' || v === null) return false;
  const obj = v as Record<string, unknown>;
  return (
    typeof obj.x === 'number' &&
    Number.isFinite(obj.x) &&
    typeof obj.y === 'number' &&
    Number.isFinite(obj.y)
  );
}

function parseCubic(raw: unknown, idx: number, strokeId: string): CubicBezier {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`Invalid cubic segment #${idx} in stroke "${strokeId}"`);
  }
  const obj = raw as Record<string, unknown>;
  if (
    !isFiniteVec2(obj.p0) ||
    !isFiniteVec2(obj.p1) ||
    !isFiniteVec2(obj.p2) ||
    !isFiniteVec2(obj.p3)
  ) {
    throw new Error(
      `Invalid control point in segment #${idx} of stroke "${strokeId}"`,
    );
  }
  return {
    p0: { x: obj.p0.x, y: obj.p0.y },
    p1: { x: obj.p1.x, y: obj.p1.y },
    p2: { x: obj.p2.x, y: obj.p2.y },
    p3: { x: obj.p3.x, y: obj.p3.y },
  };
}

function parseNumberList(
  raw: unknown,
  field: string,
  strokeId: string,
): number[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error(`Stroke "${strokeId}" ${field} must be an array of numbers`);
  }
  return raw.map((v, i) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`Stroke "${strokeId}" ${field}[${i}] must be a finite number`);
    }
    return v;
  });
}

function validateAndCloneStroke(raw: unknown, index: number): Stroke {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error(`Stroke at index ${index} must be an object`);
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || obj.id.length === 0) {
    throw new Error(`Stroke at index ${index} is missing valid string id`);
  }
  const id = obj.id;

  if (!Array.isArray(obj.spine)) {
    throw new Error(`Stroke "${id}" is missing spine array`);
  }
  const spine = obj.spine.map((seg, segIdx) => parseCubic(seg, segIdx, id));

  if (obj.direction !== 1 && obj.direction !== -1) {
    throw new Error(`Stroke "${id}" has invalid direction (expected 1 or -1)`);
  }

  if (typeof obj.order !== 'number' || !Number.isFinite(obj.order)) {
    throw new Error(`Stroke "${id}" has invalid numeric order`);
  }

  if (
    typeof obj.seed !== 'string' &&
    (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed))
  ) {
    throw new Error(`Stroke "${id}" has invalid seed`);
  }

  if (
    typeof obj.penId !== 'string' ||
    !VALID_PEN_IDS.has(obj.penId as PenStrategyId)
  ) {
    throw new Error(`Stroke "${id}" has unknown penId "${String(obj.penId)}"`);
  }

  if (typeof obj.inkColor !== 'string' || obj.inkColor.length === 0) {
    throw new Error(`Stroke "${id}" is missing inkColor`);
  }

  const out: Stroke = {
    id,
    spine,
    direction: obj.direction,
    order: obj.order,
    seed: obj.seed,
    penId: obj.penId as PenStrategyId,
    inkColor: obj.inkColor,
  };

  if (obj.widthProfile !== undefined) {
    if (!Array.isArray(obj.widthProfile)) {
      throw new Error(`Stroke "${id}" widthProfile must be an array`);
    }
    out.widthProfile = obj.widthProfile.map((wp, wpIdx) => {
      if (typeof wp !== 'object' || wp === null) {
        throw new Error(`Stroke "${id}" widthProfile[${wpIdx}] must be object`);
      }
      const w = wp as Record<string, unknown>;
      if (
        typeof w.u !== 'number' ||
        !Number.isFinite(w.u) ||
        typeof w.widthMm !== 'number' ||
        !Number.isFinite(w.widthMm)
      ) {
        throw new Error(`Stroke "${id}" widthProfile[${wpIdx}] invalid`);
      }
      return { u: w.u, widthMm: w.widthMm };
    });
  }

  // What the hand did (Apple Pencil pressure and tilt). Without these two lists a
  // saved stroke comes back as a different stroke (lista unica 103 / E28, G44).
  const recordedPressures = parseNumberList(obj.recordedPressures, 'recordedPressures', id);
  if (recordedPressures) out.recordedPressures = recordedPressures;
  const recordedTilts = parseNumberList(obj.recordedTilts, 'recordedTilts', id);
  if (recordedTilts) out.recordedTilts = recordedTilts;

  if (obj.penUpBefore !== undefined) {
    if (typeof obj.penUpBefore !== 'boolean') {
      throw new Error(`Stroke "${id}" penUpBefore must be boolean`);
    }
    out.penUpBefore = obj.penUpBefore;
  }

  if (obj.wobble !== undefined) {
    if (typeof obj.wobble !== 'object' || obj.wobble === null || Array.isArray(obj.wobble)) {
      throw new Error(`Stroke "${id}" wobble must be an object`);
    }
    out.wobble = { ...(obj.wobble as Stroke['wobble']) };
  }

  if (obj.penOverrides !== undefined) {
    if (
      typeof obj.penOverrides !== 'object' ||
      obj.penOverrides === null ||
      Array.isArray(obj.penOverrides)
    ) {
      throw new Error(`Stroke "${id}" penOverrides must be an object`);
    }
    out.penOverrides = { ...(obj.penOverrides as Stroke['penOverrides']) };
  }

  if (obj.envelopes !== undefined) {
    if (
      typeof obj.envelopes !== 'object' ||
      obj.envelopes === null ||
      Array.isArray(obj.envelopes)
    ) {
      throw new Error(`Stroke "${id}" envelopes must be an object`);
    }
    out.envelopes = JSON.parse(JSON.stringify(obj.envelopes)) as Stroke['envelopes'];
  }

  if (obj.solvedEnvelopeSplines !== undefined) {
    if (
      typeof obj.solvedEnvelopeSplines !== 'object' ||
      obj.solvedEnvelopeSplines === null ||
      Array.isArray(obj.solvedEnvelopeSplines)
    ) {
      throw new Error(`Stroke "${id}" solvedEnvelopeSplines must be an object`);
    }
    out.solvedEnvelopeSplines = JSON.parse(
      JSON.stringify(obj.solvedEnvelopeSplines),
    ) as Stroke['solvedEnvelopeSplines'];
  }

  if (obj.meta !== undefined) {
    if (typeof obj.meta !== 'object' || obj.meta === null || Array.isArray(obj.meta)) {
      throw new Error(`Stroke "${id}" meta must be an object`);
    }
    out.meta = { ...(obj.meta as Stroke['meta']) };
  }

  return out;
}

export function serializeStrokesJson(strokes: Stroke[]): string {
  const sanitized = strokes.map((s, idx) => validateAndCloneStroke(s, idx));
  return JSON.stringify(sanitized, null, 2);
}

export function parseStrokesJson(json: string): Stroke[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error(
      `Failed to parse Segno strokes JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const list: unknown = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as Record<string, unknown>).strokes)
      ? (parsed as Record<string, unknown>).strokes
      : null;

  if (!Array.isArray(list)) {
    throw new Error(
      'Segno strokes JSON must be an array of strokes or an object with a "strokes" array',
    );
  }

  return list.map((item, idx) => validateAndCloneStroke(item, idx));
}
