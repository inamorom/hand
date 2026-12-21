import type {
  CompositionScene,
  Continuity,
  CubicBezier,
  PenStrategyId,
  SocketFrame,
  Stroke,
  Vec2,
} from './types';
import type { EnvelopeKnot } from './envelopes';
import {
  compileSpineGraph,
  evalCompiledSpineGraph,
  type CompiledSpineGraph,
} from './spineRules';
import {
  addVec,
  buildSpineArcLut,
  computeSpineBounds,
  crossVec,
  distVec,
  dotVec,
  evalCubic,
  evalCubicDeriv1,
  evalSpineAtArcLength,
  fitHobbySpline,
  fitSmoothCubics,
  hobbyVelocity,
  lenVec,
  lerpVec,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  spineArcLength,
  subVec,
  type SpineArcLut,
} from './geometry';
import { createSocket } from './socket';
import { fbm1D, hashSeed, mulberry32 } from './prng';
import type { Libreria, Ritocchi } from './grammatica';
import {
  BUILTIN_ARCHETYPES,
  buildCustomArchetype,
  buildLocalPartsFromGrammar,
  createDefaultCustomObjectDef,
  getCustomObjectDefinition,
  getElementArchetype,
  listCustomArchetypes,
  listElementArchetypes,
  registerElementArchetype,
  syncCustomArchetypes,
  type CustomObjectBodyKind,
  type CustomObjectDefinition,
} from './sceneArchetypes';
import {
  SCENE_POPULATION_PRESETS,
  SCENE_PRESET_ORDER,
  listScenePopulationPresets,
  type ScenePresetId,
} from './scenePresets';

// Re-export registries, custom object creator & presets cleanly from this single public entry point
export {
  BUILTIN_ARCHETYPES,
  buildCustomArchetype,
  buildLocalPartsFromGrammar,
  createDefaultCustomObjectDef,
  getElementArchetype,
  listCustomArchetypes,
  listElementArchetypes,
  registerElementArchetype,
  syncCustomArchetypes,
  SCENE_POPULATION_PRESETS,
  SCENE_PRESET_ORDER,
  listScenePopulationPresets,
  type CustomObjectBodyKind,
  type CustomObjectDefinition,
  type ScenePresetId,
};

// ============================================================================
// A. Sheet & Formats
// ============================================================================

export type CanvasFormatId = 'a5' | 'a4' | 'a3' | 'quadrato' | 'panoramico' | 'custom';

export interface SheetMarginEdges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SheetSpec {
  format: CanvasFormatId;
  widthMm: number;
  heightMm: number;
  marginMm: number;
  marginEdges?: SheetMarginEdges;
}

export const CANVAS_FORMATS: Record<
  Exclude<CanvasFormatId, 'custom'>,
  { label: string; widthMm: number; heightMm: number }
> = {
  a5: { label: 'A5 (148 × 210 mm)', widthMm: 148, heightMm: 210 },
  a4: { label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  a3: { label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  quadrato: { label: 'Quadrato (260 × 260 mm)', widthMm: 260, heightMm: 260 },
  panoramico: { label: 'Panoramico (340 × 220 mm)', widthMm: 340, heightMm: 220 },
};

// ============================================================================
// B. Generic Part Rigidity & Bounding-Volume Model
// ============================================================================

export type PartRole = 'body' | 'connector' | 'anchor-root' | 'crown' | 'tail' | 'accent';
export type RigidityLevel = 'rigid' | 'semi' | 'soft';
export type OverlapRule = 'forbid' | 'limit' | 'allow';
export type BoundsKind = 'circle' | 'capsule' | 'obb' | 'none';
export type FreedomMode = 'anchored' | 'slide-on-zone' | 'free-head' | 'elastic-connector';
export type ElasticConnectorStyle =
  | 's-arc'
  | 'looping-stem'
  | 'helical-coil'
  | 'elastic-arch'
  | 'taut-bridge'
  | 'ribbon-flow';

export interface RigidityProfile {
  rigidity: RigidityLevel;
  /** Continuous 0 (strictly stiff) .. 1 (fully fluid). */
  flexibility: number;
  overlapRule: OverlapRule;
  /** Tolerated peer overlaps before repulsion triggers (0 for 'forbid', >=1 for 'limit'). */
  maxOverlaps: number;
  boundsKind: BoundsKind;
  /** Clearance halo around tight stroke volume (mm, >= 0). */
  paddingMm: number;
  freedomMode: FreedomMode;
  connectorStyle?: ElasticConnectorStyle;
  /** Target arc slack vs rest chord (1.0 = natural; >1.0 = loops/sway). */
  slackFactor?: number;
  /** 0 = fixed heading, 1 = aligns freely with incoming elastic connector chord. */
  rotationCompliance?: number;
}

export interface PartBlueprint {
  id: string;
  label: string;
  role: PartRole;
  defaultRigidity: RigidityProfile;
  attachTo?: { partId: string; port: 'start' | 'end' | 'center' | 'top' };
  continuity: Continuity;
}

export type BuiltinArchetypeId =
  | 'rosetta-stelo'
  | 'gomitolo-spirale'
  | 'stelo-baffi'
  | 'lobi-impilati'
  | 'colonna-elica'
  | 'anello-gradiente'
  | 'anemone-viticci'
  | 'nastro-continuo';

export type ArchetypeId = BuiltinArchetypeId | (string & {});

export interface ArchetypeBuildInput {
  instanceId: string;
  seed: number;
  scale: number;
  reachMm: number;
  aspectRatio: number;
  loopCount: number;
  flexibility: number;
  params?: Record<string, number | boolean | string>;
}

export interface LocalPartGeometry {
  partId: string;
  /** Pure CubicBezier chains in local frame (entry port at (0,0), growth axis +x). */
  spines: CubicBezier[][];
  exitPort: { pos: Vec2; dir: Vec2 };
  penUpBefore?: boolean;
  /** Optional local OBB alignment ('local-frame' prevents PCA axis flips on ovals/ribbons). */
  obbAlign?: 'local-frame' | 'pca';
}

export interface GrammarAdapterSource {
  libreria: Libreria;
  radice: string;
  ritocchi?: Ritocchi;
  /** Optional nominal scale multiplier to fit target mm. */
  scaleMm?: number;
}

export interface ElementArchetype {
  id: ArchetypeId;
  label: string;
  shortLabel: string;
  description: string;
  /** Compact normalized 0..24 SVG path snippet for archetype picker cards. */
  iconSvgPath: string;
  defaultReachMm: number;
  defaultLoopCount: number;
  defaultAspectRatio: number;
  /** Optional deterministic parameter signature for custom objects to invalidate prototype cache on edits. */
  paramSignature?: string;
  parts: PartBlueprint[];
  /** Optional bridge to `src/core/grammatica` (`Libreria` + `radice`) for rigid/semi body parts. */
  grammarSource?: GrammarAdapterSource;
  /** Pure local-frame builder for non-connector parts (cached across solver drag frames). */
  buildLocalParts: (input: ArchetypeBuildInput) => LocalPartGeometry[];
}

// ============================================================================
// C. Parametric Spawn Zones (1..N per sheet) & Ribbon-on-Spine Specs
// ============================================================================

export type SpawnZoneShape = 'line' | 'band' | 'rect' | 'ellipse' | 'arc-curve' | 'cluster';
export type SpawnDistributionLaw =
  | 'poisson'
  | 'even'
  | 'jittered'
  | 'cluster-burst'
  | 'gradient-density'
  | 'chain-walk';

export type RibbonFoldStyle = 'scribble-soil' | 'root-tangle' | 'wave-line' | 'open-loops';

export interface RibbonPathSpec {
  /** Normalized [0..1] sheet coordinates for draggable spine vertices (len >= 2). */
  spineControlPoints: Vec2[];
  /** Spine interpolation continuity ('G0' | 'G1' | 'C1' | 'G2', default 'G2'). */
  spineContinuity: Continuity;
  ribbonFoldStyle: RibbonFoldStyle;
  /** Lateral fold amplitude in mm (1.5..56). */
  amplitudeMm: number;
  /** Motif frequency / density multiplier (0.3..2.0). */
  density: number;
  /** Lateral thickness multiplier (0.25..3.0, default 1.0). */
  ribbonThicknessScale: number;
  /** Hyperbolic caustic inner-bend pinch damping (0..1, default 0.85). */
  foldDamping?: number;
  showSpineGuide: boolean;
}

export interface GroundRibbonSpec {
  enabled: boolean;
  style: RibbonFoldStyle | 'none';
  amplitudeMm: number;
  density: number; // 0.3..2.0
  /** Optional normalized [0..1] sheet control points for custom bent spine (len >= 2). */
  spineControlPoints?: Vec2[];
  spineContinuity?: Continuity;
  /** Optional alias; effective style = ribbonFoldStyle ?? style. */
  ribbonFoldStyle?: RibbonFoldStyle;
  ribbonThicknessScale?: number;
  foldDamping?: number;
  showSpineGuide?: boolean;
}

/** Un fiore di un'area: il suo nome fisso e il posto che occupa nella disposizione. */
export interface ZoneRosterItem {
  id: number;
  place: number;
}

/**
 * Chi c'è in un'area. Nasce la prima volta che si aggiunge o si toglie un fiore
 * (prima non serve: i fiori sono 0..count-1, ciascuno al suo posto).
 *
 * L'identità (`id`) non cambia mai e non si riusa: i ritocchi restano al loro
 * fiore. Nelle leggi a caso (poisson, cluster-burst) il posto è per sempre; in
 * quelle regolari aggiungere un fiore stringe la fila, e ognuno va al posto
 * nuovo più vicino (`setZoneCount`).
 */
export interface ZoneRoster {
  /** Forma e legge per cui valgono i posti; se cambiano, i posti si ricompattano. */
  law: string;
  /** Quanti fiori aveva la disposizione di partenza. */
  base: number;
  /** Posti disposti dalla legge, compresi quelli lasciati vuoti da chi è stato tolto. */
  places: number;
  /** I fiori sul foglio, in ordine di nascita. */
  items: ZoneRosterItem[];
  /** Messi a dormire abbassando il numero; il primo a tornare è l'ultimo. */
  asleep: ZoneRosterItem[];
  /** Il prossimo nome mai usato. */
  next: number;
}

export interface SpawnZone {
  id: string;
  label: string;
  enabled: boolean;
  shape: SpawnZoneShape;
  /** Normalized sheet coords [0..1] (center for rect/ellipse/band/cluster; start for line/arc-curve). */
  origin: Vec2;
  /** Normalized end point [0..1] for 'line' | 'arc-curve'. */
  end?: Vec2;
  /** Normalized width/height fractions [0..1] for 'rect' | 'ellipse' | 'band' | 'cluster'. */
  size: Vec2;
  /** Signed bow fraction (-1..+1) perpendicular to chord for 'arc-curve'. */
  arcBulge?: number;
  rotationDeg: number;
  distribution: SpawnDistributionLaw;
  /** 0..80. Per cambiarlo senza rimescolare i fiori usare `setZoneCount` / `removeInstance`. */
  count: number;
  roster?: ZoneRoster;
  /** Posto dell'area nel conteggio di scena (mix "a turno", grafici per indice), fissato quando un'area prima di lei sparisce. */
  firstIndex?: number;
  /** Un'area copiata disegna come l'originale: stesso dado, preso dal suo nome. */
  seedId?: string;
  minSpacingMm: number;
  jitter: number; // 0..1
  /** -1..+1 density warp for 'gradient-density' (+ packs near u=1, - near u=0). */
  densityBias?: number;
  /** 0..1 radial tightness for 'cluster-burst'. */
  clusterSpread?: number;
  growthAngleDeg: number;
  growthAngleMode: 'fixed' | 'zone-normal' | 'radial-out' | 'tangent';
  /** Outward fan spread (deg) across zone parameter u ∈ [0,1]. */
  fanSpreadDeg: number;
  angleJitterDeg: number;
  /** Nominal elastic connector reach (mm); 0 = body sits directly on anchor. */
  reachMm: number;
  /**
   * Lo stelo segue l'oggetto della libreria finché `reachMm` vale ancora questo
   * numero. Appena si cambia a mano la lunghezza, il legame si scioglie da sé.
   */
  reachLinkedMm?: number;
  respectSheetMargin: boolean;
  groundRibbon?: GroundRibbonSpec;
  /** Used when typeMix.mode === 'zone-assigned' (or when isSingleObject is true). */
  assignedArchetypes?: TypeMixEntry[];
  /** Marks a 1-element direct placement zone (exact anchor at center + always uses assignedArchetypes[0]). */
  isSingleObject?: boolean;
}

// ============================================================================
// D. Element-Type Mix & Rule-3 1D Spatial Fields
// ============================================================================

export type TypeMixMode =
  | 'single'
  | 'weighted-random'
  | 'cycle'
  | 'spatial-gradient'
  | 'zone-assigned';

export interface TypeMixEntry {
  archetypeId: ArchetypeId;
  weight: number;
  inkColor?: string;
}

export interface TypeMixRule {
  mode: TypeMixMode;
  singleArchetypeId: ArchetypeId;
  entries: TypeMixEntry[];
  gradientAxis?: Exclude<SpatialFieldAxis, 'index'>;
  gradientBlend?: number; // 0 = crisp bands, 1 = soft stochastic blend
}

export type SpatialFieldAxis = 'x' | 'y' | 'radial' | 'along-zone' | 'index';
export type SpatialFieldTarget =
  | 'scale'
  | 'reachMm'
  | 'leanDeg'
  | 'aspectRatio'
  | 'loopCount'
  | 'rigidity'
  | 'density';
export type SpatialFieldCombineMode = 'multiply' | 'add' | 'replace';

export interface SpatialFieldRule {
  id: string;
  label: string;
  enabled: boolean;
  axis: SpatialFieldAxis;
  /** Optional rotated axis angle (deg) for diagonal sheet gradients (e.g. 135°). */
  axisAngleDeg?: number;
  zoneIds?: string[];
  target: SpatialFieldTarget;
  combineMode: SpatialFieldCombineMode;
  valueMin: number;
  valueMax: number;
  unit: string;
  /** Rule-3 compliant knots (step/C0/C1/C2 + spanMode), evaluated via compileSpineGraph. */
  knots: EnvelopeKnot[];
}

// ============================================================================
// E. Rigidity Policy, Solver Config & Per-Instance Overrides
// ============================================================================

export interface SceneRigidityPolicy {
  /** Optional scene-wide override for rigid/semi bodies ('auto' keeps archetype default). */
  rigidBoundsOverride: BoundsKind | 'auto';
  rigidPaddingMm?: number;
  rigidOverlapRule?: OverlapRule;
  connectorStyleOverride: ElasticConnectorStyle | 'auto';
  /** Shifts continuous flexibility [-1..+1] across all movable parts. */
  globalFlexibilityBias: number;
}

export interface PopulationSolverConfig {
  /** 0 = bypassed (no relaxation; Version C draws dashed 'saltato' arc), max 40. */
  iterations: number;
  repulsionStrength: number; // 0..1
  respectMargins: boolean;
  /** Scene ceiling on tolerated rigid overlaps per element (0 = strict non-overlap). */
  maxAllowedRigidOverlaps: number;
  /** 0 = stiff tether near rest pose, 1 = rigid body glides freely while soft stem stretches. */
  stemElasticity: number;
  /** True = soft connectors/roots cross freely; false = treat soft connectors as 'limit'. */
  allowSoftOverlap: boolean;
  /** Diagnostic flag for Gio Q#5; true allows soft stems behind/over foreign rigid bodies. */
  allowSoftOverRigid?: boolean;
}

/** Ciò che si vede nel momento in cui un oggetto viene bloccato. Coordinate di foglio [0..1]. */
export interface PinnedPose {
  anchor: Vec2;
  head: Vec2;
  restHead: Vec2;
  launchAngleRad: number;
  headAngleRad: number;
  scale: number;
  reachMm: number;
  aspectRatio: number;
  loopCount: number;
  archetypeId: ArchetypeId;
  seedKey: string;
  /** `rotationDeg` di quando è stato fermato: girarlo dopo conta da qui. */
  rotationDeg: number;
}

/** Posa dell'oggetto nel momento in cui è stata disegnata la sua spina. */
export interface SpineFrame {
  /** Testa, in coordinate di foglio [0..1]. */
  head: Vec2;
  angleRad: number;
  scale: number;
}

export interface ElementManualOverride {
  instanceId: string;
  anchorOffsetMm?: Vec2;
  /** Direct drag displacement of rigid body relative to its parametric rest pose (mm). */
  headOffsetMm?: Vec2;
  rotationDeg?: number;
  scale?: number;
  /** Pinned (📌): invMass = 0 during relaxation; unlocked neighbors dodge around it. */
  locked?: boolean;
  /** Posa ferma di un oggetto bloccato (`lockInstance`). Senza, `locked` ferma la posizione di riposo. */
  pinned?: PinnedPose;
  /** Messo a mano (`moveInstance`): resta dov'è stato lasciato e si scansano gli altri. */
  placed?: boolean;
  /** Variazione da cui nasce il disegno; una copia porta quella dell'originale. */
  seedKey?: string;
  reachMm?: number;
  aspectRatio?: number;
  loopCount?: number;
  /** Temporary repulsion bypass (e.g. Alt+drag per #84). */
  suspendRepulsion?: boolean;
  archetypeId?: ArchetypeId;
  bodyRigidity?: Partial<RigidityProfile>;
  connectorRigidity?: Partial<RigidityProfile>;
  /** Optional custom ribbon spine control points in normalized [0..1] sheet coordinates. */
  spineControlPoints?: Vec2[];
  /** Senza, i punti valgono per la posa di riposo. Scritto da `setInstanceSpine`. */
  spineFrame?: SpineFrame;
  spineContinuity?: Continuity;
  ribbonFoldStyle?: RibbonFoldStyle;
  ribbonThicknessScale?: number;
  showSpineGuide?: boolean;
}

/**
 * Dove si erano assestati i fiori di un'area dopo l'ultimo gesto: spostamento
 * dal riposo in mm, e il giro residuo della testa. Il calcolo riparte da qui,
 * così togliere o fermare un fiore non fa ripartire da capo tutti gli altri.
 * Vale finché le regole dell'area sono quelle (`rules`); se cambiano si ignora.
 */
export interface SettledZone {
  rules: number;
  at: Record<string, { x: number; y: number; turn: number }>;
}

export interface ScenePopulationSpec {
  id: string;
  title: string;
  sheet: SheetSpec;
  seed: string | number;
  zones: SpawnZone[];
  typeMix: TypeMixRule;
  spatialFields: SpatialFieldRule[];
  rigidityPolicy: SceneRigidityPolicy;
  solver: PopulationSolverConfig;
  manualOverrides: Record<string, ElementManualOverride>;
  /** Assestamento per area, scritto dai gesti (`settleScene`). */
  settled?: Record<string, SettledZone>;
  /** Optional self-contained custom parametric object definitions saved with the scene. */
  customObjects?: CustomObjectDefinition[];
  monochromeBlack: boolean;
  penId: PenStrategyId;
}

// ============================================================================
// F. Solved Output, Bounds, Telemetry & Hit-Testing
// ============================================================================

export interface SolvedRibbonSpine {
  /** Draggable spine vertex positions in world mm. */
  controlPointsMm: Vec2[];
  /** Curve midpoints between consecutive control vertices (click to insert bend). */
  insertMidpointsMm: Vec2[];
  /** Smooth/polyline guide curve in world mm. */
  guideCurve: CubicBezier[];
  arcLengthMm: number;
  continuity: Continuity;
  foldStyle: RibbonFoldStyle;
  /** False when synthesized as default 3-pt spine from legacy zone/instance. */
  isCustomSpine: boolean;
  showGuide: boolean;
  /** Optional fold amplitude hint in mm used for body hit-test proximity. */
  amplitudeMm?: number;
}

export interface Aabb2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ComputedPartBounds {
  partId: string;
  role: PartRole;
  rigidity: RigidityLevel;
  overlapRule: OverlapRule;
  boundsKind: BoundsKind;
  paddingMm: number;
  center: Vec2;
  radiusMm?: number; // circle & capsule
  segmentA?: Vec2; // capsule
  segmentB?: Vec2; // capsule
  halfExtents?: Vec2; // obb (including paddingMm)
  angleRad?: number; // obb orientation
  aabb: Aabb2D;
  collided: boolean;
  overlapCount: number;
  exceedsBudget: boolean;
}

export interface DisplacementVector {
  from: Vec2;
  to: Vec2;
  deltaMm: Vec2;
  lengthMm: number;
}

export interface SolvedPart {
  partId: string;
  label: string;
  role: PartRole;
  rigidity: RigidityProfile;
  spines: CubicBezier[][];
  entrySocket: SocketFrame;
  exitSocket: SocketFrame;
  bounds: ComputedPartBounds;
  penUpBefore: boolean;
  inkColor: string;
}

export interface SolvedElementInstance {
  instanceId: string; // `${zoneId}:${slotIndex}`
  zoneId: string;
  /** Nome fisso del fiore dentro la sua area (non il suo posto nella fila). */
  slotIndex: number;
  zoneU: number;
  globalIndex: number;
  archetypeId: ArchetypeId;
  anchorPos: Vec2;
  launchAngleRad: number;
  restHeadPos: Vec2;
  finalHeadPos: Vec2;
  restHeadAngleRad: number;
  finalHeadAngleRad: number;
  scale: number;
  reachMm: number;
  aspectRatio: number;
  loopCount: number;
  locked: boolean;
  hasManualOverride: boolean;
  /** Messo a mano, e la mano chiedeva di andare oltre: dice che cosa l'ha fermato. */
  stoppedBy?: 'margine';
  /** Variazione da cui è nato il disegno (vedi `ElementManualOverride.seedKey`). */
  seedKey: string;
  inkColor: string;
  evaluatedFields: Record<SpatialFieldTarget, number>;
  displacement: DisplacementVector;
  parts: SolvedPart[];
  /** Exposed for nastro-continuo, custom nastro objects, or instances with override.spineControlPoints. */
  ribbonSpine?: SolvedRibbonSpine;
}

export interface ZoneHandlePositions {
  center: Vec2;
  p0?: Vec2;
  p1?: Vec2;
  resizeRx?: Vec2;
  resizeRy?: Vec2;
  arcBulge?: Vec2;
  densityHandle: Vec2;
}

export interface SolvedSpawnZone {
  zoneId: string;
  label: string;
  shape: SpawnZoneShape;
  enabled: boolean;
  worldCenterMm: Vec2;
  worldBoundaryMm: Vec2[];
  handles: ZoneHandlePositions;
  /** Un oggetto messo da solo: si prende l'oggetto, l'area non ha maniglie sue. */
  isSingleObject?: boolean;
  anchorsMm: Vec2[];
  groundRibbonSpines: CubicBezier[][];
  /** Exposed whenever zone.enabled && groundRibbon?.enabled && effective style !== 'none'. */
  ribbonSpine?: SolvedRibbonSpine;
}

export interface RigidCollisionPair {
  instanceA: string;
  partA: string;
  instanceB: string;
  partB: string;
  depthMm: number;
  contactPoint: Vec2;
  normalAB: Vec2;
  exceedsBudget: boolean;
}

export interface SpatialFieldGridSample {
  posMm: Vec2;
  u: number;
  value: number;
  fieldId: string;
  target: SpatialFieldTarget;
}

export interface ScenePopulationTelemetry {
  elementCount: number;
  rigidPairOverlaps: number;
  budgetExceededPairs: number;
  softCrossingCount: number;
  softOverRigidCount: number;
  outOfMarginCount: number;
  avgDisplacementMm: number;
  maxDisplacementMm: number;
  iterationsRun: number;
  converged: boolean;
  solverMs: number;
  rigidCollisions: RigidCollisionPair[];
  softCrossingPoints: Vec2[];
}

export interface SolvedScenePopulation {
  specId: string;
  sheet: SheetSpec;
  marginRectMm: Aabb2D;
  zones: SolvedSpawnZone[];
  elements: SolvedElementInstance[];
  fieldSamples: SpatialFieldGridSample[];
  telemetry: ScenePopulationTelemetry;
}

export type SceneHitTarget =
  | { kind: 'instance-body'; instanceId: string; partId: string }
  | { kind: 'instance-anchor'; instanceId: string }
  | { kind: 'zone-handle'; zoneId: string; handle: keyof ZoneHandlePositions }
  | { kind: 'zone-body'; zoneId: string }
  | {
      kind: 'ribbon-spine-handle';
      ownerKind: 'zone' | 'instance';
      ownerId: string;
      pointIndex: number;
    }
  | {
      kind: 'ribbon-spine-insert';
      ownerKind: 'zone' | 'instance';
      ownerId: string;
      insertAfterIndex: number;
    }
  | {
      kind: 'ribbon-spine-body';
      ownerKind: 'zone' | 'instance';
      ownerId: string;
    };

// ============================================================================
// Internal Numeric Utilities
// ============================================================================

const DEG_TO_RAD = Math.PI / 180;
const MONO_BLACK = '#111214';
const EPS = 1e-9;
export const MAX_ZONE_COUNT = 80;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function unitFromAngle(rad: number): Vec2 {
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

function aabbIntersects(a: Aabb2D, b: Aabb2D): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function resolveMarginRectMm(sheet: SheetSpec): Aabb2D {
  const m = Math.max(0, Number.isFinite(sheet.marginMm) ? sheet.marginMm : 0);
  const edges = sheet.marginEdges;
  const left = edges ? Math.max(0, edges.left) : m;
  const right = edges ? Math.max(0, edges.right) : m;
  const bottom = edges ? Math.max(0, edges.bottom) : m;
  const top = edges ? Math.max(0, edges.top) : m;
  const minX = Math.min(left, sheet.widthMm * 0.48);
  const maxX = Math.max(minX, sheet.widthMm - right);
  const minY = Math.min(bottom, sheet.heightMm * 0.48);
  const maxY = Math.max(minY, sheet.heightMm - top);
  return { minX, minY, maxX, maxY };
}

function clampToAabb(pt: Vec2, rect: Aabb2D): Vec2 {
  return {
    x: clamp(pt.x, rect.minX, rect.maxX),
    y: clamp(pt.y, rect.minY, rect.maxY),
  };
}

function deterministicTieBreakDir(keyA: string, keyB: string): Vec2 {
  const h = hashSeed(`${keyA}|${keyB}`);
  const ang = ((h % 3600) / 3600) * Math.PI * 2;
  return { x: Math.cos(ang), y: Math.sin(ang) };
}

function closestPointOnSegment(p: Vec2, a: Vec2, b: Vec2): { pt: Vec2; t: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-12) return { pt: { x: a.x, y: a.y }, t: 0 };
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
  return { pt: { x: a.x + abx * t, y: a.y + aby * t }, t };
}

/**
 * Exact Ericson (Real-Time Collision Detection §5.1.9) closest points between
 * two 2D line segments [p1, q1] and [p2, q2].
 */
function closestPointsSegments(
  p1: Vec2,
  q1: Vec2,
  p2: Vec2,
  q2: Vec2,
): { c1: Vec2; c2: Vec2; distSq: number } {
  const d1x = q1.x - p1.x;
  const d1y = q1.y - p1.y;
  const d2x = q2.x - p2.x;
  const d2y = q2.y - p2.y;
  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;

  let s = 0;
  let t = 0;

  if (a <= 1e-12 && e <= 1e-12) {
    return { c1: { ...p1 }, c2: { ...p2 }, distSq: rx * rx + ry * ry };
  }
  if (a <= 1e-12) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-12) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      if (denom > 1e-12) {
        s = clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1 = { x: p1.x + d1x * s, y: p1.y + d1y * s };
  const c2 = { x: p2.x + d2x * t, y: p2.y + d2y * t };
  const dx = c1.x - c2.x;
  const dy = c1.y - c2.y;
  return { c1, c2, distSq: dx * dx + dy * dy };
}

// ============================================================================
// Public Coordinate, Clone & Factory Helpers
// ============================================================================

export function zoneNormToWorldMm(pt: Vec2, sheet: SheetSpec): Vec2 {
  return {
    x: pt.x * sheet.widthMm,
    y: pt.y * sheet.heightMm,
  };
}

export function worldMmToZoneNorm(pt: Vec2, sheet: SheetSpec): Vec2 {
  return {
    x: sheet.widthMm > EPS ? pt.x / sheet.widthMm : 0,
    y: sheet.heightMm > EPS ? pt.y / sheet.heightMm : 0,
  };
}

export function cloneScenePopulationSpec(spec: ScenePopulationSpec): ScenePopulationSpec {
  const manualOverrides: Record<string, ElementManualOverride> = {};
  for (const [k, ov] of Object.entries(spec.manualOverrides)) {
    manualOverrides[k] = {
      ...ov,
      anchorOffsetMm: ov.anchorOffsetMm ? { ...ov.anchorOffsetMm } : undefined,
      headOffsetMm: ov.headOffsetMm ? { ...ov.headOffsetMm } : undefined,
      ...(ov.pinned
        ? {
            pinned: {
              ...ov.pinned,
              anchor: { ...ov.pinned.anchor },
              head: { ...ov.pinned.head },
              restHead: { ...ov.pinned.restHead },
            },
          }
        : {}),
      ...(ov.spineFrame
        ? { spineFrame: { ...ov.spineFrame, head: { ...ov.spineFrame.head } } }
        : {}),
      bodyRigidity: ov.bodyRigidity ? { ...ov.bodyRigidity } : undefined,
      connectorRigidity: ov.connectorRigidity ? { ...ov.connectorRigidity } : undefined,
      spineControlPoints: ov.spineControlPoints
        ? ov.spineControlPoints.map((pt) => ({ x: pt.x, y: pt.y }))
        : undefined,
    };
  }
  return {
    ...spec,
    sheet: {
      ...spec.sheet,
      marginEdges: spec.sheet.marginEdges ? { ...spec.sheet.marginEdges } : undefined,
    },
    zones: spec.zones.map((z) => ({
      ...z,
      origin: { ...z.origin },
      end: z.end ? { ...z.end } : undefined,
      size: { ...z.size },
      ...(z.roster
        ? {
            roster: {
              ...z.roster,
              items: z.roster.items.map((it) => ({ ...it })),
              asleep: z.roster.asleep.map((it) => ({ ...it })),
            },
          }
        : {}),
      groundRibbon: z.groundRibbon
        ? {
            ...z.groundRibbon,
            spineControlPoints: z.groundRibbon.spineControlPoints
              ? z.groundRibbon.spineControlPoints.map((pt) => ({ x: pt.x, y: pt.y }))
              : undefined,
          }
        : undefined,
      assignedArchetypes: z.assignedArchetypes
        ? z.assignedArchetypes.map((e) => ({ ...e }))
        : undefined,
    })),
    typeMix: {
      ...spec.typeMix,
      entries: spec.typeMix.entries.map((e) => ({ ...e })),
    },
    spatialFields: spec.spatialFields.map((f) => ({
      ...f,
      zoneIds: f.zoneIds ? [...f.zoneIds] : undefined,
      knots: f.knots.map((kn) => ({ ...kn })),
    })),
    rigidityPolicy: { ...spec.rigidityPolicy },
    solver: { ...spec.solver },
    manualOverrides,
    ...(spec.settled
      ? {
          settled: Object.fromEntries(
            Object.entries(spec.settled).map(([id, z]) => [
              id,
              {
                rules: z.rules,
                at: Object.fromEntries(Object.entries(z.at).map(([k, v]) => [k, { ...v }])),
              },
            ]),
          ),
        }
      : {}),
    customObjects: spec.customObjects
      ? spec.customObjects.map((co) => ({ ...co }))
      : undefined,
  };
}

export function orientSheetSpec(
  sheet: SheetSpec,
  orientation: 'portrait' | 'landscape',
): SheetSpec {
  const w = clamp(Number.isFinite(sheet.widthMm) ? sheet.widthMm : 210, 40, 1200);
  const h = clamp(Number.isFinite(sheet.heightMm) ? sheet.heightMm : 297, 40, 1200);
  const lo = Math.min(w, h);
  const hi = Math.max(w, h);
  const nextW = orientation === 'portrait' ? lo : hi;
  const nextH = orientation === 'portrait' ? hi : lo;
  const swapped = Math.abs(nextW - w) > 1e-6 || Math.abs(nextH - h) > 1e-6;
  return {
    ...sheet,
    widthMm: nextW,
    heightMm: nextH,
    marginEdges: sheet.marginEdges
      ? swapped
        ? {
            top: sheet.marginEdges.left,
            right: sheet.marginEdges.top,
            bottom: sheet.marginEdges.right,
            left: sheet.marginEdges.bottom,
          }
        : { ...sheet.marginEdges }
      : undefined,
  };
}

export function createBlankSceneSpec(
  sheet?: Partial<SheetSpec>,
  opts?: { title?: string; seed?: string | number; singleArchetypeId?: ArchetypeId },
): ScenePopulationSpec {
  const format: CanvasFormatId = sheet?.format ?? 'a4';
  const presetDims = format !== 'custom' ? CANVAS_FORMATS[format] : CANVAS_FORMATS.a4;
  const widthMm = clamp(
    sheet?.widthMm !== undefined && Number.isFinite(sheet.widthMm)
      ? sheet.widthMm
      : presetDims.widthMm,
    40,
    1200,
  );
  const heightMm = clamp(
    sheet?.heightMm !== undefined && Number.isFinite(sheet.heightMm)
      ? sheet.heightMm
      : presetDims.heightMm,
    40,
    1200,
  );
  const marginMm = clamp(
    sheet?.marginMm !== undefined && Number.isFinite(sheet.marginMm) ? sheet.marginMm : 10,
    0,
    Math.min(widthMm, heightMm) * 0.45,
  );
  const singleArchetypeId: ArchetypeId = opts?.singleArchetypeId ?? 'rosetta-stelo';

  return {
    id: 'foglio-bianco',
    title: opts?.title ?? 'Foglio Bianco',
    sheet: {
      format,
      widthMm,
      heightMm,
      marginMm,
      ...(sheet?.marginEdges ? { marginEdges: { ...sheet.marginEdges } } : {}),
    },
    seed: opts?.seed ?? 'foglio-bianco-1',
    zones: [],
    typeMix: {
      mode: 'single',
      singleArchetypeId,
      entries: [{ archetypeId: singleArchetypeId, weight: 1, inkColor: MONO_BLACK }],
    },
    spatialFields: [],
    rigidityPolicy: {
      rigidBoundsOverride: 'auto',
      connectorStyleOverride: 'auto',
      globalFlexibilityBias: 0,
    },
    solver: {
      iterations: 32,
      repulsionStrength: 0.88,
      respectMargins: true,
      maxAllowedRigidOverlaps: 0,
      stemElasticity: 0.84,
      allowSoftOverlap: true,
      allowSoftOverRigid: true,
    },
    manualOverrides: {},
    customObjects: [],
    monochromeBlack: true,
    penId: 's1-fineliner-308',
  };
}

export function createRibbonZoneSpec(
  controlPointsNorm: Vec2[],
  opts?: Partial<RibbonPathSpec> & { id?: string; label?: string },
): SpawnZone {
  const sourcePts =
    controlPointsNorm.length >= 2
      ? controlPointsNorm
      : opts?.spineControlPoints && opts.spineControlPoints.length >= 2
        ? opts.spineControlPoints
        : [
            { x: 0.16, y: 0.5 },
            { x: 0.5, y: 0.54 },
            { x: 0.84, y: 0.5 },
          ];
  const pts = sourcePts.map((pt) => ({
    x: Number.isFinite(pt.x) ? pt.x : 0.5,
    y: Number.isFinite(pt.y) ? pt.y : 0.5,
  }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].x < minX) minX = pts[i].x;
    if (pts[i].x > maxX) maxX = pts[i].x;
    if (pts[i].y < minY) minY = pts[i].y;
    if (pts[i].y > maxY) maxY = pts[i].y;
  }

  const foldStyle: RibbonFoldStyle = opts?.ribbonFoldStyle ?? 'open-loops';
  return {
    id: opts?.id ?? 'zone-ribbon-1',
    label: opts?.label ?? 'Nastro su spina',
    enabled: true,
    shape: 'arc-curve',
    origin: { ...pts[0] },
    end: { ...pts[pts.length - 1] },
    size: {
      x: clamp(maxX - minX, 0.06, 1),
      y: clamp(maxY - minY, 0.06, 1),
    },
    arcBulge: 0,
    rotationDeg: 0,
    distribution: 'even',
    count: 0,
    minSpacingMm: 14,
    jitter: 0,
    growthAngleDeg: 90,
    growthAngleMode: 'fixed',
    fanSpreadDeg: 0,
    angleJitterDeg: 0,
    reachMm: 0,
    respectSheetMargin: true,
    groundRibbon: {
      enabled: true,
      style: foldStyle,
      ribbonFoldStyle: foldStyle,
      amplitudeMm: clamp(opts?.amplitudeMm ?? 12, 1.5, 56),
      density: clamp(opts?.density ?? 1.0, 0.3, 2.0),
      spineControlPoints: pts.map((pt) => ({ x: pt.x, y: pt.y })),
      spineContinuity: opts?.spineContinuity ?? 'G2',
      ribbonThicknessScale: clamp(opts?.ribbonThicknessScale ?? 1.0, 0.25, 3.0),
      foldDamping: clamp(opts?.foldDamping ?? 0.85, 0, 1),
      showSpineGuide: opts?.showSpineGuide ?? true,
    },
  };
}

export function addSingleObjectToSpec(
  spec: ScenePopulationSpec,
  archetypeId: ArchetypeId,
  anchorNorm: Vec2,
  headNorm?: Vec2,
  opts?: {
    zoneId?: string;
    label?: string;
    scale?: number;
    growthAngleDeg?: number;
    reachMm?: number;
    inkColor?: string;
    locked?: boolean;
  },
): { spec: ScenePopulationSpec; zoneId: string; instanceId: string } {
  const next = cloneScenePopulationSpec(spec);
  if (next.customObjects && next.customObjects.length > 0) {
    syncCustomArchetypes(next.customObjects);
  }
  const arch = getElementArchetype(archetypeId);

  const existingIds = new Set(next.zones.map((z) => z.id));
  let zoneId = opts?.zoneId;
  if (!zoneId) {
    let idx = next.zones.length + 1;
    while (existingIds.has(`obj-${idx}`)) idx++;
    zoneId = `obj-${idx}`;
  }
  const instanceId = `${zoneId}:0`;

  const clampedAnchor: Vec2 = {
    x: clamp(Number.isFinite(anchorNorm.x) ? anchorNorm.x : 0.5, 0, 1),
    y: clamp(Number.isFinite(anchorNorm.y) ? anchorNorm.y : 0.5, 0, 1),
  };

  let reachMm = opts?.reachMm ?? arch.defaultReachMm;
  let growthAngleDeg = opts?.growthAngleDeg ?? 90;

  if (headNorm && Number.isFinite(headNorm.x) && Number.isFinite(headNorm.y)) {
    const aWorld = zoneNormToWorldMm(clampedAnchor, next.sheet);
    const hWorld = zoneNormToWorldMm(headNorm, next.sheet);
    const dWorld = distVec(aWorld, hWorld);
    if (dWorld >= 4) {
      reachMm = dWorld;
      growthAngleDeg = Math.atan2(hWorld.y - aWorld.y, hWorld.x - aWorld.x) / DEG_TO_RAD;
    }
  }

  const zone: SpawnZone = {
    id: zoneId,
    label: opts?.label ?? arch.shortLabel ?? arch.label,
    enabled: true,
    shape: 'cluster',
    origin: clampedAnchor,
    size: { x: 0.03, y: 0.03 },
    rotationDeg: 0,
    distribution: 'even',
    count: 1,
    minSpacingMm: 6,
    jitter: 0,
    clusterSpread: 0.1,
    growthAngleDeg,
    growthAngleMode: 'fixed',
    fanSpreadDeg: 0,
    angleJitterDeg: 0,
    reachMm: clamp(reachMm, 0, 450),
    ...(reachMm === arch.defaultReachMm ? { reachLinkedMm: clamp(reachMm, 0, 450) } : {}),
    respectSheetMargin: true,
    isSingleObject: true,
    assignedArchetypes: [
      {
        archetypeId,
        weight: 1,
        ...(opts?.inkColor ? { inkColor: opts.inkColor } : {}),
      },
    ],
  };

  next.zones.push(zone);

  if (opts?.scale !== undefined || opts?.locked !== undefined) {
    next.manualOverrides[instanceId] = {
      instanceId,
      ...(opts?.scale !== undefined ? { scale: opts.scale } : {}),
      ...(opts?.locked !== undefined ? { locked: opts.locked } : {}),
    };
  }

  return { spec: next, zoneId, instanceId };
}

export function addCustomObjectToSpec(
  spec: ScenePopulationSpec,
  def: CustomObjectDefinition,
): ScenePopulationSpec {
  const next = cloneScenePopulationSpec(spec);
  const list = next.customObjects ? [...next.customObjects] : [];
  const idx = list.findIndex((c) => c.id === def.id);
  const copy: CustomObjectDefinition = { ...def };
  if (idx >= 0) {
    list[idx] = copy;
  } else {
    list.push(copy);
  }
  next.customObjects = list;
  return next;
}

export function removeCustomObjectFromSpec(
  spec: ScenePopulationSpec,
  defId: string,
): ScenePopulationSpec {
  const next = cloneScenePopulationSpec(spec);
  next.customObjects = (next.customObjects ?? []).filter((c) => c.id !== defId);
  return next;
}

export function removeZoneFromSpec(
  spec: ScenePopulationSpec,
  zoneId: string,
): ScenePopulationSpec {
  const next = cloneScenePopulationSpec(spec);
  const removedAt = next.zones.findIndex((z) => z.id === zoneId);
  if (removedAt >= 0) {
    // Chi viene dopo tiene il proprio turno: togliere un'area non cambia specie alle altre.
    const { first } = zoneFirstIndices(next.zones);
    for (let i = removedAt + 1; i < next.zones.length; i++) {
      next.zones[i].firstIndex = first[i];
    }
  }
  next.zones = next.zones.filter((z) => z.id !== zoneId);
  const prefix = `${zoneId}:`;
  for (const key of Object.keys(next.manualOverrides)) {
    if (key.startsWith(prefix)) {
      delete next.manualOverrides[key];
    }
  }
  for (let i = 0; i < next.spatialFields.length; i++) {
    const f = next.spatialFields[i];
    if (f.zoneIds) {
      const had = f.zoneIds.length > 0;
      f.zoneIds = f.zoneIds.filter((id) => id !== zoneId);
      // Elenco vuoto vuol dire "tutte le aree": un grafico rimasto senza la sua si spegne.
      if (had && f.zoneIds.length === 0) f.enabled = false;
    }
  }
  return next;
}

/**
 * Da quale numero comincia ogni area nel conteggio di scena, e quanto fa il totale.
 * Conta la disposizione di partenza (`roster.base`), non chi c'è adesso: aggiungere
 * o togliere un fiore in un'area non fa cambiare turno a quelle dopo.
 */
export function zoneFirstIndices(zones: readonly SpawnZone[]): { first: number[]; total: number } {
  const first: number[] = [];
  let running = 0;
  for (const z of zones) {
    const start = z.firstIndex ?? running;
    first.push(start);
    // Anche un'area nascosta tiene i suoi turni: spegnerla non cambia le altre.
    running = Math.max(
      running,
      start + (z.roster?.base ?? clamp(Math.round(z.count), 0, MAX_ZONE_COUNT)),
    );
  }
  return { first, total: running };
}

export function createDefaultSpawnZone(shape: SpawnZoneShape, index: number): SpawnZone {
  const idx = Math.max(0, Math.floor(index));
  const yOffset = clamp(0.18 + (idx % 4) * 0.16, 0.14, 0.82);
  const xShift = ((idx % 3) - 1) * 0.08;
  const base: SpawnZone = {
    id: `zone-${idx + 1}`,
    label: `Area ${idx + 1}`,
    enabled: true,
    shape,
    origin: { x: clamp(0.5 + xShift, 0.16, 0.84), y: yOffset },
    size: { x: 0.62, y: 0.12 },
    rotationDeg: 0,
    distribution: 'even',
    count: 6,
    minSpacingMm: 14,
    jitter: 0.18,
    densityBias: 0,
    clusterSpread: 0.45,
    growthAngleDeg: 90,
    growthAngleMode: 'fixed',
    fanSpreadDeg: 20,
    angleJitterDeg: 6,
    reachMm: 78,
    respectSheetMargin: true,
  };

  if (shape === 'line') {
    base.origin = { x: 0.16, y: yOffset };
    base.end = { x: 0.84, y: yOffset };
    base.size = { x: 0.68, y: 0.04 };
    base.distribution = 'even';
  } else if (shape === 'arc-curve') {
    base.origin = { x: 0.16, y: yOffset };
    base.end = { x: 0.84, y: yOffset };
    base.size = { x: 0.68, y: 0.06 };
    base.arcBulge = 0.12;
    base.distribution = 'even';
  } else if (shape === 'band') {
    base.size = { x: 0.7, y: 0.09 };
    base.distribution = 'jittered';
  } else if (shape === 'rect') {
    base.origin = { x: 0.5, y: 0.5 };
    base.size = { x: 0.68, y: 0.64 };
    base.distribution = 'poisson';
    base.minSpacingMm = 28;
    base.reachMm = 36;
  } else if (shape === 'ellipse') {
    base.origin = { x: clamp(0.5 + xShift, 0.22, 0.78), y: clamp(0.32 + (idx % 3) * 0.14, 0.2, 0.78) };
    base.size = { x: 0.44, y: 0.24 };
    base.distribution = 'even';
    base.growthAngleMode = 'radial-out';
    base.reachMm = 54;
  } else if (shape === 'cluster') {
    base.origin = { x: clamp(0.36 + (idx % 3) * 0.18, 0.2, 0.8), y: yOffset };
    base.size = { x: 0.22, y: 0.16 };
    base.distribution = 'cluster-burst';
    base.clusterSpread = 0.45;
    base.fanSpreadDeg = 28;
    base.reachMm = 92;
  }
  return base;
}

export function createDefaultSpatialField(
  target: SpatialFieldTarget,
  axis: SpatialFieldAxis = 'x',
): SpatialFieldRule {
  const id = `field-${target}-${axis}`;
  switch (target) {
    case 'scale':
      return {
        id,
        label: 'Scala spaziale',
        enabled: true,
        axis,
        target,
        combineMode: 'multiply',
        valueMin: 0.4,
        valueMax: 2.2,
        unit: '×',
        knots: [
          { u: 0, v: 0.85, continuity: 'C2', spanMode: 'auto' },
          { u: 0.5, v: 1.15, continuity: 'C2', spanMode: 'auto' },
          { u: 1, v: 0.9, continuity: 'C2', spanMode: 'auto' },
        ],
      };
    case 'reachMm':
      return {
        id,
        label: 'Slancio steli',
        enabled: true,
        axis,
        target,
        combineMode: 'multiply',
        valueMin: 0.25,
        valueMax: 2.0,
        unit: '×',
        knots: [
          { u: 0, v: 0.8, continuity: 'C2', spanMode: 'auto' },
          { u: 0.5, v: 1.25, continuity: 'C2', spanMode: 'auto' },
          { u: 1, v: 0.8, continuity: 'C2', spanMode: 'auto' },
        ],
      };
    case 'leanDeg':
      return {
        id,
        label: 'Inclinazione',
        enabled: true,
        axis,
        target,
        combineMode: 'add',
        valueMin: -45,
        valueMax: 45,
        unit: '°',
        knots: [
          { u: 0, v: -14, continuity: 'C2', spanMode: 'auto' },
          { u: 0.5, v: 0, continuity: 'C2', spanMode: 'auto' },
          { u: 1, v: 14, continuity: 'C2', spanMode: 'auto' },
        ],
      };
    case 'aspectRatio':
      return {
        id,
        label: 'Proporzione',
        enabled: true,
        axis,
        target,
        combineMode: 'replace',
        valueMin: 0.5,
        valueMax: 3.0,
        unit: 'r',
        knots: [
          { u: 0, v: 1.0, continuity: 'C1', spanMode: 'auto' },
          { u: 0.5, v: 1.45, continuity: 'C1', spanMode: 'auto' },
          { u: 1, v: 2.2, continuity: 'C1', spanMode: 'auto' },
        ],
      };
    case 'loopCount':
      return {
        id,
        label: 'Numero loop',
        enabled: true,
        axis,
        target,
        combineMode: 'replace',
        valueMin: 1,
        valueMax: 6,
        unit: 'n',
        knots: [
          { u: 0, v: 1, continuity: 'C1', spanMode: 'auto' },
          { u: 0.5, v: 2, continuity: 'C1', spanMode: 'auto' },
          { u: 1, v: 3, continuity: 'C1', spanMode: 'auto' },
        ],
      };
    case 'rigidity':
      return {
        id,
        label: 'Rigidezza',
        enabled: true,
        axis,
        target,
        combineMode: 'replace',
        valueMin: 0,
        valueMax: 1,
        unit: '',
        knots: [
          { u: 0, v: 0.9, continuity: 'C2', spanMode: 'auto' },
          { u: 0.5, v: 0.55, continuity: 'C2', spanMode: 'auto' },
          { u: 1, v: 0.2, continuity: 'C2', spanMode: 'auto' },
        ],
      };
    case 'density':
      return {
        id,
        label: 'Densità semina',
        enabled: true,
        axis,
        target,
        combineMode: 'multiply',
        valueMin: 0.15,
        valueMax: 3.5,
        unit: '×',
        knots: [
          { u: 0, v: 0.5, continuity: 'C2', spanMode: 'auto' },
          { u: 0.5, v: 1.1, continuity: 'C2', spanMode: 'auto' },
          { u: 1, v: 2.2, continuity: 'C2', spanMode: 'auto' },
        ],
      };
  }
}

// ============================================================================
// Bounding-Volume Math: computePartBounds & computeBoundsOverlap
// ============================================================================

function fastControlAabb(spines: CubicBezier[][]): Aabb2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let c = 0; c < spines.length; c++) {
    const chain = spines[c];
    for (let i = 0; i < chain.length; i++) {
      const seg = chain[i];
      const p0 = seg.p0;
      const p1 = seg.p1;
      const p2 = seg.p2;
      const p3 = seg.p3;
      if (p0.x < minX) minX = p0.x;
      if (p0.x > maxX) maxX = p0.x;
      if (p0.y < minY) minY = p0.y;
      if (p0.y > maxY) maxY = p0.y;
      if (p1.x < minX) minX = p1.x;
      if (p1.x > maxX) maxX = p1.x;
      if (p1.y < minY) minY = p1.y;
      if (p1.y > maxY) maxY = p1.y;
      if (p2.x < minX) minX = p2.x;
      if (p2.x > maxX) maxX = p2.x;
      if (p2.y < minY) minY = p2.y;
      if (p2.y > maxY) maxY = p2.y;
      if (p3.x < minX) minX = p3.x;
      if (p3.x > maxX) maxX = p3.x;
      if (p3.y < minY) minY = p3.y;
      if (p3.y > maxY) maxY = p3.y;
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

function sampleSpinesTight(
  spines: CubicBezier[][],
  includeExactExtrema: boolean,
): { pts: Vec2[]; exactAabb: Aabb2D } {
  const pts: Vec2[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const pushPt = (x: number, y: number) => {
    pts.push({ x, y });
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (let c = 0; c < spines.length; c++) {
    const chain = spines[c];
    if (chain.length === 0) continue;
    if (includeExactExtrema) {
      const b = computeSpineBounds(chain);
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.width > maxX) maxX = b.x + b.width;
      if (b.y + b.height > maxY) maxY = b.y + b.height;
    }

    for (let i = 0; i < chain.length; i++) {
      const seg = chain[i];
      const p0x = seg.p0.x;
      const p0y = seg.p0.y;
      const p1x = seg.p1.x;
      const p1y = seg.p1.y;
      const p2x = seg.p2.x;
      const p2y = seg.p2.y;
      const p3x = seg.p3.x;
      const p3y = seg.p3.y;

      if (i === 0) pushPt(p0x, p0y);
      // t = 0.25: (27, 27, 9, 1) / 64
      pushPt(
        (27 * (p0x + p1x) + 9 * p2x + p3x) * 0.015625,
        (27 * (p0y + p1y) + 9 * p2y + p3y) * 0.015625,
      );
      // t = 0.50: (1, 3, 3, 1) / 8
      pushPt(
        (p0x + 3 * (p1x + p2x) + p3x) * 0.125,
        (p0y + 3 * (p1y + p2y) + p3y) * 0.125,
      );
      // t = 0.75: (1, 9, 27, 27) / 64
      pushPt(
        (p0x + 9 * p1x + 27 * (p2x + p3x)) * 0.015625,
        (p0y + 9 * p1y + 27 * (p2y + p3y)) * 0.015625,
      );
      pushPt(p3x, p3y);
    }
  }

  if (!Number.isFinite(minX)) {
    return { pts, exactAabb: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  }
  return { pts, exactAabb: { minX, minY, maxX, maxY } };
}

function computePcaAxis(pts: Vec2[]): { mean: Vec2; axis: Vec2; angleRad: number } {
  const n = pts.length;
  if (n === 0) return { mean: { x: 0, y: 0 }, axis: { x: 1, y: 0 }, angleRad: 0 };
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += pts[i].x;
    my += pts[i].y;
  }
  mx /= n;
  my /= n;
  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (let i = 0; i < n; i++) {
    const dx = pts[i].x - mx;
    const dy = pts[i].y - my;
    cxx += dx * dx;
    cxy += dx * dy;
    cyy += dy * dy;
  }
  const diff = cxx - cyy;
  if (Math.hypot(diff, 2 * cxy) < 1e-9) {
    return { mean: { x: mx, y: my }, axis: { x: 1, y: 0 }, angleRad: 0 };
  }
  const angleRad = 0.5 * Math.atan2(2 * cxy, diff);
  return {
    mean: { x: mx, y: my },
    axis: { x: Math.cos(angleRad), y: Math.sin(angleRad) },
    angleRad,
  };
}

export function computePartBounds(
  spines: CubicBezier[][],
  kind: BoundsKind,
  paddingMm: number,
  obbAlign: 'local-frame' | 'pca' = 'local-frame',
): ComputedPartBounds {
  const pad = Math.max(0, Number.isFinite(paddingMm) ? paddingMm : 0);

  if (kind === 'none') {
    const box = fastControlAabb(spines);
    return {
      partId: '',
      role: 'body',
      rigidity: 'rigid',
      overlapRule: 'forbid',
      boundsKind: 'none',
      paddingMm: pad,
      center: { x: 0.5 * (box.minX + box.maxX), y: 0.5 * (box.minY + box.maxY) },
      aabb: {
        minX: box.minX - pad,
        minY: box.minY - pad,
        maxX: box.maxX + pad,
        maxY: box.maxY + pad,
      },
      collided: false,
      overlapCount: 0,
      exceedsBudget: false,
    };
  }

  const { pts, exactAabb } = sampleSpinesTight(spines, kind === 'obb' && obbAlign === 'local-frame');

  const base: ComputedPartBounds = {
    partId: '',
    role: 'body',
    rigidity: 'rigid',
    overlapRule: 'forbid',
    boundsKind: kind,
    paddingMm: pad,
    center: {
      x: 0.5 * (exactAabb.minX + exactAabb.maxX),
      y: 0.5 * (exactAabb.minY + exactAabb.maxY),
    },
    aabb: {
      minX: exactAabb.minX - pad,
      minY: exactAabb.minY - pad,
      maxX: exactAabb.maxX + pad,
      maxY: exactAabb.maxY + pad,
    },
    collided: false,
    overlapCount: 0,
    exceedsBudget: false,
  };

  if (pts.length === 0) {
    return base;
  }

  const allPts = pts;

  if (kind === 'circle') {
    const cAabb = base.center;
    let rAabb = 0;
    let pA = allPts[0];
    for (let i = 0; i < allPts.length; i++) {
      const d = distVec(cAabb, allPts[i]);
      if (d > rAabb) {
        rAabb = d;
        pA = allPts[i];
      }
    }

    let pB = pA;
    let maxD = -1;
    for (let i = 0; i < allPts.length; i++) {
      const d = distVec(pA, allPts[i]);
      if (d > maxD) {
        maxD = d;
        pB = allPts[i];
      }
    }
    let cRx = 0.5 * (pA.x + pB.x);
    let cRy = 0.5 * (pA.y + pB.y);
    let rR = 0.5 * Math.max(0, maxD);
    for (let i = 0; i < allPts.length; i++) {
      const dx = allPts[i].x - cRx;
      const dy = allPts[i].y - cRy;
      const d = Math.hypot(dx, dy);
      if (d > rR && d > 1e-9) {
        const newR = 0.5 * (rR + d);
        const shift = (newR - rR) / d;
        cRx += dx * shift;
        cRy += dy * shift;
        rR = newR;
      }
    }

    const useRitter = rR < rAabb;
    const center = useRitter ? { x: cRx, y: cRy } : cAabb;
    const radiusMm = Math.max(0.5, (useRitter ? rR : rAabb) + pad);
    return {
      ...base,
      center,
      radiusMm,
      aabb: {
        minX: center.x - radiusMm,
        minY: center.y - radiusMm,
        maxX: center.x + radiusMm,
        maxY: center.y + radiusMm,
      },
    };
  }

  if (kind === 'capsule') {
    const { mean, axis: uAxis } = computePcaAxis(allPts);
    const vAxis = perpLeft(uAxis);
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    for (let i = 0; i < allPts.length; i++) {
      const rx = allPts[i].x - mean.x;
      const ry = allPts[i].y - mean.y;
      const u = rx * uAxis.x + ry * uAxis.y;
      const v = rx * vAxis.x + ry * vAxis.y;
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    const vMid = 0.5 * (vMin + vMax);
    const rLat = 0.5 * (vMax - vMin);
    const uSpan = uMax - uMin;
    const inset = Math.min(rLat, 0.5 * uSpan);
    const aU = uMin + inset;
    const bU = uMax - inset;
    const segmentA = {
      x: mean.x + uAxis.x * aU + vAxis.x * vMid,
      y: mean.y + uAxis.y * aU + vAxis.y * vMid,
    };
    const segmentB = {
      x: mean.x + uAxis.x * bU + vAxis.x * vMid,
      y: mean.y + uAxis.y * bU + vAxis.y * vMid,
    };

    let rTight = 0;
    const abx = segmentB.x - segmentA.x;
    const aby = segmentB.y - segmentA.y;
    const abLenSq = abx * abx + aby * aby;
    for (let i = 0; i < allPts.length; i++) {
      const px = allPts[i].x;
      const py = allPts[i].y;
      const t =
        abLenSq > 1e-12
          ? clamp(((px - segmentA.x) * abx + (py - segmentA.y) * aby) / abLenSq, 0, 1)
          : 0;
      const d = Math.hypot(px - (segmentA.x + abx * t), py - (segmentA.y + aby * t));
      if (d > rTight) rTight = d;
    }
    const radiusMm = Math.max(0.5, rTight + pad);
    const center = { x: 0.5 * (segmentA.x + segmentB.x), y: 0.5 * (segmentA.y + segmentB.y) };
    return {
      ...base,
      center,
      segmentA,
      segmentB,
      radiusMm,
      aabb: {
        minX: Math.min(segmentA.x, segmentB.x) - radiusMm,
        minY: Math.min(segmentA.y, segmentB.y) - radiusMm,
        maxX: Math.max(segmentA.x, segmentB.x) + radiusMm,
        maxY: Math.max(segmentA.y, segmentB.y) + radiusMm,
      },
    };
  }

  // kind === 'obb'
  let angleRad = 0;
  let uAxis: Vec2 = { x: 1, y: 0 };
  let vAxis: Vec2 = { x: 0, y: 1 };
  if (obbAlign === 'pca') {
    const pca = computePcaAxis(allPts);
    angleRad = pca.angleRad;
    uAxis = pca.axis;
    vAxis = perpLeft(uAxis);
  }

  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;

  if (obbAlign === 'local-frame') {
    uMin = exactAabb.minX;
    uMax = exactAabb.maxX;
    vMin = exactAabb.minY;
    vMax = exactAabb.maxY;
  } else {
    for (let i = 0; i < allPts.length; i++) {
      const p = allPts[i];
      const u = p.x * uAxis.x + p.y * uAxis.y;
      const v = p.x * vAxis.x + p.y * vAxis.y;
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
  }

  const hx = Math.max(0.5, 0.5 * (uMax - uMin) + pad);
  const hy = Math.max(0.5, 0.5 * (vMax - vMin) + pad);
  const uMid = 0.5 * (uMin + uMax);
  const vMid = 0.5 * (vMin + vMax);
  const center = {
    x: uAxis.x * uMid + vAxis.x * vMid,
    y: uAxis.y * uMid + vAxis.y * vMid,
  };
  const ca = Math.abs(Math.cos(angleRad));
  const sa = Math.abs(Math.sin(angleRad));
  const ex = ca * hx + sa * hy;
  const ey = sa * hx + ca * hy;

  return {
    ...base,
    center,
    halfExtents: { x: hx, y: hy },
    angleRad,
    aabb: {
      minX: center.x - ex,
      minY: center.y - ey,
      maxX: center.x + ex,
      maxY: center.y + ey,
    },
  };
}

/**
 * O(1) SE(2) world-space creation for a precomputed local `ComputedPartBounds`.
 */
function transformBoundsSE2(
  local: ComputedPartBounds,
  pos: Vec2,
  angleRad: number,
  meta: { partId: string; role: PartRole; rigidity: RigidityLevel; overlapRule: OverlapRule },
): ComputedPartBounds {
  const dst: ComputedPartBounds = {
    partId: meta.partId,
    role: meta.role,
    rigidity: meta.rigidity,
    overlapRule: meta.overlapRule,
    boundsKind: local.boundsKind,
    paddingMm: local.paddingMm,
    center: { x: 0, y: 0 },
    radiusMm: local.radiusMm,
    segmentA: local.segmentA ? { x: 0, y: 0 } : undefined,
    segmentB: local.segmentB ? { x: 0, y: 0 } : undefined,
    halfExtents: local.halfExtents ? { x: local.halfExtents.x, y: local.halfExtents.y } : undefined,
    angleRad: local.angleRad,
    aabb: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    collided: false,
    overlapCount: 0,
    exceedsBudget: false,
  };
  updateBoundsSE2InPlace(dst, local, pos, angleRad);
  return dst;
}

/**
 * Zero-allocation O(1) in-place SE(2) world-space update for PBD relaxation.
 */
function updateBoundsSE2InPlace(
  dst: ComputedPartBounds,
  local: ComputedPartBounds,
  pos: Vec2,
  angleRad: number,
): void {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const cx = pos.x + local.center.x * c - local.center.y * s;
  const cy = pos.y + local.center.x * s + local.center.y * c;
  dst.center.x = cx;
  dst.center.y = cy;
  dst.collided = false;
  dst.overlapCount = 0;
  dst.exceedsBudget = false;

  if (local.boundsKind === 'circle') {
    const r = local.radiusMm ?? 0;
    dst.aabb.minX = cx - r;
    dst.aabb.minY = cy - r;
    dst.aabb.maxX = cx + r;
    dst.aabb.maxY = cy + r;
    return;
  }

  if (local.boundsKind === 'capsule') {
    const la = local.segmentA ?? local.center;
    const lb = local.segmentB ?? local.center;
    const ax = pos.x + la.x * c - la.y * s;
    const ay = pos.y + la.x * s + la.y * c;
    const bx = pos.x + lb.x * c - lb.y * s;
    const by = pos.y + lb.x * s + lb.y * c;
    if (dst.segmentA) {
      dst.segmentA.x = ax;
      dst.segmentA.y = ay;
    }
    if (dst.segmentB) {
      dst.segmentB.x = bx;
      dst.segmentB.y = by;
    }
    const r = local.radiusMm ?? 0;
    dst.aabb.minX = (ax < bx ? ax : bx) - r;
    dst.aabb.minY = (ay < by ? ay : by) - r;
    dst.aabb.maxX = (ax > bx ? ax : bx) + r;
    dst.aabb.maxY = (ay > by ? ay : by) + r;
    return;
  }

  if (local.boundsKind === 'obb') {
    const worldAngle = (local.angleRad ?? 0) + angleRad;
    dst.angleRad = worldAngle;
    const hx = local.halfExtents?.x ?? 0;
    const hy = local.halfExtents?.y ?? 0;
    const ca = Math.abs(Math.cos(worldAngle));
    const sa = Math.abs(Math.sin(worldAngle));
    const ex = ca * hx + sa * hy;
    const ey = sa * hx + ca * hy;
    dst.aabb.minX = cx - ex;
    dst.aabb.minY = cy - ey;
    dst.aabb.maxX = cx + ex;
    dst.aabb.maxY = cy + ey;
    return;
  }

  // 'none'
  const lx0 = local.aabb.minX;
  const ly0 = local.aabb.minY;
  const lx1 = local.aabb.maxX;
  const ly1 = local.aabb.maxY;
  const x0 = pos.x + lx0 * c - ly0 * s;
  const y0 = pos.y + lx0 * s + ly0 * c;
  const x1 = pos.x + lx1 * c - ly0 * s;
  const y1 = pos.y + lx1 * s + ly0 * c;
  const x2 = pos.x + lx1 * c - ly1 * s;
  const y2 = pos.y + lx1 * s + ly1 * c;
  const x3 = pos.x + lx0 * c - ly1 * s;
  const y3 = pos.y + lx0 * s + ly1 * c;
  dst.aabb.minX = Math.min(x0, x1, x2, x3);
  dst.aabb.minY = Math.min(y0, y1, y2, y3);
  dst.aabb.maxX = Math.max(x0, x1, x2, x3);
  dst.aabb.maxY = Math.max(y0, y1, y2, y3);
}

export interface BoundsOverlapResult {
  overlapping: boolean;
  depthMm: number;
  normalAB: Vec2;
  contactPoint: Vec2;
}

const NO_OVERLAP: BoundsOverlapResult = {
  overlapping: false,
  depthMm: 0,
  normalAB: { x: 1, y: 0 },
  contactPoint: { x: 0, y: 0 },
};

function overlapCircles(
  cA: Vec2,
  rA: number,
  cB: Vec2,
  rB: number,
  idA: string,
  idB: string,
): BoundsOverlapResult {
  const dx = cB.x - cA.x;
  const dy = cB.y - cA.y;
  const d = Math.hypot(dx, dy);
  const rSum = rA + rB;
  if (d >= rSum - 1e-9) return NO_OVERLAP;
  const normalAB = d > 1e-6 ? { x: dx / d, y: dy / d } : deterministicTieBreakDir(idA, idB);
  const depthMm = rSum - d;
  const contactPoint = {
    x: cA.x + normalAB.x * (rA - 0.5 * depthMm),
    y: cA.y + normalAB.y * (rA - 0.5 * depthMm),
  };
  return { overlapping: true, depthMm, normalAB, contactPoint };
}

function overlapCircleObb(
  circle: ComputedPartBounds,
  obb: ComputedPartBounds,
): BoundsOverlapResult {
  const r = circle.radiusMm ?? 0;
  const hx = obb.halfExtents?.x ?? 0;
  const hy = obb.halfExtents?.y ?? 0;
  const ang = obb.angleRad ?? 0;
  const ux = { x: Math.cos(ang), y: Math.sin(ang) };
  const uy = { x: -ux.y, y: ux.x };
  const rel = subVec(circle.center, obb.center);
  const lx = dotVec(rel, ux);
  const ly = dotVec(rel, uy);
  const cx = clamp(lx, -hx, hx);
  const cy = clamp(ly, -hy, hy);
  const dx = lx - cx;
  const dy = ly - cy;
  const distSq = dx * dx + dy * dy;

  if (distSq > 1e-12) {
    const d = Math.sqrt(distSq);
    if (d >= r - 1e-9) return NO_OVERLAP;
    const qWorld = addVec(obb.center, addVec(scaleVec(ux, cx), scaleVec(uy, cy)));
    const normalAB = normVec(subVec(qWorld, circle.center));
    return {
      overlapping: true,
      depthMm: r - d,
      normalAB,
      contactPoint: qWorld,
    };
  }

  // Circle center strictly inside OBB: shortest push-out face
  const penX = hx - Math.abs(lx);
  const penY = hy - Math.abs(ly);
  if (penX <= penY) {
    const outSign = lx >= 0 ? 1 : -1;
    // Push circle toward +outSign*ux, OBB toward -outSign*ux -> normalAB points from circle to OBB = -outSign*ux
    const normalAB = scaleVec(ux, -outSign);
    const contactPoint = addVec(obb.center, addVec(scaleVec(ux, outSign * hx), scaleVec(uy, ly)));
    return {
      overlapping: true,
      depthMm: r + penX,
      normalAB,
      contactPoint,
    };
  } else {
    const outSign = ly >= 0 ? 1 : -1;
    const normalAB = scaleVec(uy, -outSign);
    const contactPoint = addVec(obb.center, addVec(scaleVec(ux, lx), scaleVec(uy, outSign * hy)));
    return {
      overlapping: true,
      depthMm: r + penY,
      normalAB,
      contactPoint,
    };
  }
}

function overlapObbObb(a: ComputedPartBounds, b: ComputedPartBounds): BoundsOverlapResult {
  const angA = a.angleRad ?? 0;
  const angB = b.angleRad ?? 0;
  const axX = Math.cos(angA);
  const axY = Math.sin(angA);
  const ayX = -axY;
  const ayY = axX;
  const bxX = Math.cos(angB);
  const bxY = Math.sin(angB);
  const byX = -bxY;
  const byY = bxX;

  const ahx = a.halfExtents?.x ?? 0;
  const ahy = a.halfExtents?.y ?? 0;
  const bhx = b.halfExtents?.x ?? 0;
  const bhy = b.halfExtents?.y ?? 0;

  const dx = b.center.x - a.center.x;
  const dy = b.center.y - a.center.y;

  // Precompute |dot(a_i, b_j)| once for all 4 SAT axes
  const c00 = Math.abs(axX * bxX + axY * bxY);
  const c01 = Math.abs(axX * byX + axY * byY);
  const c10 = Math.abs(ayX * bxX + ayY * bxY);
  const c11 = Math.abs(ayX * byX + ayY * byY);

  // Axis 0: aX
  const d0 = dx * axX + dy * axY;
  const pen0 = ahx + c00 * bhx + c01 * bhy - Math.abs(d0);
  if (pen0 <= 1e-9) return NO_OVERLAP;
  let minPen = pen0;
  let bestX = axX;
  let bestY = axY;
  let bestDot = d0;

  // Axis 1: aY
  const d1 = dx * ayX + dy * ayY;
  const pen1 = ahy + c10 * bhx + c11 * bhy - Math.abs(d1);
  if (pen1 <= 1e-9) return NO_OVERLAP;
  if (pen1 < minPen) {
    minPen = pen1;
    bestX = ayX;
    bestY = ayY;
    bestDot = d1;
  }

  // Axis 2: bX
  const d2 = dx * bxX + dy * bxY;
  const pen2 = c00 * ahx + c10 * ahy + bhx - Math.abs(d2);
  if (pen2 <= 1e-9) return NO_OVERLAP;
  if (pen2 < minPen) {
    minPen = pen2;
    bestX = bxX;
    bestY = bxY;
    bestDot = d2;
  }

  // Axis 3: bY
  const d3 = dx * byX + dy * byY;
  const pen3 = c01 * ahx + c11 * ahy + bhy - Math.abs(d3);
  if (pen3 <= 1e-9) return NO_OVERLAP;
  if (pen3 < minPen) {
    minPen = pen3;
    bestX = byX;
    bestY = byY;
    bestDot = d3;
  }

  const normalAB =
    Math.abs(bestDot) > 1e-6
      ? bestDot >= 0
        ? { x: bestX, y: bestY }
        : { x: -bestX, y: -bestY }
      : deterministicTieBreakDir(a.partId, b.partId);

  return {
    overlapping: true,
    depthMm: minPen,
    normalAB,
    contactPoint: {
      x: 0.5 * (a.center.x + b.center.x),
      y: 0.5 * (a.center.y + b.center.y),
    },
  };
}

/**
 * Liang-Barsky clip of local segment [p0, p1] against axis-aligned box [-hx, hx] x [-hy, hy].
 */
function clipSegmentToLocalBox(
  p0: Vec2,
  p1: Vec2,
  hx: number,
  hy: number,
): { intersects: boolean; t0: number; t1: number } {
  let t0 = 0;
  let t1 = 1;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const checks: Array<[number, number]> = [
    [-dx, p0.x + hx],
    [dx, hx - p0.x],
    [-dy, p0.y + hy],
    [dy, hy - p0.y],
  ];
  for (let i = 0; i < 4; i++) {
    const p = checks[i][0];
    const q = checks[i][1];
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return { intersects: false, t0: 0, t1: 0 };
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return { intersects: false, t0: 0, t1: 0 };
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return { intersects: false, t0: 0, t1: 0 };
        if (r < t1) t1 = r;
      }
    }
  }
  return { intersects: t0 <= t1, t0, t1 };
}

function overlapCapsuleObb(
  cap: ComputedPartBounds,
  obb: ComputedPartBounds,
): BoundsOverlapResult {
  const segA = cap.segmentA ?? cap.center;
  const segB = cap.segmentB ?? cap.center;
  const r = cap.radiusMm ?? 0;
  const hx = obb.halfExtents?.x ?? 0;
  const hy = obb.halfExtents?.y ?? 0;
  const ang = obb.angleRad ?? 0;
  const ux = { x: Math.cos(ang), y: Math.sin(ang) };
  const uy = { x: -ux.y, y: ux.x };

  const toLocal = (w: Vec2): Vec2 => {
    const rel = subVec(w, obb.center);
    return { x: dotVec(rel, ux), y: dotVec(rel, uy) };
  };
  const toWorld = (l: Vec2): Vec2 =>
    addVec(obb.center, addVec(scaleVec(ux, l.x), scaleVec(uy, l.y)));

  const lp0 = toLocal(segA);
  const lp1 = toLocal(segB);
  const clip = clipSegmentToLocalBox(lp0, lp1, hx, hy);

  if (clip.intersects) {
    // Segment enters/crosses OBB: exact 3-axis 2D SAT between Minkowski capsule & OBB
    const segDir = subVec(lp1, lp0);
    const segLen = lenVec(segDir);
    const axes: Vec2[] = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    if (segLen > 1e-6) {
      const nSeg = perpLeft(scaleVec(segDir, 1 / segLen));
      axes.push(nSeg);
    }

    const capCenterL = lerpVec(lp0, lp1, 0.5);
    const deltaL = { x: -capCenterL.x, y: -capCenterL.y }; // from capsule to OBB origin
    let minPen = Infinity;
    let bestAxisL: Vec2 = { x: 1, y: 0 };

    for (let i = 0; i < axes.length; i++) {
      const L = axes[i];
      const p0Proj = dotVec(lp0, L);
      const p1Proj = dotVec(lp1, L);
      const capMin = Math.min(p0Proj, p1Proj) - r;
      const capMax = Math.max(p0Proj, p1Proj) + r;
      const boxHalf = Math.abs(L.x) * hx + Math.abs(L.y) * hy;
      const overlapMin = Math.max(capMin, -boxHalf);
      const overlapMax = Math.min(capMax, boxHalf);
      const pen = overlapMax - overlapMin;
      if (pen <= 1e-9) return NO_OVERLAP;
      if (pen < minPen) {
        minPen = pen;
        bestAxisL = L;
      }
    }

    const dDot = dotVec(bestAxisL, deltaL);
    const dirL =
      Math.abs(dDot) > 1e-6
        ? dDot >= 0
          ? bestAxisL
          : scaleVec(bestAxisL, -1)
        : deterministicTieBreakDir(cap.partId, obb.partId);
    const normalAB = normVec(addVec(scaleVec(ux, dirL.x), scaleVec(uy, dirL.y)));
    const midClip = lerpVec(lp0, lp1, 0.5 * (clip.t0 + clip.t1));
    return {
      overlapping: true,
      depthMm: minPen,
      normalAB,
      contactPoint: toWorld(midClip),
    };
  }

  // Segment is outside OBB: exact closest vertex-feature pair in 2D
  let bestDistSq = Infinity;
  let bestSegPt = lp0;
  let bestBoxPt: Vec2 = { x: clamp(lp0.x, -hx, hx), y: clamp(lp0.y, -hy, hy) };

  const testPair = (sPt: Vec2, bPt: Vec2) => {
    const dx = bPt.x - sPt.x;
    const dy = bPt.y - sPt.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSegPt = sPt;
      bestBoxPt = bPt;
    }
  };

  // Segment endpoints to box
  testPair(lp0, { x: clamp(lp0.x, -hx, hx), y: clamp(lp0.y, -hy, hy) });
  testPair(lp1, { x: clamp(lp1.x, -hx, hx), y: clamp(lp1.y, -hy, hy) });

  // 4 box corners to segment
  const corners: Vec2[] = [
    { x: -hx, y: -hy },
    { x: hx, y: -hy },
    { x: hx, y: hy },
    { x: -hx, y: hy },
  ];
  for (let i = 0; i < 4; i++) {
    const cp = closestPointOnSegment(corners[i], lp0, lp1).pt;
    testPair(cp, corners[i]);
  }

  const d = Math.sqrt(bestDistSq);
  if (d >= r - 1e-9) return NO_OVERLAP;

  const wSeg = toWorld(bestSegPt);
  const wBox = toWorld(bestBoxPt);
  const normalAB =
    d > 1e-6 ? normVec(subVec(wBox, wSeg)) : deterministicTieBreakDir(cap.partId, obb.partId);
  return {
    overlapping: true,
    depthMm: r - d,
    normalAB,
    contactPoint: wBox,
  };
}

export function computeBoundsOverlap(
  a: ComputedPartBounds,
  b: ComputedPartBounds,
): BoundsOverlapResult {
  if (a.boundsKind === 'none' || b.boundsKind === 'none') return NO_OVERLAP;
  if (!aabbIntersects(a.aabb, b.aabb)) return NO_OVERLAP;

  const ka = a.boundsKind;
  const kb = b.boundsKind;

  if (ka === 'circle' && kb === 'circle') {
    return overlapCircles(
      a.center,
      a.radiusMm ?? 0,
      b.center,
      b.radiusMm ?? 0,
      a.partId,
      b.partId,
    );
  }

  if (ka === 'circle' && kb === 'capsule') {
    const q = closestPointOnSegment(a.center, b.segmentA ?? b.center, b.segmentB ?? b.center).pt;
    return overlapCircles(a.center, a.radiusMm ?? 0, q, b.radiusMm ?? 0, a.partId, b.partId);
  }

  if (ka === 'capsule' && kb === 'circle') {
    const res = computeBoundsOverlap(b, a);
    return res.overlapping
      ? { ...res, normalAB: scaleVec(res.normalAB, -1) }
      : NO_OVERLAP;
  }

  if (ka === 'capsule' && kb === 'capsule') {
    const { c1, c2 } = closestPointsSegments(
      a.segmentA ?? a.center,
      a.segmentB ?? a.center,
      b.segmentA ?? b.center,
      b.segmentB ?? b.center,
    );
    return overlapCircles(c1, a.radiusMm ?? 0, c2, b.radiusMm ?? 0, a.partId, b.partId);
  }

  if (ka === 'obb' && kb === 'obb') {
    return overlapObbObb(a, b);
  }

  if (ka === 'circle' && kb === 'obb') {
    return overlapCircleObb(a, b);
  }

  if (ka === 'obb' && kb === 'circle') {
    const res = overlapCircleObb(b, a);
    return res.overlapping
      ? { ...res, normalAB: scaleVec(res.normalAB, -1) }
      : NO_OVERLAP;
  }

  if (ka === 'capsule' && kb === 'obb') {
    return overlapCapsuleObb(a, b);
  }

  // obb vs capsule
  const res = overlapCapsuleObb(b, a);
  return res.overlapping
    ? { ...res, normalAB: scaleVec(res.normalAB, -1) }
    : NO_OVERLAP;
}

function pointInsideBounds(pt: Vec2, b: ComputedPartBounds, extraTolMm = 0): boolean {
  if (b.boundsKind === 'none') return false;
  if (
    pt.x < b.aabb.minX - extraTolMm ||
    pt.x > b.aabb.maxX + extraTolMm ||
    pt.y < b.aabb.minY - extraTolMm ||
    pt.y > b.aabb.maxY + extraTolMm
  ) {
    return false;
  }
  if (b.boundsKind === 'circle') {
    return distVec(pt, b.center) <= (b.radiusMm ?? 0) + extraTolMm;
  }
  if (b.boundsKind === 'capsule') {
    const q = closestPointOnSegment(pt, b.segmentA ?? b.center, b.segmentB ?? b.center).pt;
    return distVec(pt, q) <= (b.radiusMm ?? 0) + extraTolMm;
  }
  // obb
  const ang = b.angleRad ?? 0;
  const ux = { x: Math.cos(ang), y: Math.sin(ang) };
  const uy = { x: -ux.y, y: ux.x };
  const rel = subVec(pt, b.center);
  const lx = Math.abs(dotVec(rel, ux));
  const ly = Math.abs(dotVec(rel, uy));
  return (
    lx <= (b.halfExtents?.x ?? 0) + extraTolMm &&
    ly <= (b.halfExtents?.y ?? 0) + extraTolMm
  );
}

// ============================================================================
// Closed-Form Elastic Soft-Connector Synthesis (buildElasticConnector)
// ============================================================================

/**
 * Enforces exact G1 endpoint tangency on a fitted CubicBezier chain without
 * disturbing interior G1 junctions.
 */
function snapChainG1Endpoints(
  chain: CubicBezier[],
  startPos: Vec2,
  startTangent: Vec2,
  endPos: Vec2,
  endTangent: Vec2,
): CubicBezier[] {
  if (chain.length === 0) return chain;
  const t0 = normVec(startTangent);
  const t1 = normVec(endTangent);
  const out = chain.map((seg) => ({
    p0: { ...seg.p0 },
    p1: { ...seg.p1 },
    p2: { ...seg.p2 },
    p3: { ...seg.p3 },
  }));

  const first = out[0];
  first.p0 = { x: startPos.x, y: startPos.y };
  const c0Len = Math.max(1e-3, distVec(first.p0, first.p3));
  const h0 = clamp(distVec(first.p0, first.p1), 0.16 * c0Len, 0.58 * c0Len);
  first.p1 = addVec(first.p0, scaleVec(t0, h0));

  const last = out[out.length - 1];
  last.p3 = { x: endPos.x, y: endPos.y };
  const cLastLen = Math.max(1e-3, distVec(last.p0, last.p3));
  const h1 = clamp(distVec(last.p3, last.p2), 0.16 * cLastLen, 0.58 * cLastLen);
  last.p2 = subVec(last.p3, scaleVec(t1, h1));

  return out;
}

export function buildElasticConnector(
  start: SocketFrame,
  end: SocketFrame,
  style: ElasticConnectorStyle,
  opts: {
    restReachMm: number;
    loopCount: number;
    aspectRatio: number;
    flexibility: number;
    slackFactor: number;
    seed: number;
  },
): CubicBezier[][] {
  const p0 = { x: start.pos.x, y: start.pos.y };
  const p3 = { x: end.pos.x, y: end.pos.y };
  const chord = subVec(p3, p0);
  const L = lenVec(chord);
  if (L < 1e-4) return [];

  const t0 = normVec(start.tangent);
  const t1 = normVec(end.tangent);
  const restL = Math.max(4, Number.isFinite(opts.restReachMm) && opts.restReachMm > 0 ? opts.restReachMm : L);
  const stretchRatio = L / restL;
  const flex = clamp(Number.isFinite(opts.flexibility) ? opts.flexibility : 0.85, 0, 1);
  const slack = clamp(Number.isFinite(opts.slackFactor) ? opts.slackFactor : 1.15, 0.8, 3.0);
  const rng = mulberry32(hashSeed(opts.seed));
  const sideSign = rng() < 0.5 ? 1 : -1;

  // Style 1: Taut single-cubic Hobby bridge
  if (style === 'taut-bridge' || L < 4) {
    const theta0 = Math.atan2(crossVec(chord, t0), dotVec(chord, t0));
    const phi1 = Math.atan2(crossVec(t1, chord), dotVec(t1, chord));
    const a = clamp(hobbyVelocity(theta0, phi1), 0.12, 0.65);
    const b = clamp(hobbyVelocity(phi1, theta0), 0.12, 0.65);
    const seg: CubicBezier = {
      p0,
      p1: addVec(p0, scaleVec(t0, a * L)),
      p2: subVec(p3, scaleVec(t1, b * L)),
      p3,
    };
    return [[seg]];
  }

  // Smooth carrier cubic following start/end tangents naturally
  const carrierH = L * 0.36;
  const carrier: CubicBezier = {
    p0,
    p1: addVec(p0, scaleVec(t0, carrierH)),
    p2: subVec(p3, scaleVec(t1, carrierH)),
    p3,
  };
  const carrierPt = (u: number): Vec2 => evalCubic(carrier, u);
  const carrierTan = (u: number): Vec2 => {
    const d1 = evalCubicDeriv1(carrier, u);
    return lenVec(d1) > 1e-6 ? normVec(d1) : normVec(chord);
  };
  const carrierNrm = (u: number): Vec2 => perpLeft(carrierTan(u));

  // Style 2: Graceful botanical S-arc
  if (style === 's-arc') {
    const compressionBoost = clamp(1.25 / Math.max(0.45, stretchRatio), 0.3, 1.85);
    const sway = L * (0.085 + 0.085 * flex) * compressionBoost * (0.76 + 0.44 * rng()) * sideSign;
    const pMid = addVec(carrierPt(0.48), scaleVec(carrierNrm(0.48), sway));
    const chain = snapChainG1Endpoints(
      fitHobbySpline([p0, pMid, p3], 1.0, 0.9),
      p0,
      t0,
      p3,
      t1,
    );
    return [chain];
  }

  // Style 3: Sculptural sweeping botanical reed arch (094415976 center lower stem)
  if (style === 'elastic-arch') {
    const buckle = restL > L ? Math.sqrt(Math.max(0, restL * restL - L * L)) * 0.36 : 0;
    const baseBow = L * (0.21 + 0.16 * flex) * Math.max(0.55, slack - 0.55);
    const bowH = Math.min(L * 0.68, buckle + baseBow) * sideSign;
    const pts: Vec2[] = [
      p0,
      addVec(carrierPt(0.28), scaleVec(carrierNrm(0.28), bowH * 0.36)),
      addVec(carrierPt(0.58), scaleVec(carrierNrm(0.58), bowH)),
      addVec(carrierPt(0.82), scaleVec(carrierNrm(0.82), bowH * 0.58)),
      p3,
    ];
    const chain = snapChainG1Endpoints(fitHobbySpline(pts, 0.96, 0.9), p0, t0, p3, t1);
    return [chain];
  }

  // Style 4: Sweeping calligraphic looping stem with generous musical loop-size cadence (094415976 L / 094420956 / 094500852)
  if (style === 'looping-stem') {
    const nLoops = clamp(Math.round(opts.loopCount), 1, 4);
    const elasticSlim = clamp(1.0 / Math.pow(Math.max(0.5, stretchRatio), 0.68), 0.38, 1.45);
    const pts: Vec2[] = [p0];
    const lead = clamp(L * 0.095, 4.5, 11.5);
    pts.push(addVec(p0, scaleVec(t0, lead)));

    const sizeProfiles: Record<number, number[]> = {
      1: [1.02],
      2: [1.46, 0.84],
      3: [1.26, 0.86, 1.16],
      4: [0.55, 1.55, 1.95, 1.05],
    };
    const uProfiles: Record<number, number[]> = {
      1: [0.54],
      2: [0.33, 0.72],
      3: [0.24, 0.54, 0.8],
      4: [0.16, 0.36, 0.58, 0.81],
    };
    const sizes = sizeProfiles[nLoops] ?? sizeProfiles[2];
    const stations = uProfiles[nLoops] ?? uProfiles[2];
    const loopDivisor = nLoops >= 4 ? nLoops * 1.25 + 1.4 : nLoops * 1.62 + 1.9;
    const baseLoopR = clamp(L / loopDivisor, 8.2, 36.0) * elasticSlim * (0.78 + 0.22 * flex);
    const aspectSlim = clamp(0.82 / Math.pow(Math.max(0.5, opts.aspectRatio), 0.2), 0.58, 1.02);

    for (let k = 0; k < nLoops; k++) {
      const u = clamp(stations[k] + (rng() - 0.5) * 0.025, 0.14, 0.86);
      const c = carrierPt(u);
      const fwd = carrierTan(u);
      const lat = carrierNrm(u);
      const sgn = k % 2 === 0 ? sideSign : -sideSign;
      const maxRLat = nLoops === 1 ? L * 0.22 : nLoops === 2 ? L * 0.32 : L * 0.42;
      const rLat = Math.min(maxRLat, baseLoopR * sizes[k] * (0.93 + 0.14 * rng()));
      const rFwd = rLat * aspectSlim * (0.86 + 0.2 * rng());

      // Wide open round cursive oval loop (clean graceful entry, generous crown, smooth recrossing)
      pts.push(addVec(c, addVec(scaleVec(fwd, rFwd * 0.58), scaleVec(lat, sgn * rLat * 0.42))));
      pts.push(addVec(c, addVec(scaleVec(fwd, rFwd * 0.32), scaleVec(lat, sgn * rLat * 1.16))));
      pts.push(addVec(c, addVec(scaleVec(fwd, -rFwd * 0.54), scaleVec(lat, sgn * rLat * 1.1))));
      pts.push(addVec(c, addVec(scaleVec(fwd, -rFwd * 0.68), scaleVec(lat, sgn * rLat * 0.22))));
      pts.push(addVec(c, addVec(scaleVec(fwd, rFwd * 0.62), scaleVec(lat, -sgn * rLat * 0.22))));
    }

    pts.push(subVec(p3, scaleVec(t1, lead)));
    pts.push(p3);
    const chain = snapChainG1Endpoints(fitHobbySpline(pts, 0.95, 0.86), p0, t0, p3, t1);
    return [chain];
  }

  // Style 5: Broad, loose, overlapping tilted ascending elliptical coils (094415976 right — organic tumbling rhythm!)
  if (style === 'helical-coil') {
    const turns = clamp(Math.round(opts.loopCount * 1.75 + 0.5), 4, 8);
    const ptsPerTurn = 6;
    const total = turns * ptsPerTurn;
    const uStart = 0.03;
    const uEnd = 0.9;
    const coilSpan = L * (uEnd - uStart);
    const pitch = coilSpan / Math.max(1, turns);
    // Broad 28–38mm wide tumbling ovals with organic tilt, width & lateral drift
    const rCoilBase = clamp(
      Math.min(L * 0.155, (10.8 + 6.4 * flex) * slack * 0.72),
      9.0,
      19.5,
    ) * clamp(1 / Math.max(0.55, stretchRatio), 0.48, 1.3);

    const turnWidths: number[] = [];
    const turnTilts: number[] = [];
    const turnDrifts: number[] = [];
    for (let t = 0; t <= turns; t++) {
      const f = t / Math.max(1, turns);
      const breath =
        0.54 +
        0.64 * Math.sin(Math.pow(f, 0.72) * Math.PI) -
        0.24 * Math.exp(-Math.pow((f - 0.8) / 0.14, 2));
      turnWidths.push(clamp(breath * (0.72 + 0.56 * rng()), 0.42, 1.38));
      turnTilts.push((rng() - 0.5) * 1.56); // ±0.78 rad organic tilt variation
      turnDrifts.push((rng() - 0.5) * 1.12 * rCoilBase); // ±0.56 * rCoilBase lateral tumble
    }
    const warpPhase = rng() * Math.PI * 2;

    const sampleSmooth = (arr: number[], u: number): number => {
      const x = clamp(u, 0, 1) * turns;
      const idx = Math.min(turns - 1, Math.floor(x));
      const frac = x - idx;
      const smooth = frac * frac * (3 - 2 * frac);
      return arr[idx] * (1 - smooth) + arr[idx + 1] * smooth;
    };

    const pts: Vec2[] = [p0];
    const leadIn = clamp(L * 0.032, 2.4, 5.5);
    pts.push(addVec(p0, scaleVec(t0, leadIn)));

    // Sweep theta from 0.90π to (turns + 0.15)*2π + 0.90π = 1.20π (mod 2π) so BOTH start and end
    // have positive forward velocity (-cos(theta) > 0.8) gliding inward smoothly with ZERO beak or kink!
    const thetaStart = Math.PI * 0.9;
    const thetaSweep = (turns + 0.15) * Math.PI * 2;

    for (let i = 0; i <= total; i++) {
      const frac = i / total;
      const u = uStart + frac * (uEnd - uStart);
      const startRamp = clamp(frac / 0.12, 0.48, 1.0);
      const driftRamp = clamp(frac / 0.22, 0.12, 1.0);
      const uWarped = clamp(u + 0.038 * Math.sin(frac * Math.PI * 3.4 + warpPhase), 0.02, 0.93);
      const theta = thetaStart + frac * thetaSweep;

      const c = carrierPt(uWarped);
      const fwd = carrierTan(uWarped);
      const lat = carrierNrm(uWarped);

      const rLat = rCoilBase * sampleSmooth(turnWidths, frac) * startRamp;
      const rFwd = Math.max(rLat * 0.62, pitch * 0.54);
      const tilt = sampleSmooth(turnTilts, frac);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);

      const rawAlong = -Math.sin(theta) * rFwd;
      const rawAcross = Math.cos(theta) * rLat * sideSign;
      const along = rawAlong * ct - rawAcross * st;
      const across = rawAlong * st + rawAcross * ct + sampleSmooth(turnDrifts, frac) * driftRamp;

      pts.push(addVec(c, addVec(scaleVec(fwd, along), scaleVec(lat, across))));
    }

    // Smooth sweeping exit gliding straight into the cloud crown along +t1
    pts.push(subVec(p3, scaleVec(t1, clamp(L * 0.055, 4.0, 9.0))));
    pts.push(p3);
    const chain = snapChainG1Endpoints(fitHobbySpline(pts, 0.95, 0.9), p0, t0, p3, t1);
    return [chain];
  }

  // Style 6: Ribbon flow — silky calligraphic sweep with tangent-aligned handoff (eliminates sharp '<' hairpin kinks when turn > 60°!)
  const chordDir = normVec(chord);
  const chordNrm = perpLeft(chordDir);
  const turnStart = Math.acos(clamp(dotVec(t0, chordDir), -1, 1));
  const turnEnd = Math.acos(clamp(dotVec(t1, chordDir), -1, 1));
  const maxTurn = Math.max(turnStart, turnEnd);
  const baseAmp = Math.min(
    L * 0.24,
    (8.5 + 6.5 * flex) * clamp(1 / Math.max(0.6, stretchRatio), 0.45, 1.25),
  );

  if (maxTurn > Math.PI / 3) {
    // Smooth wide calligraphic turnaround: guide knots align directly with t0 and t1
    // and swing outward onto the open turning belly so there is NEVER a sharp '<' hairpin seam
    const lead0 = clamp(L * 0.22, 4.5, 18.0);
    const lead1 = clamp(L * 0.24, 5.0, 20.0);
    const pStartGuide = addVec(p0, scaleVec(t0, lead0));
    const pEndGuide = subVec(p3, scaleVec(t1, lead1));

    // Choose belly side matching the natural arrival/departure sweep so the arc opens gracefully
    const endCross = crossVec(chordDir, t1);
    const startCross = crossVec(chordDir, t0);
    const turnBias =
      Math.abs(endCross) >= Math.abs(startCross)
        ? endCross >= 0
          ? -1
          : 1
        : startCross >= 0
          ? 1
          : -1;
    const turnScale = clamp(maxTurn / Math.PI, 0.35, 1.0);
    const belly = Math.max(baseAmp * 1.15, L * (0.24 + 0.16 * turnScale));
    const midChord = lerpVec(pStartGuide, pEndGuide, 0.5);
    const pMid = addVec(midChord, scaleVec(chordNrm, belly * turnBias));

    const pts: Vec2[] = [p0, pStartGuide, pMid, pEndGuide, p3];
    const chain = snapChainG1Endpoints(fitHobbySpline(pts, 0.94, 0.9), p0, t0, p3, t1);
    return [chain];
  }

  const pts: Vec2[] = [
    p0,
    addVec(carrierPt(0.5), scaleVec(carrierNrm(0.5), baseAmp * (0.78 + 0.34 * rng()) * sideSign)),
    p3,
  ];
  const chain = snapChainG1Endpoints(fitHobbySpline(pts, 0.94, 0.9), p0, t0, p3, t1);
  return [chain];
}

// ============================================================================
// Step 1: Zone Geometry, Density LUT, Distributions & Ground Ribbons
// ============================================================================

interface ZoneWorldGeom {
  zone: SpawnZone;
  center: Vec2;
  p0: Vec2;
  p1: Vec2;
  arcCtrl: Vec2;
  arcApex: Vec2;
  halfW: number;
  halfH: number;
  ux: Vec2;
  uy: Vec2;
  boundary: Vec2[];
  handles: ZoneHandlePositions;
}

function evalQuadBezier(p0: Vec2, ctrl: Vec2, p1: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * ctrl.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * ctrl.y + t * t * p1.y,
  };
}

function evalQuadBezierTangent(p0: Vec2, ctrl: Vec2, p1: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const dx = 2 * mt * (ctrl.x - p0.x) + 2 * t * (p1.x - ctrl.x);
  const dy = 2 * mt * (ctrl.y - p0.y) + 2 * t * (p1.y - ctrl.y);
  return normVec({ x: dx, y: dy });
}

/** La maniglia della quantità sta fuori dall'area, così non copre il piede di un fiore. */
const DENSITY_HANDLE_GAP_MM = 7;

function buildZoneWorldGeom(zone: SpawnZone, sheet: SheetSpec): ZoneWorldGeom {
  const rotRad = zone.rotationDeg * DEG_TO_RAD;
  const ux = { x: Math.cos(rotRad), y: Math.sin(rotRad) };
  const uy = { x: -ux.y, y: ux.x };
  const halfW = Math.max(2, 0.5 * zone.size.x * sheet.widthMm);
  const halfH = Math.max(2, 0.5 * zone.size.y * sheet.heightMm);

  if (zone.shape === 'line' || zone.shape === 'arc-curve') {
    const p0 = zoneNormToWorldMm(zone.origin, sheet);
    const p1 = zone.end
      ? zoneNormToWorldMm(zone.end, sheet)
      : addVec(p0, scaleVec(ux, halfW * 2));
    const chord = subVec(p1, p0);
    const chordLen = Math.max(1, lenVec(chord));
    const chordDir = normVec(chord);
    const chordNrm = perpLeft(chordDir);
    const mid = lerpVec(p0, p1, 0.5);
    const bulge = zone.shape === 'arc-curve' ? (zone.arcBulge ?? 0.12) : 0;
    const arcApex = addVec(mid, scaleVec(chordNrm, bulge * chordLen));
    const arcCtrl = addVec(mid, scaleVec(chordNrm, 2 * bulge * chordLen));

    const boundary: Vec2[] = [];
    if (zone.shape === 'line') {
      boundary.push(p0, p1);
    } else {
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        boundary.push(evalQuadBezier(p0, arcCtrl, p1, i / steps));
      }
    }

    const densityOff = bulge >= 0 ? 11 : -11;
    const handles: ZoneHandlePositions = {
      center: mid,
      p0,
      p1,
      arcBulge: zone.shape === 'arc-curve' ? arcApex : undefined,
      densityHandle: addVec(arcApex, scaleVec(chordNrm, densityOff)),
    };

    return {
      zone,
      center: zone.shape === 'arc-curve' ? arcApex : mid,
      p0,
      p1,
      arcCtrl,
      arcApex,
      halfW: chordLen * 0.5,
      halfH,
      ux: chordDir,
      uy: chordNrm,
      boundary,
      handles,
    };
  }

  const center = zoneNormToWorldMm(zone.origin, sheet);
  const p0 = subVec(center, scaleVec(ux, halfW));
  const p1 = addVec(center, scaleVec(ux, halfW));
  const boundary: Vec2[] = [];

  if (zone.shape === 'band' || zone.shape === 'rect') {
    boundary.push(
      addVec(center, addVec(scaleVec(ux, -halfW), scaleVec(uy, -halfH))),
      addVec(center, addVec(scaleVec(ux, halfW), scaleVec(uy, -halfH))),
      addVec(center, addVec(scaleVec(ux, halfW), scaleVec(uy, halfH))),
      addVec(center, addVec(scaleVec(ux, -halfW), scaleVec(uy, halfH))),
    );
  } else {
    // ellipse | cluster
    const steps = 32;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      boundary.push(
        addVec(center, addVec(scaleVec(ux, Math.cos(a) * halfW), scaleVec(uy, Math.sin(a) * halfH))),
      );
    }
  }

  const densityHandle =
    zone.shape === 'band' || zone.shape === 'rect'
      ? addVec(
          center,
          addVec(
            scaleVec(ux, halfW + DENSITY_HANDLE_GAP_MM),
            scaleVec(uy, halfH + DENSITY_HANDLE_GAP_MM),
          ),
        )
      : addVec(
          center,
          addVec(
            scaleVec(ux, halfW * 0.7071 + DENSITY_HANDLE_GAP_MM),
            scaleVec(uy, halfH * 0.7071 + DENSITY_HANDLE_GAP_MM),
          ),
        );

  const handles: ZoneHandlePositions = {
    center,
    resizeRx: addVec(center, scaleVec(ux, halfW)),
    resizeRy: addVec(center, scaleVec(uy, halfH)),
    densityHandle,
  };

  return {
    zone,
    center,
    p0,
    p1,
    arcCtrl: center,
    arcApex: center,
    halfW,
    halfH,
    ux,
    uy,
    boundary,
    handles,
  };
}

function projectPointOntoZone(pt: Vec2, g: ZoneWorldGeom): Vec2 {
  const shape = g.zone.shape;
  if (shape === 'line') {
    return closestPointOnSegment(pt, g.p0, g.p1).pt;
  }
  if (shape === 'arc-curve') {
    let best = g.p0;
    let bestD = Infinity;
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const q = evalQuadBezier(g.p0, g.arcCtrl, g.p1, i / steps);
      const d = distVec(pt, q);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best;
  }
  const rel = subVec(pt, g.center);
  const lx = dotVec(rel, g.ux);
  const ly = dotVec(rel, g.uy);
  if (shape === 'band' || shape === 'rect') {
    const cx = clamp(lx, -g.halfW, g.halfW);
    const cy = clamp(ly, -g.halfH, g.halfH);
    return addVec(g.center, addVec(scaleVec(g.ux, cx), scaleVec(g.uy, cy)));
  }
  // ellipse / cluster
  const nx = lx / Math.max(1e-6, g.halfW);
  const ny = ly / Math.max(1e-6, g.halfH);
  const mag = Math.hypot(nx, ny);
  if (mag <= 1) return pt;
  return addVec(
    g.center,
    addVec(scaleVec(g.ux, (nx / mag) * g.halfW), scaleVec(g.uy, (ny / mag) * g.halfH)),
  );
}

/**
 * Evaluates a point inside/on a zone from normalized coords (u ∈ [0,1], v ∈ [-1,1]).
 */
function evalZoneParametric(g: ZoneWorldGeom, uRaw: number, vRaw: number): {
  pos: Vec2;
  tangent: Vec2;
  normal: Vec2;
} {
  const u = clamp(uRaw, 0, 1);
  const v = clamp(vRaw, -1, 1);
  const shape = g.zone.shape;

  if (shape === 'line') {
    const basePos = lerpVec(g.p0, g.p1, u);
    const pos = Math.abs(v) > 1e-6 ? addVec(basePos, scaleVec(g.uy, v * g.halfH)) : basePos;
    return { pos, tangent: g.ux, normal: g.uy };
  }
  if (shape === 'arc-curve') {
    const basePos = evalQuadBezier(g.p0, g.arcCtrl, g.p1, u);
    const tangent = evalQuadBezierTangent(g.p0, g.arcCtrl, g.p1, u);
    const normal = perpLeft(tangent);
    const pos = Math.abs(v) > 1e-6 ? addVec(basePos, scaleVec(normal, v * g.halfH)) : basePos;
    return { pos, tangent, normal };
  }
  if (shape === 'band' || shape === 'rect') {
    const pos = addVec(
      g.center,
      addVec(scaleVec(g.ux, (u * 2 - 1) * g.halfW), scaleVec(g.uy, v * g.halfH)),
    );
    return { pos, tangent: g.ux, normal: g.uy };
  }
  if (shape === 'ellipse') {
    // u maps perimeter angle; v = 0 -> perimeter, v ∈ (-1, 1) -> radial fill
    const ang = u * Math.PI * 2;
    const radScale = clamp(1 - Math.abs(v) * 0.72, 0.15, 1);
    const lx = Math.cos(ang) * g.halfW * radScale;
    const ly = Math.sin(ang) * g.halfH * radScale;
    const pos = addVec(g.center, addVec(scaleVec(g.ux, lx), scaleVec(g.uy, ly)));
    const tangent = normVec(
      addVec(scaleVec(g.ux, -Math.sin(ang) * g.halfW), scaleVec(g.uy, Math.cos(ang) * g.halfH)),
    );
    const normal = normVec(subVec(pos, g.center));
    return { pos, tangent, normal };
  }
  // cluster
  const ang = u * Math.PI * 2;
  const radScale = clamp(Math.abs(v), 0, 1);
  const lx = Math.cos(ang) * g.halfW * radScale;
  const ly = Math.sin(ang) * g.halfH * radScale;
  const pos = addVec(g.center, addVec(scaleVec(g.ux, lx), scaleVec(g.uy, ly)));
  const radial = distVec(pos, g.center) > 1e-5 ? normVec(subVec(pos, g.center)) : g.uy;
  return { pos, tangent: g.ux, normal: radial };
}

function buildDensityInverseCdf(
  fields: Array<{ rule: SpatialFieldRule; compiled: CompiledSpineGraph }>,
): ((rawU: number) => number) | null {
  if (fields.length === 0) return null;
  const bins = 64;
  const cdf = new Float64Array(bins + 1);
  let acc = 0;
  for (let i = 0; i < bins; i++) {
    const uMid = (i + 0.5) / bins;
    let w = 1.0;
    for (let f = 0; f < fields.length; f++) {
      const fr = fields[f].rule;
      const val = clamp(
        evalCompiledSpineGraph(fields[f].compiled, uMid, 1.0).value,
        fr.valueMin,
        fr.valueMax,
      );
      if (fr.combineMode === 'replace') w = val;
      else if (fr.combineMode === 'add') w += val;
      else w *= val;
    }
    acc += clamp(w, 0.05, 4.0);
    cdf[i + 1] = acc;
  }
  if (acc <= 1e-9) return null;
  for (let i = 1; i <= bins; i++) cdf[i] /= acc;

  return (rawU: number): number => {
    const target = clamp(rawU, 0, 1);
    let lo = 0;
    let hi = bins;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] <= target) lo = mid;
      else hi = mid;
    }
    const span = cdf[lo + 1] - cdf[lo];
    const frac = span > 1e-12 ? (target - cdf[lo]) / span : 0;
    return clamp((lo + frac) / bins, 0, 1);
  };
}

type CompiledField = { rule: SpatialFieldRule; compiled: CompiledSpineGraph };

/** Densità lungo l'area (come nasce la fila) contro densità letta nella posizione vera. */
function isAlongZoneDensity(f: CompiledField): boolean {
  return f.rule.axis === 'along-zone' || f.rule.axis === 'index';
}

/**
 * Trasporto dei punti secondo i grafici di densità letti sul foglio (x, y,
 * radiale, diagonale). Una disposizione uniforme entra, una addensata esce:
 * prima si sposta lungo `u` col peso medio della colonna, poi dentro la colonna.
 */
function buildPositionalDensityMap(
  g: ZoneWorldGeom,
  sheet: SheetSpec,
  fields: CompiledField[],
): ((p: RawZonePoint) => RawZonePoint) | null {
  if (fields.length === 0) return null;
  const shape = g.zone.shape;
  const linear = shape === 'line' || shape === 'arc-curve';
  const round = shape === 'ellipse' || shape === 'cluster';
  const nU = 48;
  const nQ = linear ? 1 : 24;

  // (u, q) copre l'area in modo uniforme: q è l'altezza in un rettangolo, r² in un'ellisse.
  const at = (u: number, q: number): Vec2 => {
    if (linear) return evalZoneParametric(g, u, 0).pos;
    if (!round) return evalZoneParametric(g, u, 2 * q - 1).pos;
    const ang = u * Math.PI * 2;
    const r = Math.sqrt(q);
    return addVec(
      g.center,
      addVec(scaleVec(g.ux, Math.cos(ang) * g.halfW * r), scaleVec(g.uy, Math.sin(ang) * g.halfH * r)),
    );
  };

  const cdfU = new Float64Array(nU + 1);
  const cdfQ: Float64Array[] = [];
  for (let i = 0; i < nU; i++) {
    const u = (i + 0.5) / nU;
    const col = new Float64Array(nQ + 1);
    for (let j = 0; j < nQ; j++) {
      const pos = at(u, (j + 0.5) / nQ);
      let w = 1;
      for (const f of fields) {
        const r = f.rule;
        const axisU = sampleAxisU(r.axis, pos, sheet, u, 0, 1, r.axisAngleDeg);
        const val = clamp(evalCompiledSpineGraph(f.compiled, axisU, 1).value, r.valueMin, r.valueMax);
        if (r.combineMode === 'replace') w = val;
        else if (r.combineMode === 'add') w += val;
        else w *= val;
      }
      col[j + 1] = col[j] + clamp(w, 0.05, 4);
    }
    cdfU[i + 1] = cdfU[i] + col[nQ];
    cdfQ.push(col);
  }

  const invert = (cdf: Float64Array, raw: number): number => {
    const n = cdf.length - 1;
    const target = clamp(raw, 0, 1) * cdf[n];
    let k = 0;
    while (k < n - 1 && cdf[k + 1] < target) k++;
    return clamp((k + (target - cdf[k]) / (cdf[k + 1] - cdf[k])) / n, 0, 1);
  };

  return (p) => {
    if (linear) {
      const u = invert(cdfU, p.u);
      return { ...evalZoneParametric(g, u, 0), u };
    }
    const rel = subVec(p.pos, g.center);
    const lx = dotVec(rel, g.ux) / g.halfW;
    const ly = dotVec(rel, g.uy) / g.halfH;
    const u0 = round ? ((Math.atan2(ly, lx) / (Math.PI * 2)) % 1 + 1) % 1 : (lx + 1) / 2;
    const q0 = round ? lx * lx + ly * ly : (ly + 1) / 2;
    const u = invert(cdfU, u0);
    const col = cdfQ[Math.min(nU - 1, Math.floor(u * nU))];
    // Chi sta sul bordo o al centro esatto ci resta.
    const q = q0 <= 0 || q0 >= 1 ? clamp(q0, 0, 1) : invert(col, q0);
    const pos = at(u, q);
    if (!round) return { ...p, pos, u };
    const normal = distVec(pos, g.center) > 1e-5 ? normVec(subVec(pos, g.center)) : g.uy;
    return { ...p, pos, normal };
  };
}

// ----------------------------------------------------------------------------
// Chi c'è nell'area: identità fisse e posti
// ----------------------------------------------------------------------------

/** Leggi regolari: i posti sono una fila o una griglia, e cambiano se cambia il numero. */
export function isOrderedLaw(law: SpawnDistributionLaw): boolean {
  return law === 'even' || law === 'jittered' || law === 'gradient-density' || law === 'chain-walk';
}

/**
 * Chi c'è nell'area in questo momento. Senza `zone.roster` sono i fiori
 * 0..count-1, ciascuno al proprio posto. Se `count` è stato cambiato a mano, o
 * la legge non è più quella, l'elenco si adegua senza toccare i nomi.
 */
export function resolveZoneRoster(zone: SpawnZone): ZoneRoster {
  const count = clamp(Math.round(zone.count), 0, MAX_ZONE_COUNT);
  const law = `${zone.shape}|${zone.distribution}`;
  if (!zone.roster) {
    return {
      law,
      base: count,
      places: count,
      items: Array.from({ length: count }, (_, i) => ({ id: i, place: i })),
      asleep: [],
      next: count,
    };
  }
  const r: ZoneRoster = {
    ...zone.roster,
    items: zone.roster.items.map((it) => ({ ...it })),
    asleep: zone.roster.asleep.map((it) => ({ ...it })),
  };
  if (r.law !== law) {
    // Forma o legge nuova: i vuoti di prima non vogliono più dire niente.
    const rank = [...r.items].sort((a, b) => a.place - b.place);
    rank.forEach((it, i) => (it.place = i));
    r.asleep.forEach((it, i) => (it.place = rank.length + i));
    r.law = law;
    r.base = rank.length;
    r.places = rank.length + (isOrderedLaw(zone.distribution) ? 0 : r.asleep.length);
  }
  resizeRoster(r, count, isOrderedLaw(zone.distribution));
  return r;
}

/** Porta l'elenco a `count` fiori. `keep` dice chi mettere a dormire per ultimo. */
export function resizeRoster(
  r: ZoneRoster,
  count: number,
  ordered: boolean,
  keep: (id: number) => boolean = () => false,
): void {
  while (r.items.length < count) {
    const back = r.asleep.pop();
    if (back) {
      r.items.push(ordered ? { id: back.id, place: r.places++ } : back);
    } else {
      r.items.push({ id: r.next++, place: r.places++ });
    }
  }
  while (r.items.length > count) {
    let at = r.items.length - 1;
    for (let i = r.items.length - 1; i >= 0; i--) {
      if (!keep(r.items[i].id)) {
        at = i;
        break;
      }
    }
    const [gone] = r.items.splice(at, 1);
    r.asleep.push(gone);
    if (ordered) {
      r.places--;
      for (const it of r.items) if (it.place > gone.place) it.place--;
    }
  }
}

interface RawZonePoint {
  pos: Vec2;
  u: number;
  tangent: Vec2;
  normal: Vec2;
}

interface SampledAnchor {
  id: number;
  pos: Vec2;
  zoneU: number;
  launchAngleRad: number;
}

/** I posti di una legge regolare. `draw(place)` dà i numeri a caso di chi sta lì. */
function layOutOrderedPlaces(
  g: ZoneWorldGeom,
  count: number,
  warpDensity: ((u: number) => number) | null,
  zoneSeed: number,
  draw: (place: number) => () => number,
): RawZonePoint[] {
  const zone = g.zone;
  const shape = zone.shape;
  const distLaw = zone.distribution;
  const jitter = clamp(zone.jitter, 0, 1);
  const warp = (u: number): number => (warpDensity ? warpDensity(u) : clamp(u, 0, 1));
  const rawPoints: RawZonePoint[] = [];

  if (distLaw === 'even' || distLaw === 'jittered') {
    const jAmt = distLaw === 'jittered' ? jitter : 0;
    if (shape === 'line' || shape === 'arc-curve') {
      const cell = count > 1 ? 1 / (count - 1) : 0.5;
      for (let i = 0; i < count; i++) {
        const rng = draw(i);
        const baseU = count === 1 ? 0.5 : warpDensity ? (i + 0.5) / count : i / (count - 1);
        const u = clamp(warp(baseU) + (rng() - 0.5) * cell * jAmt, 0, 1);
        rawPoints.push({ ...evalZoneParametric(g, u, 0), u });
      }
    } else if (shape === 'ellipse') {
      const cell = 1 / Math.max(1, count);
      for (let i = 0; i < count; i++) {
        const rng = draw(i);
        const u = (warp((i + 0.5) / count) + (rng() - 0.5) * cell * jAmt + 1) % 1;
        const v = jAmt > 0 ? (rng() - 0.5) * jAmt * 0.45 : 0;
        rawPoints.push({ ...evalZoneParametric(g, u, v), u });
      }
    } else if (shape === 'cluster') {
      // Golden-angle Vogel spiral
      const golden = 2.399963229728653;
      for (let i = 0; i < count; i++) {
        const rng = draw(i);
        const frac = warp((i + 0.5) / count);
        const r = clamp(Math.sqrt(frac) + (rng() - 0.5) * 0.25 * jAmt, 0.04, 0.98);
        const ang = i * golden + (rng() - 0.5) * 0.6 * jAmt;
        const u = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
        rawPoints.push({ ...evalZoneParametric(g, u, r), u: frac });
      }
    } else {
      // rect | band: stratified grid
      const aspect = Math.max(0.15, g.halfW / Math.max(1, g.halfH));
      const cols =
        shape === 'band' && (aspect > 2.2 || (count <= 4 && aspect >= 1.2))
          ? count
          : clamp(Math.round(Math.sqrt(count * aspect)), 1, count);
      const rows = Math.max(1, Math.ceil(count / cols));
      let placed = 0;
      for (let r = 0; r < rows && placed < count; r++) {
        const rowCols = r === rows - 1 ? count - placed : cols;
        for (let c = 0; c < rowCols && placed < count; c++) {
          const rng = draw(placed);
          const baseU = rowCols === 1 ? 0.5 : (c + 0.5) / rowCols;
          const baseV = rows === 1 ? (shape === 'band' ? ((c % 2 === 0 ? -1 : 1) * 0.22) : 0) : ((r + 0.5) / rows) * 2 - 1;
          const u = clamp(warp(baseU) + ((rng() - 0.5) / Math.max(1, rowCols)) * jAmt, 0.01, 0.99);
          const v = clamp(baseV + ((rng() - 0.5) * 2 / Math.max(1, rows)) * jAmt, -0.96, 0.96);
          rawPoints.push({ ...evalZoneParametric(g, u, v), u });
          placed++;
        }
      }
    }
  } else if (distLaw === 'gradient-density') {
    const bias = clamp(zone.densityBias ?? 0.5, -1, 1);
    const exp = Math.pow(2.5, -bias);
    for (let i = 0; i < count; i++) {
      const rng = draw(i);
      const uLin = (i + 0.5) / count;
      const uPow = Math.pow(uLin, exp);
      const u = warp(uPow);
      const v = (rng() - 0.5) * 2 * jitter * 0.65;
      rawPoints.push({ ...evalZoneParametric(g, u, v), u });
    }
  } else {
    // chain-walk: sequential stepping with smooth fbm1D transverse drift
    for (let i = 0; i < count; i++) {
      const baseU = count === 1 ? 0.5 : 0.04 + 0.92 * (i / (count - 1));
      const u = warp(baseU);
      const drift = fbm1D(i * 0.42 + 1.3, zoneSeed, 3) * (0.35 + 0.55 * jitter);
      const v = clamp(drift, -0.92, 0.92);
      rawPoints.push({ ...evalZoneParametric(g, u, v), u });
    }
  }
  return rawPoints;
}

/** Quanti numeri a caso consuma ogni posto di una legge regolare (vedi sopra). */
function drawsPerOrderedPlace(zone: SpawnZone): number {
  if (zone.distribution === 'chain-walk') return 0;
  if (zone.distribution === 'gradient-density') return 1;
  if (zone.shape === 'line' || zone.shape === 'arc-curve') return 1;
  if (zone.shape === 'ellipse') return zone.distribution === 'jittered' && zone.jitter > 0 ? 2 : 1;
  return 2;
}

/**
 * I posti di una legge a caso. I primi `base` nascono insieme e si ordinano
 * lungo l'area; ogni nascita dopo ha il proprio dado e non sposta nessuno.
 */
function layOutRandomPlaces(
  g: ZoneWorldGeom,
  base: number,
  places: number,
  warpDensity: ((u: number) => number) | null,
  baseRng: () => number,
  birthRng: (place: number) => () => number,
): RawZonePoint[] {
  const zone = g.zone;
  const shape = zone.shape;
  const warp = (u: number): number => (warpDensity ? warpDensity(u) : clamp(u, 0, 1));

  const sampleRandomInZone = (rng: () => number): RawZonePoint => {
    const u = warp(rng());
    if (shape === 'line' || shape === 'arc-curve') {
      return { ...evalZoneParametric(g, u, 0), u };
    }
    if (shape === 'band' || shape === 'rect') {
      const v = rng() * 2 - 1;
      return { ...evalZoneParametric(g, u, v), u };
    }
    if (shape === 'ellipse') {
      const r = Math.sqrt(rng());
      const ang = u * Math.PI * 2;
      const pos = addVec(
        g.center,
        addVec(scaleVec(g.ux, Math.cos(ang) * g.halfW * r), scaleVec(g.uy, Math.sin(ang) * g.halfH * r)),
      );
      const normal = distVec(pos, g.center) > 1e-5 ? normVec(subVec(pos, g.center)) : g.uy;
      return { pos, u, tangent: perpLeft(scaleVec(normal, -1)), normal };
    }
    // cluster
    const r = Math.sqrt(rng());
    return { ...evalZoneParametric(g, u, r), u };
  };

  let addOne: (i: number, points: RawZonePoint[], rng: () => number) => RawZonePoint;

  if (zone.distribution === 'poisson') {
    // Mitchell best-candidate (k = 12 trials/point, graceful fallback up to 24 retries)
    const minSpace = Math.max(1, zone.minSpacingMm);
    addOne = (i, points, rng) => {
      let bestCand = sampleRandomInZone(rng);
      let bestMinD = -1;
      const trials = i === 0 ? 1 : 24;
      for (let t = 0; t < trials; t++) {
        const cand = t === 0 ? bestCand : sampleRandomInZone(rng);
        let minD = Infinity;
        for (let j = 0; j < points.length; j++) {
          const d = distVec(cand.pos, points[j].pos);
          if (d < minD) minD = d;
        }
        if (minD > bestMinD) {
          bestMinD = minD;
          bestCand = cand;
        }
        if (t >= 11 && bestMinD >= minSpace) break;
      }
      return bestCand;
    };
  } else {
    // cluster-burst
    const spread = clamp(zone.clusterSpread ?? 0.45, 0.08, 1.0);
    const numNuclei = clamp(Math.round(1 + (1 - spread) * 2), 1, 3);
    const nuclei: Vec2[] = [];
    for (let k = 0; k < numNuclei; k++) {
      const nu = numNuclei === 1 ? 0.5 : (k + 0.5) / numNuclei;
      nuclei.push(evalZoneParametric(g, warp(nu), (baseRng() - 0.5) * 0.4).pos);
    }
    const sigmaX = Math.max(3, g.halfW * (0.14 + 0.42 * spread));
    const sigmaY = Math.max(3, g.halfH * (0.14 + 0.42 * spread));
    addOne = (i, _points, rng) => {
      const nuc = nuclei[i % numNuclei];
      // Box-Muller Gaussian sample
      const u1 = Math.max(1e-6, rng());
      const u2 = rng();
      const mag = Math.sqrt(-2 * Math.log(u1));
      const gx = mag * Math.cos(2 * Math.PI * u2) * sigmaX;
      const gy = mag * Math.sin(2 * Math.PI * u2) * sigmaY;
      const rawPt = addVec(nuc, addVec(scaleVec(g.ux, gx), scaleVec(g.uy, gy)));
      const clampedPt = projectPointOntoZone(rawPt, g);
      const rel = subVec(clampedPt, g.center);
      const u = clamp(0.5 + dotVec(rel, g.ux) / Math.max(2, 2 * g.halfW), 0, 1);
      const normal = distVec(clampedPt, g.center) > 1e-5 ? normVec(subVec(clampedPt, g.center)) : g.uy;
      return { pos: clampedPt, u, tangent: g.ux, normal };
    };
  }

  const points: RawZonePoint[] = [];
  for (let i = 0; i < base; i++) points.push(addOne(i, points, baseRng));
  // Sort deterministically by u for clean along-zone ordering
  points.sort((a, b) => a.u - b.u);
  for (let i = base; i < places; i++) points.push(addOne(i, points, birthRng(i)));
  return points;
}

function densityFieldsOf(spec: ScenePopulationSpec, zoneId: string): CompiledField[] {
  return spec.spatialFields
    .filter(
      (f) =>
        f.enabled &&
        f.knots.length > 0 &&
        f.target === 'density' &&
        (!f.zoneIds || f.zoneIds.length === 0 || f.zoneIds.includes(zoneId)),
    )
    .map((rule) => ({ rule, compiled: compileSpineGraph(rule.knots) }));
}

/** Dove cadono i posti di un'area regolare, senza tremolio. Serve a chi aggiunge o toglie fiori. */
export function orderedPlacePositions(
  spec: ScenePopulationSpec,
  zone: SpawnZone,
  places: number,
): Vec2[] {
  const g = buildZoneWorldGeom(zone, spec.sheet);
  const fields = densityFieldsOf(spec, zone.id);
  const map = buildPositionalDensityMap(g, spec.sheet, fields.filter((f) => !isAlongZoneDensity(f)));
  const raw = layOutOrderedPlaces(
    g,
    places,
    buildDensityInverseCdf(fields.filter(isAlongZoneDensity)),
    hashSeed(`${spec.seed}|zone:${zone.seedId ?? zone.id}`),
    () => () => 0.5,
  );
  return raw.map((p) => (map ? map(p) : p).pos);
}

function sampleZoneAnchors(
  g: ZoneWorldGeom,
  sheet: SheetSpec,
  marginRect: Aabb2D,
  seed: string | number,
  densityFields: CompiledField[],
): SampledAnchor[] {
  const zone = g.zone;
  if (!zone.enabled) return [];
  const roster = resolveZoneRoster(zone);
  if (roster.items.length === 0) return [];

  const zoneSeed = hashSeed(`${seed}|zone:${zone.seedId ?? zone.id}`);
  const rng = mulberry32(zoneSeed);
  const warpDensity = buildDensityInverseCdf(densityFields.filter(isAlongZoneDensity));
  const densityMap = buildPositionalDensityMap(
    g,
    sheet,
    densityFields.filter((f) => !isAlongZoneDensity(f)),
  );
  const own = (what: string, n: number): (() => number) =>
    mulberry32(hashSeed(`${seed}|zone:${zone.seedId ?? zone.id}|${what}:${n}`));

  // Ogni fiore porta con sé i propri numeri a caso: quelli nati con l'area li
  // prendono, nell'ordine, dal dado dell'area; quelli venuti dopo dal proprio.
  let rawPoints: RawZonePoint[];
  let baseAngles: number[];
  if (zone.isSingleObject && roster.places === 1) {
    rawPoints = [{ pos: { ...g.center }, u: 0.5, tangent: g.ux, normal: g.uy }];
    baseAngles = [rng()];
  } else if (isOrderedLaw(zone.distribution)) {
    const k = drawsPerOrderedPlace(zone);
    const stream = Array.from({ length: roster.base * (k + 1) }, () => rng());
    baseAngles = stream.slice(roster.base * k);
    const idAt = new Map(roster.items.map((it) => [it.place, it.id]));
    rawPoints = layOutOrderedPlaces(g, roster.places, warpDensity, zoneSeed, (place) => {
      const id = idAt.get(place);
      if (id === undefined) return () => 0.5; // posto vuoto
      if (id >= roster.base) return own('nato', id);
      let n = id * k;
      return () => stream[n++];
    });
  } else {
    rawPoints = layOutRandomPlaces(g, roster.base, roster.places, warpDensity, rng, (place) =>
      own('posto', place),
    );
    baseAngles = Array.from({ length: roster.base }, () => rng());
  }
  if (densityMap) rawPoints = rawPoints.map(densityMap);

  // Convert raw anchor samples into final SampledAnchor with launchAngleRad + margin clamp
  const anchors: SampledAnchor[] = [];
  const baseFixedRad = zone.growthAngleDeg * DEG_TO_RAD;
  const fanRad = zone.fanSpreadDeg * DEG_TO_RAD;
  const jitterRad = zone.angleJitterDeg * DEG_TO_RAD;
  // Ensure sheet bounds sanity even when respectSheetMargin is false
  const sheetRect: Aabb2D = { minX: 0, minY: 0, maxX: sheet.widthMm, maxY: sheet.heightMm };

  for (const { id, place } of roster.items) {
    const rp = rawPoints[place];
    const pos = zone.respectSheetMargin ? clampToAabb(rp.pos, marginRect) : rp.pos;
    let baseAngle = baseFixedRad;
    if (zone.growthAngleMode === 'zone-normal') {
      baseAngle = Math.atan2(rp.normal.y, rp.normal.x);
    } else if (zone.growthAngleMode === 'radial-out') {
      const d = subVec(pos, g.center);
      baseAngle = lenVec(d) > 1e-4 ? Math.atan2(d.y, d.x) : baseFixedRad;
    } else if (zone.growthAngleMode === 'tangent') {
      baseAngle = Math.atan2(rp.tangent.y, rp.tangent.x) + baseFixedRad;
    }
    // Outward bouquet fan across zone parameter u ∈ [0, 1]
    const fanDelta = (0.5 - rp.u) * fanRad;
    const angNoise = ((id < roster.base ? baseAngles[id] : own('angolo', id)()) * 2 - 1) * jitterRad;
    anchors.push({
      id,
      pos: clampToAabb(pos, sheetRect),
      zoneU: clamp(rp.u, 0, 1),
      launchAngleRad: baseAngle + fanDelta + angNoise,
    });
  }

  return anchors;
}

// ============================================================================
// Ribbon-on-Spine Arc-Length Frenet Deformation Engine
// ============================================================================

export interface DeformRibbonOptions {
  style: RibbonFoldStyle;
  amplitudeMm: number;
  density: number;
  seed: string | number;
  continuity?: Continuity;
  thicknessScale?: number;
  foldDamping?: number;
}

export interface DeformCubicChainsOptions {
  continuity?: Continuity;
  thicknessScale?: number;
  foldDamping?: number;
  amplitudeHintMm?: number;
  /** Tratti che danno la misura dell'oggetto intero, quando se ne piega una parte alla volta. */
  wholeObject?: CubicBezier[][];
}

interface RegularizedSpineFrame {
  pos: Vec2;
  tangent: Vec2;
  normal: Vec2;
  theta: number;
  kappaEff: number;
}

interface RegularizedSpineModel {
  pts: Vec2[];
  guideCurve: CubicBezier[];
  lut: SpineArcLut;
  totalLen: number;
  continuity: Continuity;
  evalFrame: (s: number) => RegularizedSpineFrame;
}

function dedupeSpinePoints(ptsMm: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < ptsMm.length; i++) {
    const p = ptsMm[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (out.length === 0 || distVec(p, out[out.length - 1]) > 1e-4) {
      out.push({ x: p.x, y: p.y });
    }
  }
  return out;
}

export function buildRibbonSpineCurve(
  ptsMm: Vec2[],
  continuity: Continuity = 'G2',
): CubicBezier[] {
  const pts = dedupeSpinePoints(ptsMm);
  if (pts.length < 2) return [];

  if (pts.length === 2 || continuity === 'G0') {
    const segs: CubicBezier[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      segs.push({
        p0: { x: a.x, y: a.y },
        p1: lerpVec(a, b, 1 / 3),
        p2: lerpVec(a, b, 2 / 3),
        p3: { x: b.x, y: b.y },
      });
    }
    return segs;
  }

  if (continuity === 'G1' || continuity === 'C1') {
    return fitSmoothCubics(pts, continuity === 'C1' ? 0.5 : 0.45);
  }

  // 'G2'
  return fitHobbySpline(pts, 1.0, 0.9);
}

function buildRegularizedSpineModel(
  ptsMm: Vec2[],
  continuity: Continuity,
  ampHintMm: number,
): RegularizedSpineModel | null {
  const pts = dedupeSpinePoints(ptsMm);
  if (pts.length < 2) return null;
  const guideCurve = buildRibbonSpineCurve(pts, continuity);
  if (guideCurve.length === 0) return null;
  const lut = buildSpineArcLut(guideCurve, 64);
  const totalLen = lut.totalLen;
  if (!Number.isFinite(totalLen) || totalLen <= 1e-6) return null;

  const isG0Polyline = continuity === 'G0' && pts.length >= 3;
  const segLens: number[] = [];
  const cumCornerS: number[] = [0];
  const segDir: Vec2[] = [];
  const segAngle: number[] = [];
  const cornerTurn: number[] = [];
  const cornerHalfW: number[] = [];

  if (isG0Polyline) {
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distVec(pts[i], pts[i + 1]);
      segLens.push(d);
      acc += d;
      cumCornerS.push(acc);
      const dir = normVec(subVec(pts[i + 1], pts[i]));
      segDir.push(dir);
      segAngle.push(Math.atan2(dir.y, dir.x));
    }
    cornerTurn.push(0);
    cornerHalfW.push(0);
    for (let c = 1; c < pts.length - 1; c++) {
      const dTheta = Math.atan2(
        crossVec(segDir[c - 1], segDir[c]),
        dotVec(segDir[c - 1], segDir[c]),
      );
      const w = Math.min(
        0.35 * Math.min(segLens[c - 1], segLens[c]),
        Math.max(2.5, ampHintMm * 0.45),
      );
      cornerTurn.push(dTheta);
      cornerHalfW.push(w);
    }
  }

  const startSample = evalSpineAtArcLength(guideCurve, lut, 0);
  const endSample = evalSpineAtArcLength(guideCurve, lut, totalLen);
  const startTheta = Math.atan2(startSample.tangent.y, startSample.tangent.x);
  const endTheta = Math.atan2(endSample.tangent.y, endSample.tangent.x);
  const smoothDelta = clamp(ampHintMm * 0.15, 0.8, 3.0);

  const evalFrame = (s: number): RegularizedSpineFrame => {
    // Smooth endpoint extension prevents squashing terminal calligraphic loops
    if (s < 0) {
      return {
        pos: addVec(startSample.pos, scaleVec(startSample.tangent, s)),
        tangent: startSample.tangent,
        normal: startSample.normal,
        theta: startTheta,
        kappaEff: 0,
      };
    }
    if (s > totalLen) {
      return {
        pos: addVec(endSample.pos, scaleVec(endSample.tangent, s - totalLen)),
        tangent: endSample.tangent,
        normal: endSample.normal,
        theta: endTheta,
        kappaEff: 0,
      };
    }

    if (isG0Polyline) {
      let segIdx = segLens.length - 1;
      for (let i = 0; i < segLens.length; i++) {
        if (s <= cumCornerS[i + 1] + 1e-9) {
          segIdx = i;
          break;
        }
      }
      const segLen = segLens[segIdx];
      const frac = segLen > 1e-9 ? clamp((s - cumCornerS[segIdx]) / segLen, 0, 1) : 0;
      const pos = lerpVec(pts[segIdx], pts[segIdx + 1], frac);

      let theta = segAngle[segIdx];
      let kappaEff = 0;
      for (let c = 1; c < pts.length - 1; c++) {
        const sc = cumCornerS[c];
        const wc = cornerHalfW[c];
        if (wc > 1e-6 && s >= sc - wc && s <= sc + wc) {
          const t = clamp((s - (sc - wc)) / (2 * wc), 0, 1);
          const h = t * t * (3 - 2 * t);
          theta = segAngle[c - 1] + cornerTurn[c] * h;
          kappaEff = (cornerTurn[c] / (2 * wc)) * 6 * t * (1 - t);
          break;
        }
      }
      const tangent = { x: Math.cos(theta), y: Math.sin(theta) };
      return {
        pos,
        tangent,
        normal: perpLeft(tangent),
        theta,
        kappaEff,
      };
    }

    const sample = evalSpineAtArcLength(guideCurve, lut, s);
    const kPrev = evalSpineAtArcLength(guideCurve, lut, Math.max(0, s - smoothDelta)).curvature;
    const kNext = evalSpineAtArcLength(
      guideCurve,
      lut,
      Math.min(totalLen, s + smoothDelta),
    ).curvature;
    const kappaEff = clamp((kPrev + sample.curvature + kNext) / 3, -2.0, 2.0);
    return {
      pos: sample.pos,
      tangent: sample.tangent,
      normal: sample.normal,
      theta: Math.atan2(sample.tangent.y, sample.tangent.x),
      kappaEff,
    };
  };

  return { pts, guideCurve, lut, totalLen, continuity, evalFrame };
}

function mapSpineOffsetPoint(
  frame: RegularizedSpineFrame,
  dRaw: number,
  thicknessScale: number,
  foldDamping: number,
): Vec2 {
  const d = dRaw * thicknessScale;
  const kappa = frame.kappaEff;
  let dEff = d;
  if (Math.abs(kappa) > 1e-6) {
    const r = kappa * d;
    if (r > 0) {
      // Inner/concave bend side: hyperbolic caustic limiter keeps Jacobian >= 0.28 > 0
      const rMax = 0.72;
      const dSafe = (rMax * Math.tanh(r / rMax)) / kappa;
      dEff = d * (1 - foldDamping) + dSafe * foldDamping;
    } else if (r < 0) {
      // Outer/convex bend side: gentle natural tension cap
      dEff = d / (1 + 0.12 * foldDamping * Math.min(4, -r));
    }
  }
  return addVec(frame.pos, scaleVec(frame.normal, dEff));
}

function mapCanonicalKnotsAlongSpine(
  knots: Array<{ s: number; d: number }>,
  model: RegularizedSpineModel,
  thicknessScale: number,
  foldDamping: number,
  fitTension = 0.94,
  fitCurl = 0.88,
): CubicBezier[] {
  if (knots.length < 2) return [];
  const frames: RegularizedSpineFrame[] = new Array(knots.length);
  for (let i = 0; i < knots.length; i++) {
    frames[i] = model.evalFrame(knots[i].s);
  }

  const rawWorld: Vec2[] = [mapSpineOffsetPoint(frames[0], knots[0].d, thicknessScale, foldDamping)];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    const fA = frames[i];
    const fB = frames[i + 1];
    const dTheta = Math.abs(wrapAngle(fB.theta - fA.theta));
    const ds = Math.abs(b.s - a.s);
    if (dTheta > 0.45 && ds > 2) {
      const subCount = dTheta > 0.95 ? 2 : 1;
      for (let m = 1; m <= subCount; m++) {
        const frac = m / (subCount + 1);
        const sMid = a.s + (b.s - a.s) * frac;
        const dMid = a.d + (b.d - a.d) * frac;
        rawWorld.push(
          mapSpineOffsetPoint(model.evalFrame(sMid), dMid, thicknessScale, foldDamping),
        );
      }
    }
    rawWorld.push(mapSpineOffsetPoint(fB, b.d, thicknessScale, foldDamping));
  }

  // Prune sub-0.15mm compressed micro-clusters inside tight bends while preserving endpoints
  const cleanWorld: Vec2[] = [rawWorld[0]];
  for (let i = 1; i < rawWorld.length - 1; i++) {
    if (distVec(rawWorld[i], cleanWorld[cleanWorld.length - 1]) >= 0.15) {
      cleanWorld.push(rawWorld[i]);
    }
  }
  const lastPt = rawWorld[rawWorld.length - 1];
  if (distVec(lastPt, cleanWorld[cleanWorld.length - 1]) > 1e-4) {
    cleanWorld.push(lastPt);
  }
  if (cleanWorld.length < 2) return [];
  return fitHobbySpline(cleanWorld, fitTension, fitCurl);
}

function generateCanonicalRibbonKnots(
  style: RibbonFoldStyle,
  spanLen: number,
  amp: number,
  density: number,
  rng: () => number,
): Array<Array<{ s: number; d: number }>> {
  const L = Math.max(12, spanLen);

  if (style === 'wave-line') {
    const steps = clamp(Math.round((L / 16) * density), 6, 36);
    const chain: Array<{ s: number; d: number }> = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const w =
        Math.sin(u * Math.PI * (2 + 2 * density)) * amp * (0.65 + 0.35 * Math.sin(u * Math.PI));
      chain.push({ s: u * L, d: w });
    }
    return [chain];
  }

  if (style === 'open-loops') {
    // Inspired by Gio's 094444151 / 094448525 alternating irregular airy oval loops
    const cadenceH = [1.25, 0.74, 1.34, 0.68, 1.14];
    const cadenceW = [1.16, 0.78, 1.28, 0.72, 1.1];
    const loopCount = clamp(Math.round((L / 34) * density), 2, 18);
    const stride = L / (loopCount + 0.8);
    const side0 = rng() < 0.5 ? 1 : -1;
    const cadenceOffset = Math.floor(rng() * cadenceH.length);

    const chain: Array<{ s: number; d: number }> = [];
    chain.push({ s: 0, d: 0 });
    chain.push({ s: stride * 0.35, d: -side0 * amp * (0.16 + 0.1 * rng()) });

    let lastSign = side0;
    for (let k = 0; k < loopCount; k++) {
      const sMid = ((k + 0.65) / (loopCount + 0.3)) * L;
      const flip = k === 0 || rng() < 0.82;
      const sgn = k === 0 ? side0 : flip ? -lastSign : lastSign;
      lastSign = sgn;

      const cIdx = (k + cadenceOffset) % cadenceH.length;
      const hMul = clamp(cadenceH[cIdx] * (0.82 + 0.34 * rng()), 0.52, 1.48);
      const wMul = clamp(cadenceW[cIdx] * (0.82 + 0.34 * rng()), 0.54, 1.44);
      const h = amp * hMul;
      const w = Math.min(stride * 0.48, Math.max(amp * 1.15, stride * 0.34)) * wMul;
      const leanS = (rng() - 0.5) * w * 0.32;
      const driftD = (rng() - 0.5) * amp * 0.24;

      chain.push({ s: sMid + w * 0.36 + leanS * 0.4, d: driftD + sgn * h * 0.44 });
      chain.push({ s: sMid + w * 0.24 + leanS, d: driftD + sgn * h * 1.08 });
      chain.push({ s: sMid - w * 0.36 + leanS * 0.5, d: driftD + sgn * h * 0.94 });
      chain.push({ s: sMid - w * 0.4, d: driftD + sgn * h * 0.16 });
      chain.push({ s: sMid + w * 0.54, d: driftD - sgn * h * 0.22 });

      if (k < loopCount - 1) {
        const sNextMid = ((k + 1.65) / (loopCount + 0.3)) * L;
        const archS = 0.5 * (sMid + w * 0.54 + sNextMid - w * 0.4);
        const archD = driftD * 0.4 - sgn * amp * (0.24 + 0.18 * rng());
        chain.push({ s: archS, d: archD });
      }
    }

    chain.push({ s: L * 0.95, d: -lastSign * amp * 0.28 });
    chain.push({ s: L, d: 0 });
    return [chain];
  }

  if (style === 'scribble-soil') {
    const motifCount = clamp(Math.round((L / 15) * density), 6, 20);
    const cellLen = L / motifCount;
    const chain: Array<{ s: number; d: number }> = [];
    const pushRel = (uRaw: number, alongMm: number, acrossMm: number) => {
      chain.push({ s: clamp(uRaw, 0, 1) * L + alongMm, d: acrossMm });
    };

    pushRel(0, -cellLen * 0.12, -amp * 0.15);
    pushRel(0.015, cellLen * 0.22, amp * 0.72);
    pushRel(0.01, -cellLen * 0.22, amp * 0.45);
    pushRel(0.025, 0, -amp * 0.58);

    const pattern = [0, 3, 2, 4, 3, 1, 0, 3, 3, 2, 0];
    for (let k = 0; k < motifCount; k++) {
      const uMid = (k + 0.5) / motifCount;
      const baseH = amp * (0.72 + 0.48 * rng());
      const baseDrift = (rng() - 0.5) * amp * 0.34;
      const w = cellLen * (0.78 + 0.36 * rng());
      const kind =
        Math.abs(uMid - 0.64) < 0.08
          ? 1
          : pattern[(k + Math.floor(rng() * 2)) % pattern.length];

      if (kind === 0) {
        pushRel(uMid, -w * 0.24, baseDrift + baseH * 0.88);
        pushRel(uMid, w * 0.46, baseDrift + baseH * 0.48);
        pushRel(uMid, w * 0.28, baseDrift - baseH * 0.78);
        pushRel(uMid, -w * 0.34, baseDrift - baseH * 0.45);
        pushRel(uMid, w * 0.42, baseDrift - baseH * 0.68);
      } else if (kind === 1) {
        const rx = w * 1.05;
        pushRel(uMid, rx * 0.78, baseDrift + baseH * 0.65);
        pushRel(uMid, -rx * 0.55, baseDrift + baseH * 0.92);
        pushRel(uMid, -rx * 0.82, baseDrift - baseH * 0.18);
        pushRel(uMid, -rx * 0.15, baseDrift - baseH * 0.96);
        pushRel(uMid, rx * 0.85, baseDrift - baseH * 0.62);
        pushRel(uMid, rx * 0.42, baseDrift + baseH * 0.36);
      } else if (kind === 2) {
        pushRel(uMid, -w * 0.22, baseDrift + baseH * 0.92);
        pushRel(uMid, w * 0.12, baseDrift - baseH * 0.22);
        pushRel(uMid, -w * 0.2, baseDrift - baseH * 0.94);
        pushRel(uMid, w * 0.34, baseDrift - baseH * 0.55);
        pushRel(uMid, w * 0.26, baseDrift + baseH * 0.42);
      } else if (kind === 3) {
        pushRel(uMid, w * 0.28, baseDrift + baseH * 0.95);
        pushRel(uMid, -w * 0.26, baseDrift + baseH * 0.78);
        pushRel(uMid, -w * 0.32, baseDrift - baseH * 0.52);
        pushRel(uMid, w * 0.32, baseDrift - baseH * 0.84);
      } else {
        pushRel(uMid, -w * 0.2, baseDrift + baseH * 0.76);
        pushRel(uMid, w * 0.18, baseDrift + baseH * 0.45);
        pushRel(uMid, w * 0.44, baseDrift - baseH * 0.66);
      }
    }

    pushRel(0.98, cellLen * 0.12, amp * 0.62);
    pushRel(1.0, cellLen * 0.16, -amp * 0.82);
    return [chain];
  }

  // 'root-tangle'
  const passes = 2;
  const chains: Array<Array<{ s: number; d: number }>> = [];
  for (let p = 0; p < passes; p++) {
    const loops = clamp(Math.round((L / 46) * density), 3, 6);
    const cellLen = L / loops;
    const chain: Array<{ s: number; d: number }> = [];
    const vShift = (p === 0 ? -0.18 : 0.16) * amp;

    chain.push({ s: 0.02 * L, d: vShift + (p === 0 ? amp * 0.35 : -amp * 0.3) });
    for (let k = 0; k < loops; k++) {
      const sMid = ((k + 0.5) / loops) * L;
      const rLat = amp * (0.76 + 0.36 * rng());
      const rLong = cellLen * (0.42 + 0.18 * rng());
      const topSide = (k + p) % 2 === 0 ? 1 : -1;
      chain.push({ s: sMid - rLong * 0.3, d: vShift + topSide * rLat });
      chain.push({ s: sMid + rLong * 0.58, d: vShift + topSide * rLat * 0.58 });
      chain.push({ s: sMid + rLong * 0.16, d: vShift - topSide * rLat * 0.88 });
      chain.push({ s: sMid - rLong * 0.38, d: vShift - topSide * rLat * 0.4 });
      chain.push({ s: sMid + rLong * 0.56, d: vShift + topSide * rLat * 0.2 });
    }
    chain.push({ s: 0.98 * L, d: vShift + (p === 0 ? -amp * 0.28 : amp * 0.45) });
    chains.push(chain);
  }
  return chains;
}

export function deformRibbonAlongSpine(
  spinePtsMm: Vec2[],
  opts: DeformRibbonOptions,
): CubicBezier[][] {
  const amp = clamp(opts.amplitudeMm, 1.5, 56);
  const density = clamp(opts.density, 0.3, 2.0);
  const continuity: Continuity = opts.continuity ?? 'G2';
  const thicknessScale = clamp(opts.thicknessScale ?? 1.0, 0.25, 3.0);
  const foldDamping = clamp(opts.foldDamping ?? 0.85, 0, 1);

  const model = buildRegularizedSpineModel(spinePtsMm, continuity, amp * thicknessScale);
  if (!model) return [];

  const rng = mulberry32(hashSeed(opts.seed));
  const canonicalChains = generateCanonicalRibbonKnots(opts.style, model.totalLen, amp, density, rng);
  const fitTension = opts.style === 'wave-line' ? 0.95 : 0.94;
  const fitCurl = opts.style === 'root-tangle' || opts.style === 'wave-line' ? 0.9 : 0.88;

  const out: CubicBezier[][] = [];
  for (let i = 0; i < canonicalChains.length; i++) {
    const fitted = mapCanonicalKnotsAlongSpine(
      canonicalChains[i],
      model,
      thicknessScale,
      foldDamping,
      fitTension,
      fitCurl,
    );
    if (fitted.length > 0) out.push(fitted);
  }
  return out;
}

export function deformCubicChainsAlongSpine(
  localChains: CubicBezier[][],
  spinePtsMm: Vec2[],
  opts?: DeformCubicChainsOptions,
): CubicBezier[][] {
  if (localChains.length === 0) return [];
  const continuity: Continuity = opts?.continuity ?? 'G2';
  const thicknessScale = clamp(opts?.thicknessScale ?? 1.0, 0.25, 3.0);
  const foldDamping = clamp(opts?.foldDamping ?? 0.85, 0, 1);

  const box = fastControlAabb(opts?.wholeObject ?? localChains);
  const localSpanX = Math.max(4, box.maxX - box.minX);
  const ampHint = opts?.amplitudeHintMm ?? Math.max(4, 0.5 * (box.maxY - box.minY));

  const model = buildRegularizedSpineModel(spinePtsMm, continuity, ampHint * thicknessScale);
  if (!model) return [];

  const L = model.totalLen;
  const out: CubicBezier[][] = [];

  for (let c = 0; c < localChains.length; c++) {
    const chain = localChains[c];
    if (chain.length === 0) continue;
    const cLut = buildSpineArcLut(chain, 16);
    const cLen = cLut.totalLen;
    if (!Number.isFinite(cLen) || cLen <= 1e-6) continue;

    const step = clamp(Math.max(localSpanX, cLen) / 48, 1.5, 5.0);
    const sampleCount = clamp(Math.ceil(cLen / step), 4, 240);
    const knots: Array<{ s: number; d: number }> = [];

    for (let i = 0; i <= sampleCount; i++) {
      const targetS = (i / sampleCount) * cLen;
      const sample = evalSpineAtArcLength(chain, cLut, targetS);
      const s = ((sample.pos.x - box.minX) / localSpanX) * L;
      const d = sample.pos.y;
      knots.push({ s, d });
    }

    const deformed = mapCanonicalKnotsAlongSpine(knots, model, thicknessScale, foldDamping, 0.94, 0.88);
    if (deformed.length > 0) out.push(deformed);
  }

  return out;
}

function buildSolvedRibbonSpine(
  controlPointsMm: Vec2[],
  continuity: Continuity,
  foldStyle: RibbonFoldStyle,
  isCustomSpine: boolean,
  showGuide: boolean,
  amplitudeMm?: number,
): SolvedRibbonSpine | undefined {
  if (controlPointsMm.length < 2) return undefined;
  const pts = controlPointsMm.map((p) => ({ x: p.x, y: p.y }));
  const guideCurve = buildRibbonSpineCurve(pts, continuity);
  if (guideCurve.length === 0) return undefined;

  const insertMidpointsMm: Vec2[] = [];
  let segCursor = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    if (distVec(pts[i], pts[i + 1]) > 1e-4 && segCursor < guideCurve.length) {
      insertMidpointsMm.push(evalCubic(guideCurve[segCursor], 0.5));
      segCursor++;
    } else {
      insertMidpointsMm.push(lerpVec(pts[i], pts[i + 1], 0.5));
    }
  }

  return {
    controlPointsMm: pts,
    insertMidpointsMm,
    guideCurve,
    arcLengthMm: spineArcLength(guideCurve),
    continuity,
    foldStyle,
    isCustomSpine,
    showGuide,
    amplitudeMm,
  };
}

function buildGroundRibbonResult(
  g: ZoneWorldGeom,
  sheet: SheetSpec,
  seed: string | number,
): { spines: CubicBezier[][]; ribbonSpine?: SolvedRibbonSpine } {
  const spec = g.zone.groundRibbon;
  if (!g.zone.enabled || !spec || !spec.enabled || spec.style === 'none') return { spines: [] };
  const effectiveStyle: RibbonFoldStyle = spec.ribbonFoldStyle ?? spec.style;

  const amp = clamp(spec.amplitudeMm, 1.5, 56);
  const density = clamp(spec.density, 0.3, 2.0);
  const continuity: Continuity = spec.spineContinuity ?? 'G2';
  const thicknessScale = clamp(spec.ribbonThicknessScale ?? 1.0, 0.25, 3.0);
  const foldDamping = clamp(spec.foldDamping ?? 0.85, 0, 1);

  const hasCustomSpine = Boolean(spec.spineControlPoints && spec.spineControlPoints.length >= 2);
  const defaultMid = g.zone.shape === 'arc-curve' ? g.arcApex : lerpVec(g.p0, g.p1, 0.5);
  const spinePtsMm = hasCustomSpine
    ? spec.spineControlPoints!.map((pt) => zoneNormToWorldMm(pt, sheet))
    : [{ ...g.p0 }, { ...defaultMid }, { ...g.p1 }];
  const showGuide = spec.showSpineGuide ?? hasCustomSpine;
  const ribbonSpine = buildSolvedRibbonSpine(
    spinePtsMm,
    continuity,
    effectiveStyle,
    hasCustomSpine,
    showGuide,
    amp * thicknessScale,
  );

  // Use the Frenet ribbon-on-spine engine whenever a custom spine, 'open-loops', or custom thicknessScale is active
  if (
    hasCustomSpine ||
    effectiveStyle === 'open-loops' ||
    Math.abs(thicknessScale - 1.0) >= 1e-6
  ) {
    const spines = deformRibbonAlongSpine(spinePtsMm, {
      style: effectiveStyle,
      amplitudeMm: amp,
      density,
      seed: `${seed}|ribbon:${g.zone.seedId ?? g.zone.id}`,
      continuity,
      thicknessScale,
      foldDamping,
    });
    return { spines, ribbonSpine };
  }

  // Legacy straight/arc path — 100% bit-identical for all existing Gio presets!
  const rng = mulberry32(hashSeed(`${seed}|ribbon:${g.zone.seedId ?? g.zone.id}`));
  const spanLen = Math.max(12, distVec(g.p0, g.p1));
  const carrierAt = (u: number): { pos: Vec2; tan: Vec2; nrm: Vec2 } => {
    if (g.zone.shape === 'arc-curve') {
      const pos = evalQuadBezier(g.p0, g.arcCtrl, g.p1, u);
      const tan = evalQuadBezierTangent(g.p0, g.arcCtrl, g.p1, u);
      return { pos, tan, nrm: perpLeft(tan) };
    }
    return { pos: lerpVec(g.p0, g.p1, u), tan: g.ux, nrm: g.uy };
  };

  if (effectiveStyle === 'wave-line') {
    const steps = clamp(Math.round((spanLen / 16) * density), 6, 36);
    const pts: Vec2[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const c = carrierAt(u);
      const w = Math.sin(u * Math.PI * (2 + 2 * density)) * amp * (0.65 + 0.35 * Math.sin(u * Math.PI));
      pts.push(addVec(c.pos, scaleVec(c.nrm, w)));
    }
    return { spines: [fitHobbySpline(pts, 0.95, 0.9)], ribbonSpine };
  }

  if (effectiveStyle === 'scribble-soil') {
    // Authentic continuous cursive looping soil ribbon (094415976 bottom):
    // chains varied irregular cursive 'e'/'o' loops, broad reclining overlapping ovals,
    // figure-8 dips, upright cursive curls, and breathing arches (zero mechanical sine wave!)
    const motifCount = clamp(Math.round((spanLen / 15) * density), 6, 20);
    const cellLen = spanLen / motifCount;
    const pts: Vec2[] = [];

    const pushRel = (uRaw: number, alongMm: number, acrossMm: number) => {
      const c = carrierAt(clamp(uRaw, 0, 1));
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, alongMm), scaleVec(c.nrm, acrossMm))));
    };

    // Expressive initial small open loop on the left margin
    pushRel(0, -cellLen * 0.12, -amp * 0.15);
    pushRel(0.015, cellLen * 0.22, amp * 0.72);
    pushRel(0.01, -cellLen * 0.22, amp * 0.45);
    pushRel(0.025, 0, -amp * 0.58);

    // Varied cursive motif vocabulary (0=reclining oval, 1=broad overlapping horizontal ring,
    // 2=figure-8 S-curl, 3=upright cursive 'e' loop, 4=airy humped wave pause)
    const pattern = [0, 3, 2, 4, 3, 1, 0, 3, 3, 2, 0];

    for (let k = 0; k < motifCount; k++) {
      const uMid = (k + 0.5) / motifCount;
      const baseH = amp * (0.72 + 0.48 * rng());
      const baseDrift = (rng() - 0.5) * amp * 0.34;
      const w = cellLen * (0.78 + 0.36 * rng());
      // Place a signature wide overlapping horizontal oval right around u ≈ 0.65 (root anchor zone!)
      const kind =
        Math.abs(uMid - 0.64) < 0.08
          ? 1
          : pattern[(k + Math.floor(rng() * 2)) % pattern.length];

      if (kind === 0) {
        // Reclining cursive 'o'/'e' loop leaning gracefully along the soil baseline
        pushRel(uMid, -w * 0.24, baseDrift + baseH * 0.88);
        pushRel(uMid, w * 0.46, baseDrift + baseH * 0.48);
        pushRel(uMid, w * 0.28, baseDrift - baseH * 0.78);
        pushRel(uMid, -w * 0.34, baseDrift - baseH * 0.45);
        pushRel(uMid, w * 0.42, baseDrift - baseH * 0.68);
      } else if (kind === 1) {
        // Broad overlapping horizontal soil ring (like under the root in 094415976!)
        const rx = w * 1.05;
        pushRel(uMid, rx * 0.78, baseDrift + baseH * 0.65);
        pushRel(uMid, -rx * 0.55, baseDrift + baseH * 0.92);
        pushRel(uMid, -rx * 0.82, baseDrift - baseH * 0.18);
        pushRel(uMid, -rx * 0.15, baseDrift - baseH * 0.96);
        pushRel(uMid, rx * 0.85, baseDrift - baseH * 0.62);
        pushRel(uMid, rx * 0.42, baseDrift + baseH * 0.36);
      } else if (kind === 2) {
        // Figure-8 / double dip cursive S-bend
        pushRel(uMid, -w * 0.22, baseDrift + baseH * 0.92);
        pushRel(uMid, w * 0.12, baseDrift - baseH * 0.22);
        pushRel(uMid, -w * 0.2, baseDrift - baseH * 0.94);
        pushRel(uMid, w * 0.34, baseDrift - baseH * 0.55);
        pushRel(uMid, w * 0.26, baseDrift + baseH * 0.42);
      } else if (kind === 3) {
        // Lively upright cursive 'e'/'l' loop
        pushRel(uMid, w * 0.28, baseDrift + baseH * 0.95);
        pushRel(uMid, -w * 0.26, baseDrift + baseH * 0.78);
        pushRel(uMid, -w * 0.32, baseDrift - baseH * 0.52);
        pushRel(uMid, w * 0.32, baseDrift - baseH * 0.84);
      } else {
        // Breathing scalloped arch (cadence relief between denser curls)
        pushRel(uMid, -w * 0.2, baseDrift + baseH * 0.76);
        pushRel(uMid, w * 0.18, baseDrift + baseH * 0.45);
        pushRel(uMid, w * 0.44, baseDrift - baseH * 0.66);
      }
    }

    // Soft downward trailing pen hook on the right margin (094415976 bottom-right)
    pushRel(0.98, cellLen * 0.12, amp * 0.62);
    pushRel(1.0, cellLen * 0.16, -amp * 0.82);

    return { spines: [fitHobbySpline(pts, 0.94, 0.88)], ribbonSpine };
  }

  // 'root-tangle': big airy interlocking cursive loops rising into graceful crests (094448525 lower half)
  const passes = 2;
  const spines: CubicBezier[][] = [];
  for (let p = 0; p < passes; p++) {
    const loops = clamp(Math.round((spanLen / 46) * density), 3, 6);
    const cellLen = spanLen / loops;
    const pts: Vec2[] = [];
    const vShift = (p === 0 ? -0.18 : 0.16) * amp;

    const c0 = carrierAt(0.02);
    pts.push(addVec(c0.pos, scaleVec(c0.nrm, vShift + (p === 0 ? amp * 0.35 : -amp * 0.3))));

    for (let k = 0; k < loops; k++) {
      const uMid = (k + 0.5) / loops;
      const c = carrierAt(uMid);
      const rLat = amp * (0.76 + 0.36 * rng());
      const rLong = cellLen * (0.42 + 0.18 * rng());
      const topSide = (k + p) % 2 === 0 ? 1 : -1;

      // Wide sweeping airy oval loop curving gracefully across the root zone
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, -rLong * 0.3), scaleVec(c.nrm, vShift + topSide * rLat))));
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, rLong * 0.58), scaleVec(c.nrm, vShift + topSide * rLat * 0.58))));
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, rLong * 0.16), scaleVec(c.nrm, vShift - topSide * rLat * 0.88))));
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, -rLong * 0.38), scaleVec(c.nrm, vShift - topSide * rLat * 0.4))));
      pts.push(addVec(c.pos, addVec(scaleVec(c.tan, rLong * 0.56), scaleVec(c.nrm, vShift + topSide * rLat * 0.2))));
    }

    const cEnd = carrierAt(0.98);
    pts.push(addVec(cEnd.pos, scaleVec(cEnd.nrm, vShift + (p === 0 ? -amp * 0.28 : amp * 0.45))));
    spines.push(fitHobbySpline(pts, 0.94, 0.9));
  }
  return { spines, ribbonSpine };
}

// ============================================================================
// Step 2: Spatial Field Axis Sampling, TypeMix & 256-Entry LRU Prototype Cache
// ============================================================================

function sampleAxisU(
  axis: SpatialFieldAxis,
  posMm: Vec2,
  sheet: SheetSpec,
  zoneU: number,
  globalIndex: number,
  totalCount: number,
  axisAngleDeg?: number,
): number {
  const nx = sheet.widthMm > EPS ? posMm.x / sheet.widthMm : 0.5;
  const ny = sheet.heightMm > EPS ? posMm.y / sheet.heightMm : 0.5;

  if (axis === 'along-zone') return clamp(zoneU, 0, 1);
  if (axis === 'index') return totalCount <= 1 ? 0.5 : clamp(globalIndex / (totalCount - 1), 0, 1);
  if (axis === 'radial') {
    const cx = sheet.widthMm * 0.5;
    const cy = sheet.heightMm * 0.5;
    const maxR = Math.max(1, 0.5 * Math.hypot(sheet.widthMm, sheet.heightMm));
    return clamp(Math.hypot(posMm.x - cx, posMm.y - cy) / maxR, 0, 1);
  }
  if (axisAngleDeg && Math.abs(axisAngleDeg) > 1e-4) {
    const rad = (axis === 'y' ? axisAngleDeg + 90 : axisAngleDeg) * DEG_TO_RAD;
    const proj = (nx - 0.5) * Math.cos(rad) + (ny - 0.5) * Math.sin(rad);
    return clamp(0.5 + proj, 0, 1);
  }
  return axis === 'x' ? clamp(nx, 0, 1) : clamp(ny, 0, 1);
}

function pickTypeMixEntry(
  typeMix: TypeMixRule,
  zone: SpawnZone,
  posMm: Vec2,
  sheet: SheetSpec,
  zoneU: number,
  globalIndex: number,
  totalCount: number,
  rng: () => number,
): { archetypeId: ArchetypeId; inkColor: string } {
  // Single-object zones ALWAYS honor their assigned archetype regardless of scene typeMix.mode
  if (zone.isSingleObject && zone.assignedArchetypes && zone.assignedArchetypes.length > 0) {
    const first = zone.assignedArchetypes[0];
    return {
      archetypeId: first.archetypeId,
      inkColor: first.inkColor ?? MONO_BLACK,
    };
  }

  const pickWeighted = (entries: TypeMixEntry[]): TypeMixEntry | null => {
    const positive = entries.filter((e) => e.weight > 0);
    const list = positive.length > 0 ? positive : entries;
    if (list.length === 0) return null;
    let sum = 0;
    for (let i = 0; i < list.length; i++) sum += Math.max(0.001, list[i].weight);
    let pick = rng() * sum;
    for (let i = 0; i < list.length; i++) {
      pick -= Math.max(0.001, list[i].weight);
      if (pick <= 0) return list[i];
    }
    return list[list.length - 1];
  };

  // La scelta fatta sull'area vince sempre sul mix della scena, che resta per chi non ha scelto.
  const own =
    zone.assignedArchetypes && zone.assignedArchetypes.length > 0 ? zone.assignedArchetypes : null;

  if (typeMix.mode === 'single' && !own) {
    const found = typeMix.entries.find((e) => e.archetypeId === typeMix.singleArchetypeId);
    return {
      archetypeId: typeMix.singleArchetypeId,
      inkColor: found?.inkColor ?? MONO_BLACK,
    };
  }

  if (typeMix.mode === 'zone-assigned' || typeMix.mode === 'single') {
    const chosen = pickWeighted(own ?? typeMix.entries);
    return chosen
      ? { archetypeId: chosen.archetypeId, inkColor: chosen.inkColor ?? MONO_BLACK }
      : { archetypeId: typeMix.singleArchetypeId, inkColor: MONO_BLACK };
  }

  const entries = own ?? typeMix.entries;
  const positive = entries.filter((e) => e.weight > 0);
  const list = positive.length > 0 ? positive : entries;
  if (list.length === 0) {
    return { archetypeId: typeMix.singleArchetypeId, inkColor: MONO_BLACK };
  }

  if (typeMix.mode === 'cycle') {
    const entry = list[globalIndex % list.length];
    return { archetypeId: entry.archetypeId, inkColor: entry.inkColor ?? MONO_BLACK };
  }

  if (typeMix.mode === 'spatial-gradient') {
    const axis = typeMix.gradientAxis ?? 'x';
    const rawU = sampleAxisU(axis, posMm, sheet, zoneU, globalIndex, totalCount);
    const blend = clamp(typeMix.gradientBlend ?? 0, 0, 1);
    const u = clamp(rawU + (rng() - 0.5) * blend * 0.45, 0, 0.999999);
    let totalW = 0;
    for (let i = 0; i < list.length; i++) totalW += Math.max(0.001, list[i].weight);
    let acc = 0;
    for (let i = 0; i < list.length; i++) {
      acc += Math.max(0.001, list[i].weight) / totalW;
      if (u <= acc) {
        return { archetypeId: list[i].archetypeId, inkColor: list[i].inkColor ?? MONO_BLACK };
      }
    }
    const last = list[list.length - 1];
    return { archetypeId: last.archetypeId, inkColor: last.inkColor ?? MONO_BLACK };
  }

  // 'weighted-random'
  const chosen = pickWeighted(list)!;
  return { archetypeId: chosen.archetypeId, inkColor: chosen.inkColor ?? MONO_BLACK };
}

// Bounded 256-entry LRU cache for immutable local-frame archetype geometry + local bounds
interface CachedPrototypeEntry {
  parts: LocalPartGeometry[];
  boundsCache: Map<string, ComputedPartBounds>;
}
const PROTOTYPE_CACHE_MAX = 256;
const prototypeCache = new Map<string, CachedPrototypeEntry>();

function getCachedPrototype(
  archetype: ElementArchetype,
  input: ArchetypeBuildInput,
): CachedPrototypeEntry {
  const reachKey = Math.round(input.reachMm * 2);
  const key = `${archetype.id}|${input.seed}|${Math.round(input.scale * 200)}|${Math.round(input.aspectRatio * 200)}|${input.loopCount}|${Math.round(input.flexibility * 100)}|${reachKey}|${archetype.paramSignature ?? ''}`;
  const cached = prototypeCache.get(key);
  if (cached) {
    prototypeCache.delete(key);
    prototypeCache.set(key, cached);
    return cached;
  }
  const built =
    archetype.grammarSource && !archetype.buildLocalParts
      ? buildLocalPartsFromGrammar(archetype.grammarSource, input)
      : archetype.buildLocalParts(input);

  const entry: CachedPrototypeEntry = {
    parts: built,
    boundsCache: new Map(),
  };
  prototypeCache.set(key, entry);
  if (prototypeCache.size > PROTOTYPE_CACHE_MAX) {
    const oldestKey = prototypeCache.keys().next().value;
    if (oldestKey !== undefined) prototypeCache.delete(oldestKey);
  }
  return entry;
}

function getCachedLocalBounds(
  entry: CachedPrototypeEntry,
  lg: LocalPartGeometry,
  kind: BoundsKind,
  paddingMm: number,
): ComputedPartBounds {
  const align = lg.obbAlign ?? 'local-frame';
  const bKey = `${lg.partId}|${kind}|${Math.round(paddingMm * 100)}|${align}`;
  const hit = entry.boundsCache.get(bKey);
  if (hit) return hit;
  const computed = computePartBounds(lg.spines, kind, paddingMm, align);
  entry.boundsCache.set(bKey, computed);
  return computed;
}

// ============================================================================
// Step 3–5 Helpers: World Transforms, Segment Crossings & Budgeted Collision Pass
// ============================================================================

function transformSpinesSE2(
  spines: CubicBezier[][],
  pos: Vec2,
  angleRad: number,
  semiShear = 0,
): CubicBezier[][] {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const xf = (p: Vec2): Vec2 => {
    const sy = semiShear !== 0 ? p.y + p.x * semiShear : p.y;
    return {
      x: pos.x + p.x * c - sy * s,
      y: pos.y + p.x * s + sy * c,
    };
  };
  return spines.map((chain) =>
    chain.map((seg) => ({
      p0: xf(seg.p0),
      p1: xf(seg.p1),
      p2: xf(seg.p2),
      p3: xf(seg.p3),
    })),
  );
}

function segmentIntersection2D(a0: Vec2, a1: Vec2, b0: Vec2, b1: Vec2): Vec2 | null {
  const rX = a1.x - a0.x;
  const rY = a1.y - a0.y;
  const sX = b1.x - b0.x;
  const sY = b1.y - b0.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const qpx = b0.x - a0.x;
  const qpy = b0.y - a0.y;
  const t = (qpx * sY - qpy * sX) / denom;
  const u = (qpx * rY - qpy * rX) / denom;
  if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) {
    return { x: a0.x + t * rX, y: a0.y + t * rY };
  }
  return null;
}

function sampleConnectorPolyline(spines: CubicBezier[][], targetSamples = 10): {
  pts: Vec2[];
  aabb: Aabb2D;
} {
  const pts: Vec2[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const flatSegs: CubicBezier[] = [];
  for (let i = 0; i < spines.length; i++) {
    for (let j = 0; j < spines[i].length; j++) flatSegs.push(spines[i][j]);
  }
  if (flatSegs.length === 0) {
    return { pts, aabb: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  }

  const nSeg = flatSegs.length;
  const steps = Math.max(2, targetSamples);
  for (let i = 0; i <= steps; i++) {
    const globalU = (i / steps) * nSeg;
    const segIdx = Math.min(nSeg - 1, Math.floor(globalU));
    const localT = clamp(globalU - segIdx, 0, 1);
    const p = evalCubic(flatSegs[segIdx], localT);
    pts.push(p);
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return { pts, aabb: { minX, minY, maxX, maxY } };
}

// ============================================================================
// Main Five-Step Fast Solver: solveScenePopulation
// ============================================================================

interface WorkingPart {
  blueprint: PartBlueprint;
  rigidity: RigidityProfile;
  localGeom?: LocalPartGeometry;
  localBounds?: ComputedPartBounds;
  worldBounds?: ComputedPartBounds;
}

interface WorkingElement {
  instanceId: string;
  zoneId: string;
  zoneGeom: ZoneWorldGeom;
  slotIndex: number;
  zoneU: number;
  globalIndex: number;
  archetype: ElementArchetype;
  elemSeed: number;
  anchorPos: Vec2;
  launchAngleRad: number;
  restHeadPos: Vec2;
  headPos: Vec2;
  restHeadAngleRad: number;
  headAngleRad: number;
  scale: number;
  reachMm: number;
  aspectRatio: number;
  loopCount: number;
  locked: boolean;
  suspendRepulsion: boolean;
  hasManualOverride: boolean;
  /** Messo a mano: la mano vince su area, stelo e vicini; la fermano solo i margini. */
  placed: boolean;
  stoppedBy?: 'margine';
  seedKey: string;
  /** Da dove riparte l'assestamento: il riposo, o dove si era fermato (`settled`). */
  startHeadPos: Vec2;
  headTurnRad: number;
  /** Punti della spina propria, nel riferimento della testa. */
  localSpinePts?: Vec2[];
  inkColor: string;
  evaluatedFields: Record<SpatialFieldTarget, number>;
  invMass: number;
  rotCompliance: number;
  slideOnZone: boolean;
  parts: WorkingPart[];
}

interface ColliderSlot {
  elemIdx: number;
  partIdx: number;
  wp: WorkingPart;
  bounds: ComputedPartBounds;
  budget: number;
}

interface ActivePairOverlap {
  colA: number;
  colB: number;
  elemA: number;
  partIdxA: number;
  elemB: number;
  partIdxB: number;
  ov: BoundsOverlapResult;
  exceedsBudget: boolean;
}

function resolveEffectiveBudget(
  rigidity: RigidityProfile,
  maxAllowedRigidOverlaps: number,
): number {
  if (rigidity.overlapRule === 'forbid') return 0;
  if (rigidity.overlapRule === 'allow') return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(rigidity.maxOverlaps, maxAllowedRigidOverlaps));
}

function updateElementWorldBounds(el: WorkingElement): void {
  for (let p = 0; p < el.parts.length; p++) {
    const wp = el.parts[p];
    if (wp.blueprint.role === 'connector' || !wp.localBounds) continue;
    const isAnchoredRoot = wp.blueprint.role === 'anchor-root';
    const pos = isAnchoredRoot ? el.anchorPos : el.headPos;
    const ang = isAnchoredRoot ? el.launchAngleRad : el.headAngleRad;
    if (wp.worldBounds) {
      updateBoundsSE2InPlace(wp.worldBounds, wp.localBounds, pos, ang);
    } else {
      wp.worldBounds = transformBoundsSE2(wp.localBounds, pos, ang, {
        partId: wp.blueprint.id,
        role: wp.blueprint.role,
        rigidity: wp.rigidity.rigidity,
        overlapRule: wp.rigidity.overlapRule,
      });
    }
  }
}

function buildColliderSlots(
  working: WorkingElement[],
  maxAllowedRigidOverlaps: number,
): ColliderSlot[] {
  const slots: ColliderSlot[] = [];
  for (let i = 0; i < working.length; i++) {
    const el = working[i];
    for (let p = 0; p < el.parts.length; p++) {
      const wp = el.parts[p];
      if (
        wp.blueprint.role === 'connector' ||
        wp.rigidity.overlapRule === 'allow' ||
        wp.rigidity.boundsKind === 'none' ||
        !wp.worldBounds
      ) {
        continue;
      }
      slots.push({
        elemIdx: i,
        partIdx: p,
        wp,
        bounds: wp.worldBounds,
        budget: resolveEffectiveBudget(wp.rigidity, maxAllowedRigidOverlaps),
      });
    }
  }
  return slots;
}

function collectBudgetedOverlapsFast(
  working: WorkingElement[],
  colliders: ColliderSlot[],
  perColPairs: number[][],
  respectSuspend: boolean,
): ActivePairOverlap[] {
  const nCol = colliders.length;
  for (let c = 0; c < nCol; c++) {
    perColPairs[c].length = 0;
    const b = colliders[c].bounds;
    b.overlapCount = 0;
    b.collided = false;
    b.exceedsBudget = false;
  }

  const pairs: ActivePairOverlap[] = [];

  for (let i = 0; i < nCol; i++) {
    const cA = colliders[i];
    const eA = working[cA.elemIdx];
    if (respectSuspend && eA.suspendRepulsion) continue;
    const aabbA = cA.bounds.aabb;

    for (let j = i + 1; j < nCol; j++) {
      const cB = colliders[j];
      if (cA.elemIdx === cB.elemIdx) continue;
      const eB = working[cB.elemIdx];
      if (respectSuspend && eB.suspendRepulsion) continue;
      if (!aabbIntersects(aabbA, cB.bounds.aabb)) continue;

      const ov = computeBoundsOverlap(cA.bounds, cB.bounds);
      if (!ov.overlapping || ov.depthMm <= 1e-6) continue;

      const idx = pairs.length;
      pairs.push({
        colA: i,
        colB: j,
        elemA: cA.elemIdx,
        partIdxA: cA.partIdx,
        elemB: cB.elemIdx,
        partIdxB: cB.partIdx,
        ov,
        exceedsBudget: false,
      });
      perColPairs[i].push(idx);
      perColPairs[j].push(idx);
    }
  }

  // Budget rule (#95 §3): shallowest < B_i tolerated; >= B_i exceed budget & trigger repulsion
  for (let c = 0; c < nCol; c++) {
    const list = perColPairs[c];
    const count = list.length;
    if (count === 0) continue;
    const col = colliders[c];
    const budget = col.budget;
    col.bounds.overlapCount = count;
    col.bounds.collided = true;
    col.bounds.exceedsBudget = count > budget;

    if (count > budget) {
      if (budget > 0 && count > 1) {
        list.sort((aIdx, bIdx) => pairs[aIdx].ov.depthMm - pairs[bIdx].ov.depthMm);
      }
      for (let rank = budget; rank < count; rank++) {
        pairs[list[rank]].exceedsBudget = true;
      }
    }
  }

  return pairs;
}

function getElementHeadUnionAabb(el: WorkingElement): Aabb2D | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (let p = 0; p < el.parts.length; p++) {
    const wp = el.parts[p];
    if (wp.blueprint.role === 'connector' || wp.blueprint.role === 'anchor-root') continue;
    if (!wp.worldBounds) continue;
    found = true;
    const b = wp.worldBounds.aabb;
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return found ? { minX, minY, maxX, maxY } : null;
}

function enforceElementConstraints(
  el: WorkingElement,
  stemElasticity: number,
  respectMargins: boolean,
  marginRectMm: Aabb2D,
): void {
  if (el.locked || el.invMass <= 0) return;

  if (el.slideOnZone) {
    el.headPos = projectPointOntoZone(el.headPos, el.zoneGeom);
  }

  if (el.reachMm > 1) {
    const dx = el.headPos.x - el.anchorPos.x;
    const dy = el.headPos.y - el.anchorPos.y;
    const dist = Math.hypot(dx, dy);
    const minL = Math.max(4, 0.25 * el.reachMm);
    const maxL = el.reachMm * (1.15 + 1.85 * stemElasticity);
    if (dist < minL) {
      const ux = dist > 1e-6 ? dx / dist : Math.cos(el.restHeadAngleRad);
      const uy = dist > 1e-6 ? dy / dist : Math.sin(el.restHeadAngleRad);
      el.headPos.x = el.anchorPos.x + ux * minL;
      el.headPos.y = el.anchorPos.y + uy * minL;
    } else if (dist > maxL) {
      const s = maxL / dist;
      el.headPos.x = el.anchorPos.x + dx * s;
      el.headPos.y = el.anchorPos.y + dy * s;
    }
  }

  if (respectMargins) clampHeadToMargins(el, marginRectMm);
}

/**
 * Riporta la testa dentro i margini. Se è più grande dello spazio la centra,
 * tranne quando è stata messa a mano (`keepOversized`): lì decide la mano.
 */
function clampHeadToMargins(
  el: WorkingElement,
  marginRectMm: Aabb2D,
  keepOversized = false,
): boolean {
  updateElementWorldBounds(el);
  const aabb = getElementHeadUnionAabb(el);
  if (!aabb) return false;
  const shift = (lo: number, hi: number, min: number, max: number): number => {
    if (hi - lo > max - min) return keepOversized ? 0 : 0.5 * (min + max) - 0.5 * (lo + hi);
    if (lo < min) return min - lo;
    if (hi > max) return max - hi;
    return 0;
  };
  const dx = shift(aabb.minX, aabb.maxX, marginRectMm.minX, marginRectMm.maxX);
  const dy = shift(aabb.minY, aabb.maxY, marginRectMm.minY, marginRectMm.maxY);
  if (dx === 0 && dy === 0) return false;
  el.headPos.x += dx;
  el.headPos.y += dy;
  return true;
}

/** La testa si orienta in parte lungo la corda dello stelo. */
function compliantHeadAngle(
  anchor: Vec2,
  head: Vec2,
  restAngleRad: number,
  reachMm: number,
  compliance: number,
): number | null {
  if (reachMm <= 1 || compliance <= 0) return null;
  const dx = head.x - anchor.x;
  const dy = head.y - anchor.y;
  if (dx * dx + dy * dy <= 4) return null;
  const maxDelta = 35 * DEG_TO_RAD;
  return (
    restAngleRad +
    clamp(wrapAngle(Math.atan2(dy, dx) - restAngleRad) * compliance, -maxDelta, maxDelta)
  );
}

function applyHeadingCompliance(el: WorkingElement): void {
  const angle = compliantHeadAngle(
    el.anchorPos,
    el.headPos,
    el.restHeadAngleRad,
    el.reachMm,
    el.rotCompliance,
  );
  if (angle !== null) el.headAngleRad = angle + el.headTurnRad;
}

/** Impronta delle regole che dispongono i fiori di un'area: tutto tranne chi c'è e dove sta l'area. */
function zoneRulesKey(spec: ScenePopulationSpec, zone: SpawnZone): number {
  const {
    label: _label,
    enabled: _enabled,
    count: _count,
    roster: _roster,
    firstIndex: _firstIndex,
    origin: _origin,
    end: _end,
    groundRibbon: _ground,
    ...rules
  } = zone;
  const fields = spec.spatialFields
    .filter((f) => f.enabled && (!f.zoneIds?.length || f.zoneIds.includes(zone.id)))
    .map(({ zoneIds: _zoneIds, ...f }) => f);
  const { sheet, seed, typeMix, rigidityPolicy, solver } = spec;
  return hashSeed(JSON.stringify([rules, fields, sheet, seed, typeMix, rigidityPolicy, solver]));
}

/**
 * Ricorda dove stanno adesso tutti gli oggetti, così il prossimo gesto muove
 * solo chi tocca. Va chiamata sulla scena prima del gesto; non cambia il disegno.
 */
export function settleScene(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
): ScenePopulationSpec {
  if (Math.round(spec.solver.iterations) <= 0) return spec;
  const settled: Record<string, SettledZone> = {};
  for (const zone of spec.zones) settled[zone.id] = { rules: zoneRulesKey(spec, zone), at: {} };
  for (const el of solved.elements) {
    if (!settled[el.zoneId]) continue;
    // Chi è fermo o messo a mano tiene il ricordo di prima: è il posto a cui torna.
    const ov = spec.manualOverrides[el.instanceId];
    const before = spec.settled?.[el.zoneId];
    if (ov?.placed || (el.locked && ov?.pinned)) {
      const home = before?.rules === settled[el.zoneId].rules ? before.at[el.slotIndex] : undefined;
      if (home) settled[el.zoneId].at[el.slotIndex] = home;
      if (home || !ov.placed) continue;
    }
    const bodies = el.parts.filter((p) => p.role === 'body' || p.role === 'crown');
    const angle = compliantHeadAngle(
      el.anchorPos,
      el.finalHeadPos,
      el.restHeadAngleRad,
      el.reachMm,
      bodies[bodies.length - 1]?.rigidity.rotationCompliance ?? 0.4,
    );
    settled[el.zoneId].at[el.slotIndex] = {
      x: el.displacement.deltaMm.x,
      y: el.displacement.deltaMm.y,
      turn: angle === null || el.locked ? 0 : el.finalHeadAngleRad - angle,
    };
  }
  return { ...spec, settled };
}

function isRibbonArchetype(archetypeId: ArchetypeId): boolean {
  return (
    archetypeId === 'nastro-continuo' ||
    getCustomObjectDefinition(archetypeId)?.baseBodyKind === 'nastro'
  );
}

/**
 * Piega l'oggetto intero lungo la sua spina, nel riferimento della testa: da lì
 * in poi si sposta, gira e si scansa come ogni altro oggetto. Lo stile di piega
 * ridisegna solo i nastri; un fiore piegato resta quel fiore.
 */
function bendPartsAlongSpine(
  parts: WorkingPart[],
  localPts: Vec2[],
  ov: ElementManualOverride,
  isRibbon: boolean,
  scale: number,
  loopCount: number,
  seed: number,
): void {
  const continuity: Continuity = ov.spineContinuity ?? 'G2';
  const thicknessScale = clamp(ov.ribbonThicknessScale ?? 1.0, 0.25, 3.0);
  const movable = parts.filter(
    (wp) =>
      wp.localGeom && wp.blueprint.role !== 'connector' && wp.blueprint.role !== 'anchor-root',
  );
  const wholeObject = movable.flatMap((wp) => wp.localGeom!.spines);
  for (const wp of movable) {
    const lg = wp.localGeom!;
    const isBody = wp.blueprint.role === 'body' || wp.blueprint.role === 'crown';
    const spines =
      isRibbon && isBody && ov.ribbonFoldStyle !== undefined
        ? deformRibbonAlongSpine(localPts, {
            style: ov.ribbonFoldStyle,
            amplitudeMm: clamp(14 * scale, 2, 56),
            density: clamp(0.65 + 0.28 * loopCount, 0.3, 2.0),
            seed,
            continuity,
            thicknessScale,
            foldDamping: 0.85,
          })
        : deformCubicChainsAlongSpine(lg.spines, localPts, {
            continuity,
            thicknessScale,
            foldDamping: 0.85,
            wholeObject,
          });
    if (spines.length === 0) continue;
    wp.localGeom = { ...lg, spines, obbAlign: 'pca' };
    wp.localBounds = computePartBounds(spines, wp.rigidity.boundsKind, wp.rigidity.paddingMm, 'pca');
  }
}

export function solveScenePopulation(spec: ScenePopulationSpec): SolvedScenePopulation {
  const t0 = performance.now();
  syncCustomArchetypes(spec.customObjects ?? []);
  const marginRectMm = resolveMarginRectMm(spec.sheet);

  // Compile all active SpatialFieldRules once
  const compiledFields = spec.spatialFields
    .filter((f) => f.enabled && f.knots.length > 0)
    .map((rule) => ({
      rule,
      compiled: compileSpineGraph(rule.knots),
    }));

  const fieldsForZone = (zoneId: string, target?: SpatialFieldTarget) =>
    compiledFields.filter(
      (f) =>
        (!target || f.rule.target === target) &&
        (!f.rule.zoneIds || f.rule.zoneIds.length === 0 || f.rule.zoneIds.includes(zoneId)),
    );

  // ==========================================================================
  // Step 1 — Deterministic Zone Population & Density Field Warp
  // ==========================================================================
  const zoneGeoms: ZoneWorldGeom[] = [];
  const solvedZones: SolvedSpawnZone[] = [];
  interface StagedSpawn {
    zoneGeom: ZoneWorldGeom;
    solvedZone: SolvedSpawnZone;
    orderInZone: number;
    globalIndex: number;
    anchor: SampledAnchor;
  }
  const firstIndices = zoneFirstIndices(spec.zones);
  const stagedSpawns: StagedSpawn[] = [];

  for (let zi = 0; zi < spec.zones.length; zi++) {
    const zone = spec.zones[zi];
    const g = buildZoneWorldGeom(zone, spec.sheet);
    zoneGeoms.push(g);
    const densityFields = fieldsForZone(zone.id, 'density');
    const anchors = sampleZoneAnchors(g, spec.sheet, marginRectMm, spec.seed, densityFields);
    const ribbonRes = buildGroundRibbonResult(g, spec.sheet, spec.seed);

    solvedZones.push({
      zoneId: zone.id,
      label: zone.label,
      shape: zone.shape,
      enabled: zone.enabled,
      worldCenterMm: g.center,
      worldBoundaryMm: g.boundary,
      handles: g.handles,
      ...(zone.isSingleObject && anchors.length <= 1 ? { isSingleObject: true } : {}),
      anchorsMm: anchors.map((a) => ({ ...a.pos })),
      groundRibbonSpines: ribbonRes.spines,
      ...(ribbonRes.ribbonSpine ? { ribbonSpine: ribbonRes.ribbonSpine } : {}),
    });

    for (let si = 0; si < anchors.length; si++) {
      stagedSpawns.push({
        zoneGeom: g,
        solvedZone: solvedZones[zi],
        orderInZone: si,
        globalIndex: firstIndices.first[zi] + anchors[si].id,
        anchor: anchors[si],
      });
    }
  }

  // ==========================================================================
  // Step 2 — Archetype Assignment, Spatial Fields & Cached Local Prototypes
  // ==========================================================================
  const totalCount = firstIndices.total;
  const maxIters = clamp(Math.round(spec.solver.iterations), 0, 40);
  const settledZones = new Map<string, SettledZone>();
  if (spec.settled) {
    for (const zone of spec.zones) {
      const memory = spec.settled[zone.id];
      if (memory && memory.rules === zoneRulesKey(spec, zone)) settledZones.set(zone.id, memory);
    }
  }
  const working: WorkingElement[] = [];

  for (let si = 0; si < stagedSpawns.length; si++) {
    const st = stagedSpawns[si];
    const gi = st.globalIndex;
    const zone = st.zoneGeom.zone;
    const slotIndex = st.anchor.id;
    const instanceId = `${zone.id}:${slotIndex}`;
    const override = spec.manualOverrides[instanceId];
    const hasManualOverride = Boolean(
      override &&
        (override.anchorOffsetMm ||
          override.headOffsetMm ||
          override.rotationDeg !== undefined ||
          override.scale !== undefined ||
          override.locked !== undefined ||
          override.placed !== undefined ||
          override.suspendRepulsion !== undefined ||
          override.archetypeId !== undefined ||
          override.bodyRigidity !== undefined ||
          override.connectorRigidity !== undefined ||
          override.spineControlPoints !== undefined ||
          override.spineContinuity !== undefined ||
          override.ribbonFoldStyle !== undefined ||
          override.ribbonThicknessScale !== undefined ||
          override.showSpineGuide !== undefined),
    );

    const pinned = override?.locked ? override.pinned : undefined;
    const ownSeedKey = `${spec.seed}|inst:${zone.seedId ?? zone.id}:${slotIndex}`;
    const seedKey = pinned?.seedKey ?? override?.seedKey ?? ownSeedKey;
    const elemSeed = hashSeed(seedKey);
    const elemRng = mulberry32(hashSeed(ownSeedKey));

    const anchorPos = pinned
      ? zoneNormToWorldMm(pinned.anchor, spec.sheet)
      : override?.anchorOffsetMm
        ? addVec(st.anchor.pos, override.anchorOffsetMm)
        : { ...st.anchor.pos };
    st.solvedZone.anchorsMm[st.orderInZone] = { ...anchorPos };

    const mixPick = pickTypeMixEntry(
      spec.typeMix,
      zone,
      anchorPos,
      spec.sheet,
      st.anchor.zoneU,
      gi,
      totalCount,
      elemRng,
    );
    const archetypeId = override?.archetypeId ?? pinned?.archetypeId ?? mixPick.archetypeId;
    const archetype = getElementArchetype(archetypeId);
    const customInk = getCustomObjectDefinition(archetypeId)?.inkColor;
    const inkColor = spec.monochromeBlack
      ? MONO_BLACK
      : mixPick.inkColor !== MONO_BLACK
        ? mixPick.inkColor
        : customInk ?? mixPick.inkColor;

    // Evaluate all enabled SpatialFieldRules for this element
    const evaluatedFields: Record<SpatialFieldTarget, number> = {
      scale: 1.0,
      // Finché nessuno l'ha cambiato a mano, lo stelo è quello dell'oggetto.
      reachMm:
        zone.reachLinkedMm !== undefined && zone.reachMm === zone.reachLinkedMm
          ? archetype.defaultReachMm
          : zone.reachMm,
      leanDeg: 0,
      aspectRatio: archetype.defaultAspectRatio,
      loopCount: archetype.defaultLoopCount,
      rigidity: 0.5,
      density: 1.0,
    };
    let hasRigidityField = false;

    const activeZoneFields = fieldsForZone(zone.id);
    for (let fi = 0; fi < activeZoneFields.length; fi++) {
      const { rule, compiled } = activeZoneFields[fi];
      const uAxis = sampleAxisU(
        rule.axis,
        anchorPos,
        spec.sheet,
        st.anchor.zoneU,
        gi,
        totalCount,
        rule.axisAngleDeg,
      );
      const rawEval = evalCompiledSpineGraph(compiled, uAxis, evaluatedFields[rule.target]).value;
      const clamped = clamp(rawEval, rule.valueMin, rule.valueMax);
      if (rule.target === 'rigidity') hasRigidityField = true;

      if (rule.combineMode === 'replace') {
        evaluatedFields[rule.target] = clamped;
      } else if (rule.combineMode === 'add') {
        evaluatedFields[rule.target] += clamped;
      } else {
        evaluatedFields[rule.target] *= clamped;
      }
    }

    const scale = clamp(
      override?.scale ?? pinned?.scale ?? evaluatedFields.scale,
      0.2,
      4.0,
    );
    const reachMm = clamp(pinned?.reachMm ?? override?.reachMm ?? evaluatedFields.reachMm, 0, 450);
    const aspectRatio = clamp(
      pinned?.aspectRatio ?? override?.aspectRatio ?? evaluatedFields.aspectRatio,
      0.35,
      4.0,
    );
    const loopCount = clamp(
      Math.round(pinned?.loopCount ?? override?.loopCount ?? evaluatedFields.loopCount),
      1,
      6,
    );
    const leanRad = evaluatedFields.leanDeg * DEG_TO_RAD;

    // Resolve per-part rigidity profiles with strict precedence:
    // Archetype default -> SceneRigidityPolicy -> SpatialFieldRule -> manualOverrides
    const policy = spec.rigidityPolicy;
    const resolvedParts: WorkingPart[] = [];
    let bodyFlexAvg = 0.2;
    let bodyRotCompliance = 0.4;
    let bodySlideOnZone = false;
    let bodyAnchored = false;
    let bodyCount = 0;

    for (let pi = 0; pi < archetype.parts.length; pi++) {
      const bp = archetype.parts[pi];
      const profile: RigidityProfile = { ...bp.defaultRigidity };

      if (bp.role === 'connector') {
        if (policy.connectorStyleOverride !== 'auto') {
          profile.connectorStyle = policy.connectorStyleOverride;
        }
        if (!spec.solver.allowSoftOverlap) {
          profile.overlapRule = 'limit';
        }
      } else if (bp.role !== 'anchor-root') {
        if (policy.rigidBoundsOverride !== 'auto' && profile.rigidity !== 'soft') {
          profile.boundsKind = policy.rigidBoundsOverride;
        }
        if (policy.rigidPaddingMm !== undefined && profile.boundsKind !== 'none') {
          profile.paddingMm = Math.max(0, policy.rigidPaddingMm);
        }
        if (policy.rigidOverlapRule !== undefined && profile.rigidity !== 'soft') {
          profile.overlapRule = policy.rigidOverlapRule;
          if (policy.rigidOverlapRule === 'limit' && profile.maxOverlaps === 0) {
            profile.maxOverlaps = Math.max(1, Math.round(spec.solver.maxAllowedRigidOverlaps));
          }
        }
      }

      profile.flexibility = clamp(profile.flexibility + policy.globalFlexibilityBias, 0, 1);

      if (hasRigidityField && bp.role !== 'connector') {
        const rigVal = clamp(evaluatedFields.rigidity, 0, 1);
        profile.flexibility = clamp(1 - rigVal, 0, 1);
      }

      if (override) {
        if (bp.role === 'connector' && override.connectorRigidity) {
          Object.assign(profile, override.connectorRigidity);
        } else if (bp.role !== 'connector' && override.bodyRigidity) {
          Object.assign(profile, override.bodyRigidity);
        }
      }

      if (profile.overlapRule === 'forbid') {
        profile.maxOverlaps = 0;
      }

      if (bp.role === 'body' || bp.role === 'crown') {
        bodyFlexAvg = bodyCount === 0 ? profile.flexibility : 0.5 * (bodyFlexAvg + profile.flexibility);
        bodyRotCompliance = profile.rotationCompliance ?? 0.4;
        if (profile.freedomMode === 'slide-on-zone') bodySlideOnZone = true;
        if (profile.freedomMode === 'anchored') bodyAnchored = true;
        bodyCount++;
      }

      resolvedParts.push({ blueprint: bp, rigidity: profile });
    }

    // Fetch (or build & LRU cache) local-frame non-connector geometry + cached local bounds
    const protoEntry = getCachedPrototype(archetype, {
      instanceId,
      seed: elemSeed,
      scale,
      reachMm,
      aspectRatio,
      loopCount,
      flexibility: bodyFlexAvg,
    });
    const localGeoms = protoEntry.parts;

    for (let pi = 0; pi < resolvedParts.length; pi++) {
      const wp = resolvedParts[pi];
      if (wp.blueprint.role === 'connector') continue;
      let lg: LocalPartGeometry | undefined;
      for (let li = 0; li < localGeoms.length; li++) {
        if (localGeoms[li].partId === wp.blueprint.id) {
          lg = localGeoms[li];
          break;
        }
      }
      if (!lg) continue;
      wp.localGeom = lg;
      wp.localBounds = getCachedLocalBounds(
        protoEntry,
        lg,
        wp.rigidity.boundsKind,
        wp.rigidity.paddingMm,
      );
    }

    const launchAngleRad = pinned?.launchAngleRad ?? st.anchor.launchAngleRad;
    const restAngleNoOverride = launchAngleRad + leanRad;
    const restHeadAngleRad =
      (pinned?.headAngleRad ?? restAngleNoOverride) +
      ((override?.rotationDeg ?? 0) - (pinned?.rotationDeg ?? 0)) * DEG_TO_RAD;
    const launchDir = unitFromAngle(restAngleNoOverride);
    const nominalHeadPos = addVec(anchorPos, scaleVec(launchDir, reachMm));
    const restHeadPos = pinned
      ? zoneNormToWorldMm(pinned.restHead, spec.sheet)
      : override?.headOffsetMm
        ? addVec(nominalHeadPos, override.headOffsetMm)
        : nominalHeadPos;

    let localSpinePts: Vec2[] | undefined;
    if (override?.spineControlPoints && override.spineControlPoints.length >= 2) {
      const frame = override.spineFrame;
      const origin = frame ? zoneNormToWorldMm(frame.head, spec.sheet) : nominalHeadPos;
      const turn = -(frame ? frame.angleRad : restAngleNoOverride);
      const grow = frame ? scale / Math.max(0.05, frame.scale) : 1;
      localSpinePts = override.spineControlPoints.map((pt) =>
        scaleVec(rotVec(subVec(zoneNormToWorldMm(pt, spec.sheet), origin), turn), grow),
      );
      bendPartsAlongSpine(
        resolvedParts,
        localSpinePts,
        override,
        isRibbonArchetype(archetype.id),
        scale,
        loopCount,
        elemSeed,
      );
    }

    const locked = Boolean(override?.locked);
    const placed = Boolean(override?.placed) && !locked;
    const memory = maxIters > 0 && !locked ? settledZones.get(zone.id)?.at[slotIndex] : undefined;
    const startHeadPos = pinned
      ? zoneNormToWorldMm(pinned.head, spec.sheet)
      : memory && !placed
        ? addVec(restHeadPos, memory)
        : { x: restHeadPos.x, y: restHeadPos.y };
    const invMass =
      locked || placed || bodyAnchored
        ? 0
        : bodySlideOnZone
          ? 1.0
          : 0.5 + 0.5 * clamp(bodyFlexAvg, 0, 1);

    const el: WorkingElement = {
      instanceId,
      zoneId: zone.id,
      zoneGeom: st.zoneGeom,
      slotIndex,
      zoneU: st.anchor.zoneU,
      globalIndex: gi,
      archetype,
      elemSeed,
      anchorPos,
      launchAngleRad,
      restHeadPos,
      headPos: { ...startHeadPos },
      startHeadPos,
      headTurnRad: memory?.turn ?? 0,
      restHeadAngleRad,
      headAngleRad: restHeadAngleRad,
      scale,
      reachMm,
      aspectRatio,
      loopCount,
      locked,
      suspendRepulsion: Boolean(override?.suspendRepulsion),
      hasManualOverride,
      placed,
      seedKey,
      localSpinePts,
      inkColor,
      evaluatedFields,
      invMass,
      rotCompliance: bodyRotCompliance,
      slideOnZone: bodySlideOnZone,
      parts: resolvedParts,
    };

    if (memory) applyHeadingCompliance(el);
    if (placed && maxIters > 0) {
      applyHeadingCompliance(el);
      // Una spina disegnata a mano sta dove è stata disegnata.
      if (spec.solver.respectMargins && !localSpinePts) {
        const wanted = { x: el.headPos.x, y: el.headPos.y };
        if (clampHeadToMargins(el, marginRectMm, true)) {
          el.stoppedBy = 'margine';
          // Senza stelo l'oggetto è tutt'uno col suo piede.
          if (reachMm <= 1) el.anchorPos = addVec(el.anchorPos, subVec(el.headPos, wanted));
        }
      }
    }
    updateElementWorldBounds(el);
    working.push(el);
  }

  // ==========================================================================
  // Step 3 — Zero-Alloc Alternating-Sweep Gauss-Seidel Budgeted PBD Relaxation
  // ==========================================================================
  const repulsionStrength = clamp(spec.solver.repulsionStrength, 0, 1);
  const stemElasticity = clamp(spec.solver.stemElasticity, 0, 1);
  const maxAllowedRigid = Math.max(0, Math.round(spec.solver.maxAllowedRigidOverlaps));

  const colliders = buildColliderSlots(working, maxAllowedRigid);
  const perColPairs: number[][] = Array.from({ length: colliders.length }, () => []);

  let iterationsRun = 0;
  let converged = false;

  if (maxIters > 0 && working.length > 0) {
    const prevX = new Float64Array(working.length);
    const prevY = new Float64Array(working.length);

    for (let iter = 0; iter < maxIters; iter++) {
      iterationsRun = iter + 1;
      for (let i = 0; i < working.length; i++) {
        prevX[i] = working[i].headPos.x;
        prevY[i] = working[i].headPos.y;
      }

      // 1. Gently pull toward startHeadPos (rest, or the settled pose) during initial iterations (tapers cleanly to 0
      //    so the tether never fights collision separation into steady-state residual overlaps!)
      const tetherFade = Math.max(0, 1 - iter / Math.max(1, maxIters * 0.34));
      const tetherGain = (1 - stemElasticity) * 0.14 * tetherFade;
      if (tetherGain > 1e-4 && iter > 0) {
        for (let i = 0; i < working.length; i++) {
          const el = working[i];
          if (el.locked || el.invMass <= 0) continue;
          el.headPos.x += (el.startHeadPos.x - el.headPos.x) * tetherGain;
          el.headPos.y += (el.startHeadPos.y - el.headPos.y) * tetherGain;
          updateElementWorldBounds(el);
        }
      }

      // 2. Collect budgeted rigid/semi overlaps
      const activePairs = collectBudgetedOverlapsFast(working, colliders, perColPairs, true);
      let exceededCount = 0;

      // 3. Symmetric forward+backward Gauss-Seidel SOR substeps over already-collected colliding pairs
      //    (doubles 1D/2D chain propagation speed with zero extra broadphase!)
      const gain = Math.min(1.08, 0.96 * repulsionStrength + 0.12);
      const substeps =
        activePairs.length > 0 && repulsionStrength > 0 && activePairs.length <= 24 ? 3 : 1;

      for (let sub = 0; sub < substeps; sub++) {
        const forward = (iter + sub) % 2 === 0;
        for (let step = 0; step < activePairs.length; step++) {
          const pair = activePairs[forward ? step : activePairs.length - 1 - step];
          if (!pair.exceedsBudget) continue;
          if (sub === 0) exceededCount++;
          if (repulsionStrength <= 0) continue;

          const cA = colliders[pair.colA];
          const cB = colliders[pair.colB];
          const eA = working[pair.elemA];
          const eB = working[pair.elemB];
          const wSum = eA.invMass + eB.invMass;
          if (wSum <= 1e-9) continue;

          // Re-evaluate live pairwise overlap after earlier in-place Gauss-Seidel projections
          const liveOv = computeBoundsOverlap(cA.bounds, cB.bounds);
          if (!liveOv.overlapping || liveOv.depthMm <= 1e-6) continue;

          const wA = eA.invMass / wSum;
          const wB = eB.invMass / wSum;
          const push = Math.min(20, (liveOv.depthMm + 0.04) * gain);
          const nx = liveOv.normalAB.x;
          const ny = liveOv.normalAB.y;

          if (wA > 0) {
            eA.headPos.x -= nx * push * wA;
            eA.headPos.y -= ny * push * wA;
            updateElementWorldBounds(eA);
          }
          if (wB > 0) {
            eB.headPos.x += nx * push * wB;
            eB.headPos.y += ny * push * wB;
            updateElementWorldBounds(eB);
          }
        }
      }

      // 4. Enforce leash/margins & heading compliance (freeze heading in last 35% of iterations
      //    so asymmetric tails settle cleanly without swinging back into collisions)
      const allowHeadingUpdate = iter < Math.max(2, Math.floor(maxIters * 0.65));
      let maxStepMm = 0;

      for (let i = 0; i < working.length; i++) {
        const el = working[i];
        if (!el.locked && el.invMass > 0) {
          enforceElementConstraints(el, stemElasticity, spec.solver.respectMargins, marginRectMm);
          if (allowHeadingUpdate) applyHeadingCompliance(el);
          updateElementWorldBounds(el);
          const actualStep = Math.hypot(el.headPos.x - prevX[i], el.headPos.y - prevY[i]);
          if (actualStep > maxStepMm) maxStepMm = actualStep;
        }
      }

      if (exceededCount === 0 && maxStepMm < 0.05) {
        converged = true;
        break;
      }
    }
  }

  // Final O(1) bounds sync after settling
  for (let i = 0; i < working.length; i++) {
    updateElementWorldBounds(working[i]);
  }

  // ==========================================================================
  // Step 4 — World Transform & Closed-Form Elastic Soft-Connector Synthesis
  // ==========================================================================
  const finalOverlaps = collectBudgetedOverlapsFast(working, colliders, perColPairs, false);
  const solvedElements: SolvedElementInstance[] = [];

  // Track connector polylines for Step 5 soft-crossing & soft-over-rigid telemetry
  const connectorSamples: Array<{
    elemIdx: number;
    pts: Vec2[];
    aabb: Aabb2D;
  }> = [];

  for (let i = 0; i < working.length; i++) {
    const el = working[i];
    const override = spec.manualOverrides[el.instanceId];
    const isNastroLike = isRibbonArchetype(el.archetype.id);
    const hasCustomSpine = Boolean(el.localSpinePts);

    const dispDelta = subVec(el.headPos, el.restHeadPos);
    const dispLen = lenVec(dispDelta);
    const displacement: DisplacementVector = {
      from: { ...el.restHeadPos },
      to: { ...el.headPos },
      deltaMm: dispDelta,
      lengthMm: dispLen,
    };

    const launchDir = unitFromAngle(el.launchAngleRad);
    const headDir = unitFromAngle(el.headAngleRad);
    const anchorSocket = createSocket(el.anchorPos, launchDir, 'free', 'G1');

    let instanceRibbonSpine: SolvedRibbonSpine | undefined;
    let spineStartSocket: SocketFrame | undefined;
    let spineEndSocket: SocketFrame | undefined;

    if (el.localSpinePts) {
      const customSpinePtsMm = el.localSpinePts.map((pt) =>
        addVec(el.headPos, rotVec(pt, el.headAngleRad)),
      );
      const spineCont: Continuity = override?.spineContinuity ?? 'G2';
      const spineStyle: RibbonFoldStyle = override?.ribbonFoldStyle ?? 'open-loops';
      const spineThick = clamp(override?.ribbonThicknessScale ?? 1.0, 0.25, 3.0);
      const spineShow = override?.showSpineGuide ?? true;
      instanceRibbonSpine = buildSolvedRibbonSpine(
        customSpinePtsMm,
        spineCont,
        spineStyle,
        true,
        spineShow,
        clamp(14 * el.scale, 2, 56) * spineThick,
      );
      if (instanceRibbonSpine && instanceRibbonSpine.guideCurve.length > 0) {
        const firstSeg = instanceRibbonSpine.guideCurve[0];
        const lastSeg = instanceRibbonSpine.guideCurve[instanceRibbonSpine.guideCurve.length - 1];
        const d0 = evalCubicDeriv1(firstSeg, 0);
        const d1 = evalCubicDeriv1(lastSeg, 1);
        const t0 = lenVec(d0) > 1e-6 ? normVec(d0) : normVec(subVec(firstSeg.p3, firstSeg.p0));
        const t1 = lenVec(d1) > 1e-6 ? normVec(d1) : normVec(subVec(lastSeg.p3, lastSeg.p0));
        spineStartSocket = createSocket(firstSeg.p0, t0, 'free', spineCont);
        spineEndSocket = createSocket(lastSeg.p3, t1, 'free', spineCont);
      }
    }

    const headEntrySocket = spineStartSocket ?? createSocket(el.headPos, headDir, 'free', 'G1');

    // Mild lateral shear for 'semi' parts only when displaced (rigid parts get EXACT 0.000mm distortion!)
    const dispLat = dotVec(dispDelta, perpLeft(headDir));
    const baseSemiShear = clamp(dispLat / Math.max(40, el.reachMm + 30), -0.35, 0.35);

    const solvedParts: SolvedPart[] = [];

    for (let pi = 0; pi < el.parts.length; pi++) {
      const wp = el.parts[pi];
      const bp = wp.blueprint;
      const rig = wp.rigidity;

      if (bp.role === 'connector') {
        const targetPos = spineStartSocket ? spineStartSocket.pos : el.headPos;
        const omitConnector =
          (el.archetype.id === 'anello-gradiente' && el.reachMm <= 1) ||
          (el.archetype.id === 'anemone-viticci' && el.reachMm <= 2) ||
          distVec(el.anchorPos, targetPos) < 1.5;

        const style: ElasticConnectorStyle = rig.connectorStyle ?? 's-arc';
        const spines = omitConnector
          ? []
          : buildElasticConnector(
              { ...anchorSocket, continuity: bp.continuity },
              { ...headEntrySocket, continuity: bp.continuity },
              style,
              {
                restReachMm: el.reachMm,
                loopCount: el.loopCount,
                aspectRatio: el.aspectRatio,
                flexibility: rig.flexibility,
                slackFactor: rig.slackFactor ?? 1.15,
                seed: el.elemSeed ^ 0x51a7b3,
              },
            );

        const connBounds = computePartBounds(spines, 'none', 0, 'local-frame');
        connBounds.partId = bp.id;
        connBounds.role = bp.role;
        connBounds.rigidity = rig.rigidity;
        connBounds.overlapRule = rig.overlapRule;

        if (spines.length > 0) {
          const sampled = sampleConnectorPolyline(spines, 10);
          connectorSamples.push({ elemIdx: i, pts: sampled.pts, aabb: sampled.aabb });
        }

        solvedParts.push({
          partId: bp.id,
          label: bp.label,
          role: bp.role,
          rigidity: rig,
          spines,
          entrySocket: { ...anchorSocket, continuity: bp.continuity },
          exitSocket: { ...headEntrySocket, continuity: bp.continuity },
          bounds: connBounds,
          penUpBefore: false,
          inkColor: el.inkColor,
        });
      } else {
        const lg = wp.localGeom;
        const isRoot = bp.role === 'anchor-root';
        const isPrimaryBody = bp.role === 'body' || bp.role === 'crown';

        const posePos = isRoot ? el.anchorPos : el.headPos;
        const poseAng = isRoot ? el.launchAngleRad : el.headAngleRad;
        // Strict invariance: rigid parts ALWAYS have semiShear = 0!
        const shear =
          !isRoot && rig.rigidity === 'semi' && !hasCustomSpine
            ? clamp(baseSemiShear * rig.flexibility * 0.35, -0.35 * rig.flexibility, 0.35 * rig.flexibility)
            : 0;

        const worldSpines = lg ? transformSpinesSE2(lg.spines, posePos, poseAng, shear) : [];
        const exitLocalPos = lg ? lg.exitPort.pos : { x: 10, y: 0 };
        const exitLocalDir = lg ? lg.exitPort.dir : { x: 1, y: 0 };
        const exitWorldPos = addVec(posePos, rotVec(exitLocalPos, poseAng));
        const exitWorldDir = normVec(rotVec(exitLocalDir, poseAng));

        const bounds: ComputedPartBounds = wp.worldBounds
          ? { ...wp.worldBounds }
          : {
              ...computePartBounds(worldSpines, rig.boundsKind, rig.paddingMm, lg?.obbAlign ?? 'local-frame'),
              partId: bp.id,
              role: bp.role,
              rigidity: rig.rigidity,
              overlapRule: rig.overlapRule,
            };

        solvedParts.push({
          partId: bp.id,
          label: bp.label,
          role: bp.role,
          rigidity: rig,
          spines: worldSpines,
          entrySocket:
            (isPrimaryBody ? spineStartSocket : undefined) ??
            createSocket(posePos, unitFromAngle(poseAng), 'free', bp.continuity),
          exitSocket:
            (isPrimaryBody ? spineEndSocket : undefined) ??
            createSocket(exitWorldPos, exitWorldDir, 'free', bp.continuity),
          bounds,
          penUpBefore: Boolean(lg?.penUpBefore),
          inkColor: el.inkColor,
        });
      }
    }

    // Synthesize default 3-pt SolvedRibbonSpine for nastro-continuo / custom nastro instances (zero geometry impact)
    if (!instanceRibbonSpine && isNastroLike) {
      const bodyPart = solvedParts.find((sp) => sp.role === 'body' || sp.role === 'crown');
      const p0: Vec2 = { x: el.headPos.x, y: el.headPos.y };
      let p2: Vec2 = bodyPart
        ? { x: bodyPart.exitSocket.pos.x, y: bodyPart.exitSocket.pos.y }
        : addVec(p0, scaleVec(headDir, 46 * el.scale));
      if (distVec(p0, p2) < 4) {
        p2 = addVec(p0, scaleVec(headDir, 40 * el.scale));
      }
      const midChord = lerpVec(p0, p2, 0.5);
      const p1: Vec2 = bodyPart ? lerpVec(midChord, bodyPart.bounds.center, 0.35) : midChord;
      instanceRibbonSpine = buildSolvedRibbonSpine(
        [p0, p1, p2],
        override?.spineContinuity ?? 'G2',
        override?.ribbonFoldStyle ?? 'open-loops',
        false,
        override?.showSpineGuide ?? false,
        clamp(16 * el.scale, 3, 40),
      );
    }

    solvedElements.push({
      instanceId: el.instanceId,
      zoneId: el.zoneId,
      slotIndex: el.slotIndex,
      zoneU: el.zoneU,
      globalIndex: el.globalIndex,
      archetypeId: el.archetype.id,
      anchorPos: { ...el.anchorPos },
      launchAngleRad: el.launchAngleRad,
      restHeadPos: { ...el.restHeadPos },
      finalHeadPos: { ...el.headPos },
      restHeadAngleRad: el.restHeadAngleRad,
      finalHeadAngleRad: el.headAngleRad,
      scale: el.scale,
      reachMm: el.reachMm,
      aspectRatio: el.aspectRatio,
      loopCount: el.loopCount,
      locked: el.locked,
      hasManualOverride: el.hasManualOverride,
      ...(el.stoppedBy ? { stoppedBy: el.stoppedBy } : {}),
      seedKey: el.seedKey,
      inkColor: el.inkColor,
      evaluatedFields: { ...el.evaluatedFields },
      displacement,
      parts: solvedParts,
      ...(instanceRibbonSpine ? { ribbonSpine: instanceRibbonSpine } : {}),
    });
  }

  // ==========================================================================
  // Step 5 — Final Telemetry, Soft Crossings & 10×7 Field Grid
  // ==========================================================================
  const rigidCollisions: RigidCollisionPair[] = [];
  let budgetExceededPairs = 0;

  for (let k = 0; k < finalOverlaps.length; k++) {
    const p = finalOverlaps[k];
    if (p.exceedsBudget) budgetExceededPairs++;
    rigidCollisions.push({
      instanceA: working[p.elemA].instanceId,
      partA: working[p.elemA].parts[p.partIdxA].blueprint.id,
      instanceB: working[p.elemB].instanceId,
      partB: working[p.elemB].parts[p.partIdxB].blueprint.id,
      depthMm: p.ov.depthMm,
      contactPoint: p.ov.contactPoint,
      normalAB: p.ov.normalAB,
      exceedsBudget: p.exceedsBudget,
    });
  }

  if (maxIters === 0) {
    converged = budgetExceededPairs === 0;
  } else if (!converged && budgetExceededPairs === 0) {
    converged = true;
  }

  // Soft connector crossings (AABB-culled segment-segment intersection across distinct elements)
  const softCrossingPoints: Vec2[] = [];
  for (let i = 0; i < connectorSamples.length; i++) {
    const a = connectorSamples[i];
    const aPts = a.pts;
    for (let j = i + 1; j < connectorSamples.length; j++) {
      const b = connectorSamples[j];
      if (a.elemIdx === b.elemIdx) continue;
      if (!aabbIntersects(a.aabb, b.aabb)) continue;

      const bPts = b.pts;
      const pairPts: Vec2[] = [];
      for (let sa = 0; sa < aPts.length - 1; sa++) {
        const a0 = aPts[sa];
        const a1 = aPts[sa + 1];
        const aMinX = a0.x < a1.x ? a0.x : a1.x;
        const aMaxX = a0.x > a1.x ? a0.x : a1.x;
        const aMinY = a0.y < a1.y ? a0.y : a1.y;
        const aMaxY = a0.y > a1.y ? a0.y : a1.y;
        if (aMaxX < b.aabb.minX || aMinX > b.aabb.maxX || aMaxY < b.aabb.minY || aMinY > b.aabb.maxY) {
          continue;
        }
        for (let sb = 0; sb < bPts.length - 1; sb++) {
          const b0 = bPts[sb];
          const b1 = bPts[sb + 1];
          if (
            (b0.x < aMinX && b1.x < aMinX) ||
            (b0.x > aMaxX && b1.x > aMaxX) ||
            (b0.y < aMinY && b1.y < aMinY) ||
            (b0.y > aMaxY && b1.y > aMaxY)
          ) {
            continue;
          }
          const hit = segmentIntersection2D(a0, a1, b0, b1);
          if (hit) {
            let dup = false;
            for (let d = 0; d < pairPts.length; d++) {
              if (distVec(pairPts[d], hit) < 1.2) {
                dup = true;
                break;
              }
            }
            if (!dup) {
              pairPts.push(hit);
              softCrossingPoints.push(hit);
            }
          }
        }
      }
    }
  }

  // Soft-over-rigid check (Gio Q#5 diagnostic): soft stem passing over a foreign rigid/semi body
  let softOverRigidCount = 0;
  for (let ci = 0; ci < connectorSamples.length; ci++) {
    const cs = connectorSamples[ci];
    for (let ei = 0; ei < working.length; ei++) {
      if (ei === cs.elemIdx) continue;
      const foreign = working[ei];
      let hitForeign = false;
      for (let pi = 0; pi < foreign.parts.length && !hitForeign; pi++) {
        const wp = foreign.parts[pi];
        if (
          wp.blueprint.role === 'connector' ||
          wp.blueprint.role === 'anchor-root' ||
          !wp.worldBounds ||
          wp.worldBounds.boundsKind === 'none'
        ) {
          continue;
        }
        if (!aabbIntersects(cs.aabb, wp.worldBounds.aabb)) continue;
        // Skip endpoints (index 0 and last)
        for (let si = 1; si < cs.pts.length - 1; si++) {
          if (pointInsideBounds(cs.pts[si], wp.worldBounds, 0)) {
            hitForeign = true;
            break;
          }
        }
      }
      if (hitForeign) softOverRigidCount++;
    }
  }

  // Out-of-margin count & displacement stats
  let outOfMarginCount = 0;
  let dispSum = 0;
  let maxDisplacementMm = 0;
  const marginTol = 0.2;

  for (let i = 0; i < working.length; i++) {
    const dLen = solvedElements[i].displacement.lengthMm;
    dispSum += dLen;
    if (dLen > maxDisplacementMm) maxDisplacementMm = dLen;

    const outside = (box: Aabb2D): boolean =>
      box.minX < marginRectMm.minX - marginTol ||
      box.maxX > marginRectMm.maxX + marginTol ||
      box.minY < marginRectMm.minY - marginTol ||
      box.maxY > marginRectMm.maxY + marginTol;
    // La testa col suo respiro, e poi l'inchiostro vero di gambo e base.
    const head = getElementHeadUnionAabb(working[i]);
    const inkOut = (): boolean =>
      solvedElements[i].parts.some(
        (part) =>
          (part.role === 'connector' || part.role === 'anchor-root') &&
          part.spines.some((chain) => {
            if (chain.length === 0) return false;
            const b = computeSpineBounds(chain);
            return outside({ minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height });
          }),
      );
    if ((head && outside(head)) || inkOut()) outOfMarginCount++;
  }

  // 10×7 Spatial field visualization grid across marginRectMm
  const fieldSamples: SpatialFieldGridSample[] = [];
  if (compiledFields.length > 0) {
    const cols = 10;
    const rows = 7;
    const spanW = Math.max(1, marginRectMm.maxX - marginRectMm.minX);
    const spanH = Math.max(1, marginRectMm.maxY - marginRectMm.minY);
    for (let fi = 0; fi < compiledFields.length; fi++) {
      const { rule, compiled } = compiledFields[fi];
      for (let r = 0; r < rows; r++) {
        const fy = r / (rows - 1);
        const y = marginRectMm.minY + fy * spanH;
        for (let c = 0; c < cols; c++) {
          const fx = c / (cols - 1);
          const x = marginRectMm.minX + fx * spanW;
          const posMm = { x, y };
          const u =
            rule.axis === 'along-zone' || rule.axis === 'index'
              ? fx
              : sampleAxisU(rule.axis, posMm, spec.sheet, fx, c, cols, rule.axisAngleDeg);
          const val = clamp(
            evalCompiledSpineGraph(compiled, u, 0).value,
            rule.valueMin,
            rule.valueMax,
          );
          fieldSamples.push({
            posMm,
            u,
            value: val,
            fieldId: rule.id,
            target: rule.target,
          });
        }
      }
    }
  }

  const solverMs = Math.max(0, performance.now() - t0);

  return {
    specId: spec.id,
    sheet: {
      ...spec.sheet,
      marginEdges: spec.sheet.marginEdges ? { ...spec.sheet.marginEdges } : undefined,
    },
    marginRectMm,
    zones: solvedZones,
    elements: solvedElements,
    fieldSamples,
    telemetry: {
      elementCount: solvedElements.length,
      rigidPairOverlaps: rigidCollisions.length,
      budgetExceededPairs,
      softCrossingCount: softCrossingPoints.length,
      softOverRigidCount,
      outOfMarginCount,
      avgDisplacementMm: solvedElements.length > 0 ? dispSum / solvedElements.length : 0,
      maxDisplacementMm,
      iterationsRun,
      converged,
      solverMs,
      rigidCollisions,
      softCrossingPoints,
    },
  };
}

// ============================================================================
// Export Bridge: toCompositionScene
// ============================================================================

export function toCompositionScene(
  solved: SolvedScenePopulation,
  opts?: { penId?: PenStrategyId; monochromeBlack?: boolean },
): CompositionScene {
  const penId: PenStrategyId = opts?.penId ?? 's1-fineliner-308';
  const mono = opts?.monochromeBlack ?? false;
  const strokes: Stroke[] = [];
  const headBounds: NonNullable<CompositionScene['headBounds']> = [];
  const sockets: NonNullable<CompositionScene['sockets']> = [];
  const divisionDots: NonNullable<CompositionScene['divisionDots']> = [];

  // 1. Zone ground ribbons
  for (let zi = 0; zi < solved.zones.length; zi++) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    for (let si = 0; si < z.groundRibbonSpines.length; si++) {
      const chain = z.groundRibbonSpines[si];
      if (chain.length === 0) continue;
      strokes.push({
        id: `${z.zoneId}:ribbon:${si}`,
        spine: chain,
        direction: 1,
        order: strokes.length,
        seed: hashSeed(`${solved.specId}|${z.zoneId}|ribbon|${si}`),
        penId,
        inkColor: MONO_BLACK,
        penUpBefore: si > 0,
        meta: { role: 'ground-ribbon', groupId: z.zoneId },
      });
    }
  }

  // 2. Solved elements and parts
  for (let ei = 0; ei < solved.elements.length; ei++) {
    const el = solved.elements[ei];
    divisionDots.push({ pos: { ...el.anchorPos }, label: el.instanceId });

    for (let pi = 0; pi < el.parts.length; pi++) {
      const part = el.parts[pi];
      const inkColor = mono ? MONO_BLACK : part.inkColor;

      if (part.role !== 'connector' && part.bounds.boundsKind !== 'none') {
        const radiusMm =
          part.bounds.radiusMm ??
          (part.bounds.halfExtents
            ? Math.hypot(part.bounds.halfExtents.x, part.bounds.halfExtents.y)
            : 0);
        headBounds.push({
          center: { ...part.bounds.center },
          radiusMm,
          label: `${el.instanceId}/${part.partId}`,
          collided: part.bounds.exceedsBudget,
        });
      }

      if (part.role === 'connector' && part.spines.length > 0) {
        sockets.push({ ...part.entrySocket, label: `${el.instanceId}:start` });
        sockets.push({ ...part.exitSocket, label: `${el.instanceId}:end` });
      }

      for (let si = 0; si < part.spines.length; si++) {
        const chain = part.spines[si];
        if (chain.length === 0) continue;
        strokes.push({
          id: `${el.instanceId}:${part.partId}:${si}`,
          spine: chain,
          direction: 1,
          order: strokes.length,
          seed: hashSeed(`${solved.specId}|${el.instanceId}|${part.partId}|${si}`),
          penId,
          inkColor,
          penUpBefore: si > 0 || part.penUpBefore,
          meta: {
            role: part.role,
            module: el.archetypeId,
            groupId: el.instanceId,
          },
        });
      }
    }
  }

  return {
    id: solved.specId,
    title: solved.specId,
    subtitle: `${solved.telemetry.elementCount} elementi · ${solved.telemetry.budgetExceededPairs} conflitti rigidi · ${solved.telemetry.softCrossingCount} incroci morbidi`,
    boundsMm: {
      x: 0,
      y: 0,
      width: solved.sheet.widthMm,
      height: solved.sheet.heightMm,
    },
    strokes,
    sockets,
    divisionDots,
    headBounds,
    metadata: {
      specId: solved.specId,
      telemetry: solved.telemetry,
      marginRectMm: solved.marginRectMm,
    },
  };
}

// ============================================================================
// Interactive Hit-Testing: hitTestSolvedScene
// ============================================================================

function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToPolyline(pt: Vec2, poly: Vec2[]): number {
  if (poly.length === 0) return Infinity;
  if (poly.length === 1) return distVec(pt, poly[0]);
  let minD = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const cp = closestPointOnSegment(pt, poly[i], poly[i + 1]).pt;
    const d = distVec(pt, cp);
    if (d < minD) minD = d;
  }
  return minD;
}

function sampleGuideCurvePolyline(guideCurve: CubicBezier[], samplesPerSeg = 8): Vec2[] {
  const pts: Vec2[] = [];
  for (let s = 0; s < guideCurve.length; s++) {
    const seg = guideCurve[s];
    const startK = s === 0 ? 0 : 1;
    for (let k = startK; k <= samplesPerSeg; k++) {
      pts.push(evalCubic(seg, k / samplesPerSeg));
    }
  }
  return pts;
}

function isInteractiveRibbonSpine(
  rs: SolvedRibbonSpine | undefined,
): rs is SolvedRibbonSpine {
  return Boolean(rs && (rs.isCustomSpine || rs.showGuide));
}

export function hitTestSolvedScene(
  solved: SolvedScenePopulation,
  pointMm: Vec2,
  toleranceMm = 4,
): SceneHitTarget | null {
  const tol = Math.max(1, Number.isFinite(toleranceMm) ? toleranceMm : 4);
  const handleTol = Math.max(tol, 4.5);

  // Priority 1: Interactive ribbon spine vertex / insert handles + zone perimeter handles
  let bestHandle: { target: SceneHitTarget; dist: number } | null = null;

  // 1a. Ribbon spine vertices (custom spines or explicitly shown guides)
  const testSpineHandles = (
    rs: SolvedRibbonSpine | undefined,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
  ) => {
    if (!isInteractiveRibbonSpine(rs)) return;
    for (let i = 0; i < rs.controlPointsMm.length; i++) {
      const d = distVec(pointMm, rs.controlPointsMm[i]);
      if (d <= handleTol && (!bestHandle || d < bestHandle.dist)) {
        bestHandle = {
          target: { kind: 'ribbon-spine-handle', ownerKind, ownerId, pointIndex: i },
          dist: d,
        };
      }
    }
  };

  for (let zi = 0; zi < solved.zones.length; zi++) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    testSpineHandles(z.ribbonSpine, 'zone', z.zoneId);
  }
  for (let ei = 0; ei < solved.elements.length; ei++) {
    const el = solved.elements[ei];
    testSpineHandles(el.ribbonSpine, 'instance', el.instanceId);
  }

  // 1b. Ribbon spine insert midpoints (only if no vertex handle is closer)
  const insertTol = handleTol * 0.9;
  const testSpineInserts = (
    rs: SolvedRibbonSpine | undefined,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
  ) => {
    if (!isInteractiveRibbonSpine(rs)) return;
    for (let i = 0; i < rs.insertMidpointsMm.length; i++) {
      const d = distVec(pointMm, rs.insertMidpointsMm[i]);
      if (d <= insertTol && (!bestHandle || d < bestHandle.dist - 0.25)) {
        bestHandle = {
          target: { kind: 'ribbon-spine-insert', ownerKind, ownerId, insertAfterIndex: i },
          dist: d,
        };
      }
    }
  };

  for (let zi = 0; zi < solved.zones.length; zi++) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    testSpineInserts(z.ribbonSpine, 'zone', z.zoneId);
  }
  for (let ei = 0; ei < solved.elements.length; ei++) {
    const el = solved.elements[ei];
    testSpineInserts(el.ribbonSpine, 'instance', el.instanceId);
  }

  // 1c. Zone perimeter / endpoint / density handles (never hijacked on legacy presets)
  const perimeterHandles: Array<keyof ZoneHandlePositions> = [
    'densityHandle',
    'arcBulge',
    'p0',
    'p1',
    'resizeRx',
    'resizeRy',
  ];
  for (let zi = 0; zi < solved.zones.length; zi++) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    const isPureCustomRibbon = Boolean(z.ribbonSpine?.isCustomSpine && z.anchorsMm.length === 0);
    if (isPureCustomRibbon || z.isSingleObject) continue;
    for (let hi = 0; hi < perimeterHandles.length; hi++) {
      const key = perimeterHandles[hi];
      const pos = z.handles[key];
      if (!pos) continue;
      const d = distVec(pointMm, pos);
      if (d <= handleTol && (!bestHandle || d < bestHandle.dist - 1e-6)) {
        bestHandle = {
          target: { kind: 'zone-handle', zoneId: z.zoneId, handle: key },
          dist: d,
        };
      }
    }
  }
  if (bestHandle) {
    if (
      bestHandle.target.kind === 'ribbon-spine-handle' ||
      bestHandle.target.kind === 'ribbon-spine-insert' ||
      bestHandle.dist <= 0.8
    ) {
      return bestHandle.target;
    }
    let closerAnchor: { target: SceneHitTarget; dist: number } | null = null;
    for (let ei = 0; ei < solved.elements.length; ei++) {
      const el = solved.elements[ei];
      const d = distVec(pointMm, el.anchorPos);
      if (d < bestHandle.dist && (!closerAnchor || d < closerAnchor.dist)) {
        closerAnchor = {
          target: { kind: 'instance-anchor', instanceId: el.instanceId },
          dist: d,
        };
      }
    }
    return closerAnchor ? closerAnchor.target : bestHandle.target;
  }

  // Priority 2: Instance rigid / semi body parts
  let bestBody: { target: SceneHitTarget; dist: number } | null = null;
  for (let ei = 0; ei < solved.elements.length; ei++) {
    const el = solved.elements[ei];
    for (let pi = 0; pi < el.parts.length; pi++) {
      const part = el.parts[pi];
      if (part.role === 'connector' || part.role === 'anchor-root') continue;
      if (part.bounds.boundsKind === 'none') continue;
      if (pointInsideBounds(pointMm, part.bounds, tol * 0.5)) {
        const d = distVec(pointMm, part.bounds.center);
        if (!bestBody || d < bestBody.dist) {
          bestBody = {
            target: { kind: 'instance-body', instanceId: el.instanceId, partId: part.partId },
            dist: d,
          };
        }
      }
    }
  }
  if (bestBody) return bestBody.target;

  // Priority 3: Instance anchor dots
  let bestAnchor: { target: SceneHitTarget; dist: number } | null = null;
  for (let ei = 0; ei < solved.elements.length; ei++) {
    const el = solved.elements[ei];
    const d = distVec(pointMm, el.anchorPos);
    if (d <= handleTol && (!bestAnchor || d < bestAnchor.dist)) {
      bestAnchor = {
        target: { kind: 'instance-anchor', instanceId: el.instanceId },
        dist: d,
      };
    }
  }
  if (bestAnchor) return bestAnchor.target;

  // Priority 4: Zone center handles
  for (let zi = 0; zi < solved.zones.length; zi++) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    if (z.isSingleObject || (z.ribbonSpine?.isCustomSpine && z.anchorsMm.length === 0)) continue;
    if (distVec(pointMm, z.handles.center) <= handleTol) {
      return { kind: 'zone-handle', zoneId: z.zoneId, handle: 'center' };
    }
  }

  // Priority 5: Interactive ribbon spine body proximity + zone body interiors
  let bestRibbonBody: { target: SceneHitTarget; dist: number } | null = null;
  const checkRibbonBody = (
    rs: SolvedRibbonSpine | undefined,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    currentBest: { target: SceneHitTarget; dist: number } | null,
  ): { target: SceneHitTarget; dist: number } | null => {
    if (!isInteractiveRibbonSpine(rs) || rs.guideCurve.length === 0) return currentBest;
    const poly = sampleGuideCurvePolyline(rs.guideCurve, 8);
    const bodyTol = Math.max(tol + 3, (rs.amplitudeMm ?? 10) * 0.6);
    const d = distToPolyline(pointMm, poly);
    if (d <= bodyTol && (!currentBest || d < currentBest.dist)) {
      return {
        target: { kind: 'ribbon-spine-body', ownerKind, ownerId },
        dist: d,
      };
    }
    return currentBest;
  };
  for (let zi = solved.zones.length - 1; zi >= 0; zi--) {
    const z = solved.zones[zi];
    if (!z.enabled) continue;
    bestRibbonBody = checkRibbonBody(z.ribbonSpine, 'zone', z.zoneId, bestRibbonBody);
  }
  for (let ei = solved.elements.length - 1; ei >= 0; ei--) {
    const el = solved.elements[ei];
    bestRibbonBody = checkRibbonBody(el.ribbonSpine, 'instance', el.instanceId, bestRibbonBody);
  }
  if (bestRibbonBody) return bestRibbonBody.target;

  for (let zi = solved.zones.length - 1; zi >= 0; zi--) {
    const z = solved.zones[zi];
    if (!z.enabled || z.isSingleObject) continue;
    if (z.shape === 'line' || z.shape === 'arc-curve') {
      if (distToPolyline(pointMm, z.worldBoundaryMm) <= tol + 2.5) {
        return { kind: 'zone-body', zoneId: z.zoneId };
      }
    } else if (pointInPolygon(pointMm, z.worldBoundaryMm)) {
      return { kind: 'zone-body', zoneId: z.zoneId };
    }
  }

  return null;
}
