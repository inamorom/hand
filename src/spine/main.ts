/**
 * hand · Spine Lab — Laboratorio Interattivo delle Regole Parametriche della Spina Pura.
 *
 * Esplora 8 paradigmi matematici e fisici di geometria pura della spina (zero wobble /
 * zero seghettatura), suddivisi in:
 * - Gruppo 1 ("Dal solo punto di partenza"): Grafici derivate & Catene, Getto iniziale,
 *   Legge estetica LAC, Elastica fisica.
 * - Gruppo 2 ("Oltre il punto di partenza"): Sterzata verso meta, Ponte tra due estremi,
 *   Tratti di forma, Corridoio fluido.
 *
 * Include editor 1D Rule-3 per i grafici delle derivate, controlli completi per catene
 * multi-tratto G0–G3 con libertà esplicita su aggancio/override, vista comparativa 2×4,
 * X-Ray Origine a 7 colori (Rule 4, spento di default) ed esportazione SVG / JSON.
 */

import './spine.css';

import type { EnvelopeKnot } from '../core/envelopes';
import type { CubicBezier, Vec2 } from '../core/types';
import {
  DEFAULT_AESTHETIC_LAW_PARAMS,
  DEFAULT_CORRIDOR_GLIDE_PARAMS,
  DEFAULT_HEAVY_ELASTICA_PARAMS,
  DEFAULT_HOMING_STEERING_PARAMS,
  DEFAULT_SHAPE_TRAITS_PARAMS,
  DEFAULT_START_JET_PARAMS,
  DEFAULT_TWO_END_BRIDGE_PARAMS,
  RAD_MM_TO_DEG_PER_CM,
  evalSpineGraph,
  generateAestheticLawSpine,
  generateCorridorGlideSpine,
  generateHeavyElasticaSpine,
  generateHomingSteeringSpine,
  generateShapeTraitsSpine,
  generateStartJetSpine,
  generateTwoEndBridgeSpine,
  registerPureSpineGenerators,
  type AestheticLawParams,
  type CorridorGlideParams,
  type HeavyElasticaParams,
  type HomingSteeringParams,
  type PureSpineResult,
  type ShapeTraitsParams,
  type SpineHandleKind,
  type SpineParadigmGroup,
  type SpineParadigmId,
  type SpineTelemetryPoint,
  type StartJetParams,
  type TwoEndBridgeParams,
} from '../core/spineRules';
import {
  DERIVATIVE_CHAIN_PRESETS,
  generateDerivativeChainSpine,
  registerDerivativeChainGenerator,
  type ChainJoinContinuity,
  type DerivativeChainParams,
  type DerivativeChainResult,
  type DerivativeDriveOrder,
  type SpineChainLink,
} from '../core/spineChains';
import {
  DEFAULT_SPINE_OVERLAY_FLAGS,
  mountSpineCanvasView,
  renderPureSpineThumbnailSvg,
  type SpineCanvasViewHandle,
  type SpineHandleDragContext,
  type SpineJunctionPatch,
  type SpineJunctionPopoverState,
  type SpineOverlayFlags,
} from './canvasView';
import {
  fitPolylineToRule3Knots,
  mountDerivativeGraphEditor,
  type DerivativeGraphEditorHandle,
  type DerivativeGraphEditorOptions,
  type GraphAnchorContext,
  type GraphChainTabItem,
  type GraphChannelId,
  type GraphEditTool,
  type GraphGhostSeries,
  type GraphPinDragEvent,
  type GraphSamplePoint,
  type ParametricGraphPin,
} from './graphEditor';
import { PROVENANCE_SPECTRUM } from '../studio/provenance';

// Ensure generators are explicitly registered in the core registry
registerPureSpineGenerators();
registerDerivativeChainGenerator();

// ---------------------------------------------------------------------------
// Constants & Metadata
// ---------------------------------------------------------------------------

type ProvCode = 'U1' | 'U2' | 'A1' | 'A2' | 'A3' | 'H1' | 'D1';
type ViewMode = 'editor' | 'compare';

const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const RAD_MM2_TO_DEG_PER_CM2 = RAD_TO_DEG * 100;

interface ParadigmMeta {
  id: SpineParadigmId;
  num: number;
  group: SpineParadigmGroup;
  title: string;
  shortTitle?: string;
  tag: string;
  description: string;
  prov: ProvCode;
  provWhy: string;
}

const PARADIGMS: readonly ParadigmMeta[] = [
  // Group 1 — Dal punto di partenza
  {
    id: 'derivative-graph-chain',
    num: 1,
    group: 'start-only',
    title: 'Grafici derivate & Catene',
    shortTitle: 'Grafici derivate',
    tag: 'θ / κ / κ′ / κ″ · G0–G3',
    description:
      'Pilota la spina dal solo punto di partenza tramite grafici 1D di angolo, curvatura, variazione o accelerazione, concatenabili fino a 6 tratti con giunzioni G0–G3.',
    prov: 'U1',
    provWhy:
      'Richiesto esplicitamente da Gio: controllare angolo, curvatura e variazione della curvatura tramite grafici 1D e catene multi-tratto dal solo punto di partenza.',
  },
  {
    id: 'start-jet',
    num: 2,
    group: 'start-only',
    title: 'Getto iniziale',
    tag: 'θ₀, κ₀, κ′₀, κ″₀, smorz.',
    description:
      'Definisce l’intera curva con parametri differenziali puri al punto di partenza: direzione, curvatura, tasso, accelerazione, smorzamento, tropismo e onda armonica.',
    prov: 'U1',
    provWhy:
      'Richiesto da Gio: controllo parametrico puramente differenziale dal solo punto di partenza senza rumore né wobble.',
  },
  {
    id: 'aesthetic-law',
    num: 3,
    group: 'start-only',
    title: 'Legge estetica LAC',
    tag: 'α: Clotoide · Nielsen · Log',
    description:
      'Un singolo esponente percettivo α spazza Clotoide (−1), Spirale di Nielsen (0), Spirale Logaritmica (+1) ed Evolvente (+2), più onde GLAC a S e Catenaria intrinseca.',
    prov: 'A1',
    provWhy:
      'Espansione SOTA (Curve Log-Estetiche di Miura / GLAC) proposta per generare archi e spirali calligrafiche con curvatura monotona e un solo parametro espressivo α.',
  },
  {
    id: 'heavy-elastica',
    num: 4,
    group: 'start-only',
    title: 'Elastica fisica',
    tag: 'Stelo EI·r⁴, peso, vento',
    description:
      'Equilibrio fisico reale di uno stelo botanico rastremato (rigidezza proporzionale a r⁴) incastrato alla radice e piegato da peso del fiore, peso proprio e vento.',
    prov: 'A1',
    provWhy:
      'Espansione SOTA proposta: solver BVP elastico per steli botanici naturali controllati da forze fisiche reali dal solo punto di incastro.',
  },
  // Group 2 — Oltre il punto di partenza
  {
    id: 'homing-steering',
    num: 5,
    group: 'beyond-start',
    title: 'Sterzata verso meta',
    tag: 'Attrattore · orbita',
    description:
      'Parte libera dal punto di lancio e sterza fluidamente verso un bersaglio trascinabile nello spazio, con agilità, smorzamento e tendenza all’orbita.',
    prov: 'A1',
    provWhy:
      'Paradigma SOTA proposto oltre la sola partenza: controllo per attrattore spaziale interattivo con dinamica di sterzata smorzata.',
  },
  {
    id: 'two-end-bridge',
    num: 6,
    group: 'beyond-start',
    title: 'Ponte tra due estremi',
    tag: 'MVC G2 · Hobby · Biarco',
    description:
      'Collega partenza e arrivo (trascinabile) tramite angoli ai capi, tensione, asimmetria e pancia centrale senza manipolare maniglie Bézier.',
    prov: 'A2',
    provWhy:
      'Motore matematico dell’architettura hand (MVC G2, spline di Hobby 1986 e Biarco) per raccordi puliti tra due capi orientati.',
  },
  {
    id: 'shape-traits',
    num: 7,
    group: 'beyond-start',
    title: 'Tratti di forma',
    tag: 'Freccia, picco, pienezza, S',
    description:
      'Descrive la spina per qualità visive immediate — apertura, freccia, posizione del picco, pienezza, onda S e ricciolo in punta — senza pensare a maniglie.',
    prov: 'A1',
    provWhy:
      'Paradigma percettivo SOTA proposto: parametri visivi di alto livello per sagomare archi, foglie e volute in modo diretto.',
  },
  {
    id: 'corridor-glide',
    num: 8,
    group: 'beyond-start',
    title: 'Corridoio fluido',
    tag: 'Fascia con pareti elastiche',
    description:
      'La spina scorre dentro un corridoio curvo a pareti elastiche: può flettersi e rimbalzare morbidamente restando sempre entro la fascia spaziale.',
    prov: 'A1',
    provWhy:
      'Paradigma spaziale proposto oltre la sola partenza: vincolo morbido a barriera elastica dentro una fascia orientata.',
  },
] as const;

const PARADIGM_MAP: Record<SpineParadigmId, ParadigmMeta> = PARADIGMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SpineParadigmId, ParadigmMeta>,
);

interface DriveOrderSpec {
  id: DerivativeDriveOrder;
  short: string;
  btnLabel: string;
  title: string;
  subtitle: string;
  unit: string;
  yMin: number;
  yMax: number;
  safeScale: number;
}

const DRIVE_ORDER_SPECS: readonly DriveOrderSpec[] = [
  {
    id: 'angle',
    short: 'θ',
    btnLabel: 'Angolo θ',
    title: 'Angolo θ(u)',
    subtitle: 'Direzione tangente lungo il tratto',
    unit: '°',
    yMin: -180,
    yMax: 180,
    safeScale: 90,
  },
  {
    id: 'curvature',
    short: 'κ',
    btnLabel: 'Curvatura κ',
    title: 'Curvatura κ(u)',
    subtitle: 'Piegamento locale (+ sinistra, − destra)',
    unit: '°/cm',
    yMin: -60,
    yMax: 60,
    safeScale: 45,
  },
  {
    id: 'curvature-rate',
    short: 'κ′',
    btnLabel: 'Variazione κ′',
    title: 'Variazione κ′(u)',
    subtitle: 'Tasso di variazione della curvatura',
    unit: '°/cm²',
    yMin: -25,
    yMax: 25,
    safeScale: 16,
  },
  {
    id: 'curvature-accel',
    short: 'κ″',
    btnLabel: 'Accel. κ″',
    title: 'Accelerazione κ″(u)',
    subtitle: 'Accelerazione della piega d²κ/ds²',
    unit: '°/cm³',
    yMin: -15,
    yMax: 15,
    safeScale: 8,
  },
] as const;

const DRIVE_SPEC_MAP: Record<DerivativeDriveOrder, DriveOrderSpec> = DRIVE_ORDER_SPECS.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<DerivativeDriveOrder, DriveOrderSpec>,
);

const JOIN_CONTINUITIES: readonly {
  id: ChainJoinContinuity;
  label: string;
  title: string;
}[] = [
  { id: 'G0', label: 'G0', title: 'Spigolo vivo con angolo di deviazione esplicito' },
  { id: 'G1', label: 'G1', title: 'Tangente θ continua, curvatura κ libera o azzerata' },
  { id: 'G2', label: 'G2', title: 'Tangente θ e curvatura κ continue alla giunzione' },
  { id: 'G3', label: 'G3', title: 'Continuità liscia di θ, κ e variazione κ′' },
] as const;

const CHAIN_PRESET_SHORT_LABELS: Record<string, string> = {
  'chain-g2-g0-g3': 'Catena G2→G0→G3',
  'straight-to-bend': 'Dritto → Curva',
  'accelerating-hook': 'Uncino κ′',
  's-wave-kappa-rate': 'Onda S (κ′)',
  'teardrop-loop': 'Occhiello κ',
  'stem-to-curl-g3': 'Gambo → Riccio G3',
};

const CHAIN_PRESET_ORDER: readonly string[] = [
  'straight-to-bend',
  'accelerating-hook',
  's-wave-kappa-rate',
  'teardrop-loop',
  'stem-to-curl-g3',
  'chain-g2-g0-g3',
];

// ---------------------------------------------------------------------------
// Curated Presets for the Other 7 Paradigms
// ---------------------------------------------------------------------------

interface NamedPreset<T> {
  key: string;
  label: string;
  params: T;
}

const START_JET_PRESETS: readonly NamedPreset<StartJetParams>[] = [
  {
    key: 'germoglio-spirale',
    label: 'Germoglio spirale',
    params: {
      ...DEFAULT_START_JET_PARAMS,
      lengthMm: 78,
      startAngleDeg: 78,
      kappa0DegPerCm: 8,
      kappaRateDegPerCm2: 14,
      kappaAccelDegPerCm3: -4,
      expDecay: 0,
      leanPull: 0,
      swayAmpDegPerCm: 0,
    },
  },
  {
    key: 'frusta-s',
    label: 'Frusta a S (κ″)',
    params: {
      ...DEFAULT_START_JET_PARAMS,
      lengthMm: 95,
      startAngleDeg: 62,
      kappa0DegPerCm: 36,
      kappaRateDegPerCm2: -22,
      kappaAccelDegPerCm3: 2.5,
      expDecay: 0.4,
      leanPull: 0,
      swayAmpDegPerCm: 0,
    },
  },
  {
    key: 'tropismo-vento',
    label: 'Stelo nel vento',
    params: {
      ...DEFAULT_START_JET_PARAMS,
      lengthMm: 105,
      startAngleDeg: 88,
      kappa0DegPerCm: 4,
      kappaRateDegPerCm2: 3,
      kappaAccelDegPerCm3: 0,
      expDecay: 0.8,
      leanAngleDeg: 18,
      leanPull: 1.45,
      swayAmpDegPerCm: 0,
    },
  },
  {
    key: 'viticcio-armonico',
    label: 'Viticcio armonico',
    params: {
      ...DEFAULT_START_JET_PARAMS,
      lengthMm: 118,
      startAngleDeg: 82,
      kappa0DegPerCm: 4,
      kappaRateDegPerCm2: 1,
      kappaAccelDegPerCm3: 0,
      expDecay: 0.3,
      leanAngleDeg: 90,
      leanPull: 0.2,
      swayAmpDegPerCm: 28,
      swayCycles: 1.6,
      swayGrowth: 0.9,
    },
  },
];

const AESTHETIC_LAW_PRESETS: readonly NamedPreset<AestheticLawParams>[] = [
  {
    key: 'clotoide-eulero',
    label: 'Clotoide (α = −1)',
    params: {
      ...DEFAULT_AESTHETIC_LAW_PARAMS,
      law: 'log-aesthetic',
      lengthMm: 86,
      startAngleDeg: 75,
      alpha: -1,
      kappaStartDegPerCm: 4,
      kappaEndDegPerCm: 52,
    },
  },
  {
    key: 'spirale-log',
    label: 'Spirale log (α = +1)',
    params: {
      ...DEFAULT_AESTHETIC_LAW_PARAMS,
      law: 'log-aesthetic',
      lengthMm: 92,
      startAngleDeg: 58,
      alpha: 1,
      kappaStartDegPerCm: 8,
      kappaEndDegPerCm: 64,
    },
  },
  {
    key: 'glac-onda-s',
    label: 'Onda GLAC a S',
    params: {
      ...DEFAULT_AESTHETIC_LAW_PARAMS,
      law: 'glac-s',
      lengthMm: 98,
      startAngleDeg: 35,
      alpha: 0.4,
      kappaStartDegPerCm: 46,
      kappaEndDegPerCm: 42,
      inflectionU: 0.48,
    },
  },
  {
    key: 'catenaria-arco',
    label: 'Arco catenaria',
    params: {
      ...DEFAULT_AESTHETIC_LAW_PARAMS,
      law: 'intrinsic-catenary',
      lengthMm: 96,
      startAngleDeg: -58,
      kappaStartDegPerCm: 10,
      catenaryParamMm: 22,
    },
  },
];

const HEAVY_ELASTICA_PRESETS: readonly NamedPreset<HeavyElasticaParams>[] = [
  {
    key: 'stelo-fiorito',
    label: 'Stelo fiorito',
    params: {
      ...DEFAULT_HEAVY_ELASTICA_PARAMS,
      lengthMm: 86,
      rootAngleDeg: 84,
      stiffness: 1.35,
      taperRatio: 0.4,
      tipLoad: 1.45,
      selfWeight: 0.55,
      windForce: 0.25,
      windAngleDeg: 0,
    },
  },
  {
    key: 'arco-ricadente',
    label: 'Arco ricadente',
    params: {
      ...DEFAULT_HEAVY_ELASTICA_PARAMS,
      lengthMm: 112,
      rootAngleDeg: 88,
      stiffness: 0.72,
      taperRatio: 0.3,
      tipLoad: 2.35,
      selfWeight: 1.15,
      windForce: 0.35,
      windAngleDeg: -10,
    },
  },
  {
    key: 'giunco-vento',
    label: 'Giunco al vento',
    params: {
      ...DEFAULT_HEAVY_ELASTICA_PARAMS,
      lengthMm: 98,
      rootAngleDeg: 90,
      stiffness: 1.65,
      taperRatio: 0.48,
      tipLoad: 0.2,
      selfWeight: 0.45,
      windForce: 2.2,
      windAngleDeg: 0,
    },
  },
  {
    key: 'stelo-vigoroso',
    label: 'Stelo vigoroso',
    params: {
      ...DEFAULT_HEAVY_ELASTICA_PARAMS,
      lengthMm: 80,
      rootAngleDeg: 76,
      stiffness: 3.1,
      taperRatio: 0.65,
      tipLoad: 0.7,
      selfWeight: 0.35,
      windForce: 0,
      windAngleDeg: 0,
    },
  },
];

const HOMING_STEERING_PRESETS: readonly NamedPreset<HomingSteeringParams>[] = [
  {
    key: 'aggancio-morbido',
    label: 'Aggancio morbido',
    params: {
      ...DEFAULT_HOMING_STEERING_PARAMS,
      maxLengthMm: 118,
      startAngleDeg: 110,
      kappa0DegPerCm: 4,
      targetX: 52,
      targetY: 36,
      turnAgility: 1.5,
      damping: 1.2,
      orbitBias: 0.32,
      stopRadiusMm: 2.5,
    },
  },
  {
    key: 'orbita-spirale',
    label: 'Orbita a spirale',
    params: {
      ...DEFAULT_HOMING_STEERING_PARAMS,
      maxLengthMm: 195,
      startAngleDeg: 82,
      kappa0DegPerCm: 2,
      targetX: 42,
      targetY: 42,
      turnAgility: 2.1,
      damping: 0.85,
      orbitBias: 0.88,
      stopRadiusMm: 2.0,
    },
  },
  {
    key: 'rientro-s',
    label: 'Rientro ad S',
    params: {
      ...DEFAULT_HOMING_STEERING_PARAMS,
      maxLengthMm: 145,
      startAngleDeg: -45,
      kappa0DegPerCm: -18,
      targetX: 58,
      targetY: 46,
      turnAgility: 1.85,
      damping: 1.05,
      orbitBias: -0.25,
      stopRadiusMm: 2.5,
    },
  },
  {
    key: 'scatto-diretto',
    label: 'Scatto diretto',
    params: {
      ...DEFAULT_HOMING_STEERING_PARAMS,
      maxLengthMm: 110,
      startAngleDeg: 145,
      kappa0DegPerCm: 0,
      targetX: 64,
      targetY: 22,
      turnAgility: 2.8,
      damping: 2.1,
      orbitBias: 0,
      stopRadiusMm: 2.0,
    },
  },
];

const TWO_END_BRIDGE_PRESETS: readonly NamedPreset<TwoEndBridgeParams>[] = [
  {
    key: 'legatura-mvc',
    label: 'Legatura B1 (MVC)',
    params: {
      ...DEFAULT_TWO_END_BRIDGE_PARAMS,
      solver: 'mvc-g2',
      spanMm: 74,
      heightOffsetMm: 16,
      startAngleDeg: 58,
      endAngleDeg: -32,
      tension: 1.0,
      asymmetry: 0,
      bulgeMm: 0,
    },
  },
  {
    key: 'onda-hobby',
    label: 'Onda S (Hobby)',
    params: {
      ...DEFAULT_TWO_END_BRIDGE_PARAMS,
      solver: 'hobby-g2',
      spanMm: 86,
      heightOffsetMm: 22,
      startAngleDeg: 78,
      endAngleDeg: 74,
      tension: 1.05,
      asymmetry: -0.1,
      bulgeMm: 0,
    },
  },
  {
    key: 'arco-pieno',
    label: 'Arco pieno',
    params: {
      ...DEFAULT_TWO_END_BRIDGE_PARAMS,
      solver: 'hobby-g2',
      spanMm: 78,
      heightOffsetMm: 6,
      startAngleDeg: 68,
      endAngleDeg: -65,
      tension: 0.85,
      asymmetry: 0.14,
      bulgeMm: 24,
    },
  },
  {
    key: 'biarco-fluido',
    label: 'Biarco fluido',
    params: {
      ...DEFAULT_TWO_END_BRIDGE_PARAMS,
      solver: 'biarc',
      spanMm: 82,
      heightOffsetMm: -14,
      startAngleDeg: 45,
      endAngleDeg: 25,
      tension: 1.0,
      asymmetry: 0.18,
      bulgeMm: 0,
    },
  },
];

const SHAPE_TRAITS_PRESETS: readonly NamedPreset<ShapeTraitsParams>[] = [
  {
    key: 'foglia-riccio',
    label: 'Foglia con riccio',
    params: {
      ...DEFAULT_SHAPE_TRAITS_PARAMS,
      spanMm: 80,
      archHeightMm: 26,
      apexU: 0.44,
      fullness: 0.85,
      sWave: 0.35,
      tipCurlDeg: 40,
    },
  },
  {
    key: 'arco-slanciato',
    label: 'Arco slanciato',
    params: {
      ...DEFAULT_SHAPE_TRAITS_PARAMS,
      spanMm: 76,
      archHeightMm: 38,
      apexU: 0.38,
      fullness: 0.45,
      sWave: 0,
      tipCurlDeg: 0,
    },
  },
  {
    key: 'onda-calligrafica',
    label: 'Onda calligrafica',
    params: {
      ...DEFAULT_SHAPE_TRAITS_PARAMS,
      spanMm: 94,
      archHeightMm: 28,
      apexU: 0.34,
      fullness: 1.05,
      sWave: 0.92,
      tipCurlDeg: -25,
    },
  },
  {
    key: 'voluta-punta',
    label: 'Voluta in punta',
    params: {
      ...DEFAULT_SHAPE_TRAITS_PARAMS,
      spanMm: 82,
      archHeightMm: 24,
      apexU: 0.42,
      fullness: 1.2,
      sWave: 0.25,
      tipCurlDeg: 145,
    },
  },
];

const CORRIDOR_GLIDE_PRESETS: readonly NamedPreset<CorridorGlideParams>[] = [
  {
    key: 'scorrimento-dolce',
    label: 'Scorrimento dolce',
    params: {
      ...DEFAULT_CORRIDOR_GLIDE_PARAMS,
      lengthMm: 112,
      corridorWidthMm: 22,
      corridorBendDeg: 28,
      launchAngleDeg: 38,
      naturalTurnDegPerCm: 4,
      wallStiffness: 1.8,
    },
  },
  {
    key: 'serpentina-stretta',
    label: 'Serpentina stretta',
    params: {
      ...DEFAULT_CORRIDOR_GLIDE_PARAMS,
      lengthMm: 148,
      corridorWidthMm: 14,
      corridorBendDeg: 0,
      launchAngleDeg: 52,
      naturalTurnDegPerCm: 0,
      wallStiffness: 3.1,
    },
  },
  {
    key: 'ansa-canale',
    label: 'Ansa nel canale',
    params: {
      ...DEFAULT_CORRIDOR_GLIDE_PARAMS,
      lengthMm: 135,
      corridorWidthMm: 24,
      corridorBendDeg: 95,
      launchAngleDeg: -35,
      naturalTurnDegPerCm: 6,
      wallStiffness: 2.2,
    },
  },
  {
    key: 'deriva-libera',
    label: 'Deriva libera',
    params: {
      ...DEFAULT_CORRIDOR_GLIDE_PARAMS,
      lengthMm: 120,
      corridorWidthMm: 44,
      corridorBendDeg: -50,
      launchAngleDeg: 45,
      naturalTurnDegPerCm: -10,
      wallStiffness: 1.1,
    },
  },
];

// ---------------------------------------------------------------------------
// State & Cloning Helpers
// ---------------------------------------------------------------------------

interface AllParadigmParams {
  'derivative-graph-chain': DerivativeChainParams;
  'start-jet': StartJetParams;
  'aesthetic-law': AestheticLawParams;
  'heavy-elastica': HeavyElasticaParams;
  'homing-steering': HomingSteeringParams;
  'two-end-bridge': TwoEndBridgeParams;
  'shape-traits': ShapeTraitsParams;
  'corridor-glide': CorridorGlideParams;
}

interface SpineLabState {
  activeParadigm: SpineParadigmId;
  mode: ViewMode;
  inspectorOpen: boolean;
  provenanceView: boolean;
  provFilter: string;
  overlays: SpineOverlayFlags;
  selectedLinkIndex: number;
  activeGraphChannel: GraphChannelId;
  hoverU: number | null;
  params: AllParadigmParams;
  activePresets: Record<SpineParadigmId, string | null>;
}

export interface SpineLabQaHandleInfo {
  id: string;
  kind: SpineHandleKind;
  pos: Vec2;
  anchor: Vec2;
  hint: string;
  valueText?: string;
  paramKeys?: string[];
  dormant?: boolean;
}

export interface SpineLabQaApi {
  setParadigm(id: SpineParadigmId): void;
  setMode(mode: ViewMode): void;
  setInspectorOpen(open: boolean): void;
  setViewMenuOpen(open: boolean): void;
  setProvenanceView(on: boolean, filter?: string): void;
  setOverlay(key: keyof SpineOverlayFlags, value: boolean): void;
  selectPreset(presetKey: string): void;
  setGraphChannel(channel: GraphChannelId): void;
  setGraphTool(tool: GraphEditTool): void;
  unlockToFreeGraph(): void;
  openJunctionPopover(linkIndex: number): void;
  getHandles(): SpineLabQaHandleInfo[];
  undo(): boolean;
  redo(): boolean;
  getState(): {
    activeParadigm: SpineParadigmId;
    mode: ViewMode;
    inspectorOpen: boolean;
    provenanceView: boolean;
    provFilter: string;
    overlays: SpineOverlayFlags;
    activePresets: Record<SpineParadigmId, string | null>;
    selectedLinkIndex: number;
    activeGraphChannel: GraphChannelId;
    params: AllParadigmParams;
    stats: {
      arcLengthMm: number;
      maxAbsKappaDegPerCm: number;
      totalTurningDeg: number;
      inflections: number;
      cubicSegments: number;
    };
  };
}

declare global {
  interface Window {
    __SPINE_LAB__?: SpineLabQaApi;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngleRad(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function wrapDeg(deg: number): number {
  let d = (((deg + 180) % 360) + 360) % 360 - 180;
  if (d === -180 && deg > 0) d = 180;
  return d;
}

function dot2(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

function sub2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

function roundTo5(v: number): number {
  return Math.round(v / 5) * 5;
}

function cloneKnots(knots: EnvelopeKnot[]): EnvelopeKnot[] {
  return knots.map((k) => ({ ...k }));
}

function cloneLink(link: SpineChainLink): SpineChainLink {
  return {
    ...link,
    knots: cloneKnots(link.knots),
  };
}

function cloneChainParams(p: DerivativeChainParams): DerivativeChainParams {
  return {
    startAngleDeg: p.startAngleDeg,
    links: p.links.map(cloneLink),
  };
}

function cloneAllParams(p: AllParadigmParams): AllParadigmParams {
  return {
    'derivative-graph-chain': cloneChainParams(p['derivative-graph-chain']),
    'start-jet': { ...p['start-jet'] },
    'aesthetic-law': { ...p['aesthetic-law'] },
    'heavy-elastica': { ...p['heavy-elastica'] },
    'homing-steering': { ...p['homing-steering'] },
    'two-end-bridge': { ...p['two-end-bridge'] },
    'shape-traits': { ...p['shape-traits'] },
    'corridor-glide': { ...p['corridor-glide'] },
  };
}

function formatNum(v: number, decimals = 1, signed = false): string {
  const clean = Math.abs(v) < Math.pow(10, -(decimals + 1)) ? 0 : v;
  const prefix = signed && clean > 0 ? '+' : '';
  return `${prefix}${clean.toFixed(decimals)}`;
}

function setProv(el: HTMLElement, code: ProvCode, why: string, inline = false): void {
  el.setAttribute('data-prov', code);
  el.setAttribute('data-prov-badge', code);
  el.setAttribute('data-prov-why', why);
  el.setAttribute('data-prov-reason', why);
  if (inline) {
    el.setAttribute('data-prov-inline', 'true');
  } else {
    el.removeAttribute('data-prov-inline');
  }
}

function resolveAnchorFlag(link: SpineChainLink): boolean {
  if (typeof link.anchorGraphToJoin === 'boolean') return link.anchorGraphToJoin;
  if (link.joinContinuity === 'G2' || link.joinContinuity === 'G3') return true;
  if (link.joinContinuity === 'G1' && link.driveOrder === 'angle') return true;
  return false;
}

function remapKnotsForDriveOrder(
  knots: EnvelopeKnot[],
  oldOrder: DerivativeDriveOrder,
  newOrder: DerivativeDriveOrder,
): EnvelopeKnot[] {
  if (oldOrder === newOrder) return cloneKnots(knots);
  const oldSpec = DRIVE_SPEC_MAP[oldOrder];
  const newSpec = DRIVE_SPEC_MAP[newOrder];
  const ratio = newSpec.safeScale / oldSpec.safeScale;
  const decimals = newSpec.yMax <= 20 ? 1 : 0;
  const factor = Math.pow(10, decimals);

  return knots.map((k) => {
    const scaledV = clamp(
      Math.round(k.v * ratio * factor) / factor,
      newSpec.yMin,
      newSpec.yMax,
    );
    const next: EnvelopeKnot = {
      ...k,
      v: scaledV,
    };
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) {
      next.slope = Math.round(k.slope * ratio * 100) / 100;
    }
    if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) {
      next.outSlope = Math.round(k.outSlope * ratio * 100) / 100;
    }
    return next;
  });
}

function computeGraphYBounds(
  order: DerivativeDriveOrder,
  knots: EnvelopeKnot[],
  anchorContext?: GraphAnchorContext | null,
): { yMin: number; yMax: number } {
  const spec = DRIVE_SPEC_MAP[order];
  let maxAbs = spec.yMax;
  const sc = anchorContext ? anchorContext.scale : 1;
  const sh = anchorContext ? anchorContext.effectiveShift : 0;
  for (const k of knots) {
    const av = Math.max(Math.abs(k.v), Math.abs(sc * k.v + sh));
    if (av > maxAbs) {
      maxAbs = Math.ceil(av / 5) * 5;
    }
  }
  if (anchorContext && Number.isFinite(anchorContext.incomingValue)) {
    const incAbs = Math.abs(anchorContext.incomingValue);
    if (incAbs > maxAbs) {
      maxAbs = Math.ceil(incAbs / 5) * 5;
    }
  }
  return { yMin: -maxAbs, yMax: maxAbs };
}

function evalLacMag(u: number, kA: number, kB: number, alpha: number): number {
  const a = Math.max(1e-4, Math.abs(kA));
  const b = Math.max(1e-4, Math.abs(kB));
  if (Math.abs(alpha) < 1e-3) {
    return a * Math.pow(b / a, u);
  }
  const pA = Math.pow(a, -alpha);
  const pB = Math.pow(b, -alpha);
  const interp = Math.max(1e-9, pA + (pB - pA) * u);
  return Math.pow(interp, -1 / alpha);
}

function solveLacAlphaFromMidKappa(
  kStart: number,
  kEnd: number,
  targetAbsK: number,
  fallbackAlpha: number,
  dv: number,
): number {
  if (kStart * kEnd <= 0 || Math.abs(kStart - kEnd) < 2) {
    return clamp(round2(fallbackAlpha + dv * 0.08), -2, 2.5);
  }
  let lo = -2;
  let hi = 2.5;
  const fLo = evalLacMag(0.5, kStart, kEnd, lo);
  const fHi = evalLacMag(0.5, kStart, kEnd, hi);
  const target = Math.max(1e-4, Math.abs(targetAbsK));
  if (target >= fLo) return lo;
  if (target <= fHi) return hi;
  // evalLacMag(0.5, a, b, alpha) is strictly decreasing in alpha for a !== b
  for (let iter = 0; iter < 16; iter++) {
    const mid = 0.5 * (lo + hi);
    const fMid = evalLacMag(0.5, kStart, kEnd, mid);
    if (fMid > target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return clamp(round2(0.5 * (lo + hi)), -2, 2.5);
}

function unwrapTelemetryAnglesDeg(pts: readonly SpineTelemetryPoint[]): number[] {
  if (pts.length === 0) return [];
  const out: number[] = new Array(pts.length);
  let acc = pts[0].thetaRad;
  out[0] = acc * RAD_TO_DEG;
  for (let i = 1; i < pts.length; i++) {
    acc += wrapAngleRad(pts[i].thetaRad - pts[i - 1].thetaRad);
    out[i] = acc * RAD_TO_DEG;
  }
  return out;
}

function buildTelemetryChannelSeries(
  pts: readonly SpineTelemetryPoint[],
  normalizeLocalU: boolean,
  maxPoints = 160,
): Record<GraphChannelId, GraphSamplePoint[]> {
  const n = pts.length;
  if (n === 0) {
    return { theta: [], kappa: [], dkappa: [] };
  }
  const unwrapped = unwrapTelemetryAnglesDeg(pts);
  const s0 = pts[0].sMm;
  const sLen = Math.max(1e-6, pts[n - 1].sMm - s0);
  const stride = Math.max(1, Math.floor(n / maxPoints));

  const theta: GraphSamplePoint[] = [];
  const kappa: GraphSamplePoint[] = [];
  const dkappa: GraphSamplePoint[] = [];

  const pushAt = (i: number) => {
    const pt = pts[i];
    const u = normalizeLocalU ? clamp((pt.sMm - s0) / sLen, 0, 1) : clamp(pt.u, 0, 1);
    theta.push({ u, v: unwrapped[i] });
    kappa.push({ u, v: pt.kappa * RAD_MM_TO_DEG_PER_CM });
    dkappa.push({ u, v: pt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2 });
  };

  for (let i = 0; i < n; i += stride) {
    pushAt(i);
  }
  if ((n - 1) % stride !== 0) {
    pushAt(n - 1);
  }
  return { theta, kappa, dkappa };
}

function evalSeriesAtU(samples: readonly GraphSamplePoint[], uRaw: number): number {
  const n = samples.length;
  if (n === 0) return 0;
  if (n === 1) return samples[0].v;
  const u = clamp(uRaw, 0, 1);
  if (u <= samples[0].u) return samples[0].v;
  if (u >= samples[n - 1].u) return samples[n - 1].v;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const f = clamp((u - a.u) / Math.max(1e-9, b.u - a.u), 0, 1);
  return a.v + (b.v - a.v) * f;
}

function findPeakAbsU(
  samples: readonly GraphSamplePoint[],
  minU: number,
  maxU: number,
  fallbackU: number,
): number {
  let bestU = fallbackU;
  let bestAbs = 0;
  for (const pt of samples) {
    if (pt.u < minU || pt.u > maxU) continue;
    const av = Math.abs(pt.v);
    if (av > bestAbs) {
      bestAbs = av;
      bestU = pt.u;
    }
  }
  return bestAbs > 0.25 ? bestU : fallbackU;
}

function computePinChannelYBounds(
  channel: GraphChannelId,
  samples: readonly GraphSamplePoint[],
  pins: readonly ParametricGraphPin[],
): { yMin: number; yMax: number } {
  if (channel === 'theta') {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of samples) {
      if (!Number.isFinite(s.v)) continue;
      if (s.v < lo) lo = s.v;
      if (s.v > hi) hi = s.v;
    }
    for (const pin of pins) {
      if (!Number.isFinite(pin.v)) continue;
      if (pin.v < lo) lo = pin.v;
      if (pin.v > hi) hi = pin.v;
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      return { yMin: -90, yMax: 90 };
    }
    const span = hi - lo;
    const pad = Math.max(20, span * 0.25);
    let yMin = Math.floor((lo - pad) / 5) * 5;
    let yMax = Math.ceil((hi + pad) / 5) * 5;
    if (yMax - yMin < 60) {
      const mid = 0.5 * (yMin + yMax);
      yMin = Math.floor((mid - 35) / 5) * 5;
      yMax = Math.ceil((mid + 35) / 5) * 5;
    }
    return { yMin, yMax };
  }

  let maxAbs = channel === 'kappa' ? 24 : 12;
  for (const s of samples) {
    if (Number.isFinite(s.v)) maxAbs = Math.max(maxAbs, Math.abs(s.v) * 1.25);
  }
  for (const pin of pins) {
    if (Number.isFinite(pin.v)) maxAbs = Math.max(maxAbs, Math.abs(pin.v) * 1.25);
  }
  const nice = Math.ceil(maxAbs / 5) * 5;
  return { yMin: -nice, yMax: nice };
}

function channelDisplayMeta(channel: GraphChannelId): {
  label: string;
  unit: string;
  signed: boolean;
} {
  switch (channel) {
    case 'theta':
      return { label: 'Angolo θ(u)', unit: '°', signed: false };
    case 'kappa':
      return { label: 'Curvatura κ(u)', unit: '°/cm', signed: true };
    case 'dkappa':
      return { label: 'Variazione κ′(u)', unit: '°/cm²', signed: false };
  }
}

function makeGhostsExcluding(
  series: Record<GraphChannelId, GraphSamplePoint[]>,
  exclude: GraphChannelId | null,
): GraphGhostSeries[] {
  const order: GraphChannelId[] = ['theta', 'kappa', 'dkappa'];
  const out: GraphGhostSeries[] = [];
  for (const ch of order) {
    if (ch === exclude) continue;
    const meta = channelDisplayMeta(ch);
    out.push({
      channel: ch,
      label: meta.label,
      unit: meta.unit,
      samples: series[ch],
      visible: true,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Spine Computation & Vector SVG Export
// ---------------------------------------------------------------------------

function computePureSpine(
  id: SpineParadigmId,
  params: AllParadigmParams,
  selectedLinkIndex = 0,
): PureSpineResult {
  switch (id) {
    case 'derivative-graph-chain':
      return generateDerivativeChainSpine(params['derivative-graph-chain'], selectedLinkIndex);
    case 'start-jet':
      return generateStartJetSpine(params['start-jet']);
    case 'aesthetic-law':
      return generateAestheticLawSpine(params['aesthetic-law']);
    case 'heavy-elastica':
      return generateHeavyElasticaSpine(params['heavy-elastica']);
    case 'homing-steering':
      return generateHomingSteeringSpine(params['homing-steering']);
    case 'two-end-bridge':
      return generateTwoEndBridgeSpine(params['two-end-bridge']);
    case 'shape-traits':
      return generateShapeTraitsSpine(params['shape-traits']);
    case 'corridor-glide':
      return generateCorridorGlideSpine(params['corridor-glide']);
  }
}

function buildExportSvg(result: PureSpineResult): string {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const pushPt = (p: Vec2) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };

  for (const seg of result.spine) {
    pushPt(seg.p0);
    pushPt(seg.p1);
    pushPt(seg.p2);
    pushPt(seg.p3);
  }
  for (const t of result.telemetry) {
    pushPt({ x: t.x, y: t.y });
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = 0;
    maxX = 60;
    minY = 0;
    maxY = 60;
  }

  const pad = 8;
  const width = Math.max(20, maxX - minX + pad * 2);
  const height = Math.max(20, maxY - minY + pad * 2);
  const toX = (wx: number) => wx - minX + pad;
  const toY = (wy: number) => maxY - wy + pad;

  const buildPath = (spine: CubicBezier[]): string => {
    let d = '';
    for (let i = 0; i < spine.length; i++) {
      const seg = spine[i];
      const prev = i > 0 ? spine[i - 1] : null;
      const connected =
        prev !== null && Math.hypot(seg.p0.x - prev.p3.x, seg.p0.y - prev.p3.y) < 1e-2;
      if (!connected) {
        d += `M${toX(seg.p0.x).toFixed(3)} ${toY(seg.p0.y).toFixed(3)}`;
      }
      d += ` C${toX(seg.p1.x).toFixed(3)} ${toY(seg.p1.y).toFixed(3)} ${toX(seg.p2.x).toFixed(3)} ${toY(seg.p2.y).toFixed(3)} ${toX(seg.p3.x).toFixed(3)} ${toY(seg.p3.y).toFixed(3)}`;
    }
    return d.trim();
  };

  const d = buildPath(result.spine);
  const maxK = (result.maxAbsKappa * RAD_MM_TO_DEG_PER_CM).toFixed(2);
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" width="${width.toFixed(2)}mm" height="${height.toFixed(2)}mm">`,
    `  <!-- hand Spine Lab · paradigm=${result.paradigmId} · L=${result.arcLengthMm.toFixed(2)}mm · max|kappa|=${maxK}deg/cm -->`,
    `  <rect x="0" y="0" width="100%" height="100%" fill="#FFFFFF"/>`,
    `  <path d="${d}" fill="none" stroke="#111214" stroke-width="0.65" stroke-linecap="round" stroke-linejoin="round"/>`,
    `</svg>`,
  ].join('\n');
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// UI Slider & Section Builders
// ---------------------------------------------------------------------------

interface SliderConfig {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  signed?: boolean;
  formatValue?: (v: number) => string;
  onChange: (next: number) => void;
}

interface BoundSlider {
  wrap: HTMLElement;
  input: HTMLInputElement;
  valueEl: HTMLElement;
  format: (v: number) => string;
}

interface Tier3Tracker {
  detailsEl: HTMLDetailsElement;
  isModified: () => boolean;
}

function createSliderControl(
  cfg: SliderConfig,
  registry?: Map<string, BoundSlider>,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'spine-control';
  wrap.dataset.paramKey = cfg.key;

  const row = document.createElement('div');
  row.className = 'spine-control-row';

  const labelEl = document.createElement('label');
  labelEl.className = 'spine-control-label';
  const inputId = `spine-ctrl-${cfg.key}-${Math.random().toString(36).slice(2, 6)}`;
  labelEl.htmlFor = inputId;
  labelEl.textContent = cfg.label;

  const decimals = cfg.decimals ?? (cfg.step < 0.1 ? 2 : cfg.step < 1 ? 1 : 0);
  const unitSuffix = cfg.unit ? ` ${cfg.unit}` : '';
  const fmt =
    cfg.formatValue ??
    ((v: number) => `${formatNum(v, decimals, cfg.signed ?? false)}${unitSuffix}`);

  const valEl = document.createElement('span');
  valEl.className = 'spine-control-value';
  valEl.textContent = fmt(cfg.value);

  row.append(labelEl, valEl);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'spine-slider';
  input.min = String(cfg.min);
  input.max = String(cfg.max);
  input.step = String(cfg.step);
  input.value = String(cfg.value);

  input.addEventListener('input', () => {
    const next = Number(input.value);
    if (!Number.isFinite(next)) return;
    valEl.textContent = fmt(next);
    cfg.onChange(next);
  });

  if (registry) {
    registry.set(cfg.key, { wrap, input, valueEl: valEl, format: fmt });
  }

  wrap.append(row, input);
  return wrap;
}

function createSection(
  title: string,
  prov?: { code: ProvCode; why: string },
  rightNode?: HTMLElement,
): { section: HTMLElement; body: HTMLElement } {
  const section = document.createElement('section');
  section.className = 'spine-section';
  if (prov) {
    setProv(section, prov.code, prov.why, false);
  }

  const head = document.createElement('div');
  head.className = 'spine-section-head';

  const titleEl = document.createElement('h3');
  titleEl.className = 'spine-section-title';
  titleEl.textContent = title;
  head.append(titleEl);
  if (rightNode) {
    head.append(rightNode);
  }

  section.append(head);
  return { section, body: section };
}

function createTier3Details(
  title: string,
  isModified: () => boolean,
  trackers: Tier3Tracker[],
  prov?: { code: ProvCode; why: string },
): { details: HTMLDetailsElement; body: HTMLElement } {
  const details = document.createElement('details');
  details.className = 'spine-details';
  details.open = false;
  if (prov) {
    setProv(details, prov.code, prov.why, false);
  }

  const summary = document.createElement('summary');
  const left = document.createElement('span');
  left.className = 'spine-details-summary-left';
  left.textContent = title;
  summary.append(left);

  const body = document.createElement('div');
  body.className = 'spine-details-body';

  details.append(summary, body);
  details.dataset.modified = isModified() ? 'true' : 'false';
  trackers.push({ detailsEl: details, isModified });
  return { details, body };
}

// ---------------------------------------------------------------------------
// Main Application Mount
// ---------------------------------------------------------------------------

function mountSpineLab(mountEl: HTMLElement): void {
  const initialChainPreset = 'straight-to-bend';

  const state: SpineLabState = {
    activeParadigm: 'derivative-graph-chain',
    mode: 'editor',
    inspectorOpen: false,
    provenanceView: false,
    provFilter: 'all',
    overlays: { ...DEFAULT_SPINE_OVERLAY_FLAGS },
    selectedLinkIndex: 0,
    activeGraphChannel: 'kappa',
    hoverU: null,
    params: {
      'derivative-graph-chain': cloneChainParams(
        DERIVATIVE_CHAIN_PRESETS[initialChainPreset].params,
      ),
      'start-jet': { ...START_JET_PRESETS[0].params },
      'aesthetic-law': { ...AESTHETIC_LAW_PRESETS[0].params },
      'heavy-elastica': { ...HEAVY_ELASTICA_PRESETS[0].params },
      'homing-steering': { ...HOMING_STEERING_PRESETS[0].params },
      'two-end-bridge': { ...TWO_END_BRIDGE_PRESETS[0].params },
      'shape-traits': { ...SHAPE_TRAITS_PRESETS[0].params },
      'corridor-glide': { ...CORRIDOR_GLIDE_PRESETS[0].params },
    },
    activePresets: {
      'derivative-graph-chain': initialChainPreset,
      'start-jet': START_JET_PRESETS[0].key,
      'aesthetic-law': AESTHETIC_LAW_PRESETS[0].key,
      'heavy-elastica': HEAVY_ELASTICA_PRESETS[0].key,
      'homing-steering': HOMING_STEERING_PRESETS[0].key,
      'two-end-bridge': TWO_END_BRIDGE_PRESETS[0].key,
      'shape-traits': SHAPE_TRAITS_PRESETS[0].key,
      'corridor-glide': CORRIDOR_GLIDE_PRESETS[0].key,
    },
  };

  // Ensure Provenance X-Ray is strictly OFF by default (Rule 4)
  document.body.dataset.provenanceView = 'off';
  document.body.dataset.provFilter = 'all';

  let currentResult: PureSpineResult = computePureSpine(
    state.activeParadigm,
    state.params,
    state.selectedLinkIndex,
  );
  let canvasHandle: SpineCanvasViewHandle | null = null;
  let graphHandle: DerivativeGraphEditorHandle | null = null;
  let unlockedFromState: { label: string; onReturn: () => void } | null = null;
  let syncedParamKeys: string[] = [];
  let exportMenuOpen = false;
  let viewMenuOpen = false;

  const sliderBindings = new Map<string, BoundSlider>();
  const tier3Trackers: Tier3Tracker[] = [];
  let presetBtnMap = new Map<string, HTMLButtonElement>();
  const contextPresetBtnMap = new Map<string, HTMLButtonElement>();
  let incomingInfoEl: HTMLElement | null = null;

  // -------------------------------------------------------------------------
  // Persistent App Shell DOM
  // -------------------------------------------------------------------------

  const appRoot = document.createElement('div');
  appRoot.className = 'spine-app';

  // --- Header (Ultra-Slim Calm Top Bar: 5 items) ---
  const header = document.createElement('header');
  header.className = 'spine-header';

  const brand = document.createElement('div');
  brand.className = 'spine-brand';

  const brandMark = document.createElement('span');
  brandMark.className = 'spine-brand-mark';
  brandMark.textContent = 'κ';
  brandMark.setAttribute('aria-hidden', 'true');

  const brandText = document.createElement('div');
  brandText.className = 'spine-brand-text';
  const brandTitle = document.createElement('h1');
  brandTitle.className = 'spine-brand-title';
  brandTitle.textContent = 'Spine Lab';
  const brandSub = document.createElement('span');
  brandSub.className = 'spine-brand-sub';
  brandSub.textContent = 'Regole parametriche della spina pura';
  brandText.append(brandTitle, brandSub);
  brand.append(brandMark, brandText);

  const headerActions = document.createElement('div');
  headerActions.className = 'spine-header-actions';

  // 1. Mode segmented control: [Editor | Confronta 8]
  const modeGroup = document.createElement('div');
  modeGroup.className = 'spine-seg-group';
  modeGroup.setAttribute('role', 'group');
  modeGroup.setAttribute('aria-label', 'Modalità vista');

  const editorModeBtn = document.createElement('button');
  editorModeBtn.type = 'button';
  editorModeBtn.className = 'spine-seg-btn is-active';
  editorModeBtn.textContent = 'Editor';
  editorModeBtn.setAttribute('aria-pressed', 'true');

  const compareModeBtn = document.createElement('button');
  compareModeBtn.type = 'button';
  compareModeBtn.className = 'spine-seg-btn';
  compareModeBtn.textContent = 'Confronta 8';
  compareModeBtn.title = 'Confronta tutti gli 8 paradigmi dal vivo affiancati';
  compareModeBtn.setAttribute('aria-pressed', 'false');
  setProv(
    compareModeBtn,
    'A3',
    'Vista comparativa 2×4 dal vivo per confrontare tutti gli 8 paradigmi affiancati.',
    true,
  );

  modeGroup.append(editorModeBtn, compareModeBtn);

  // 2. Undo / Redo segmented group: [↩ | ↪] (Ctrl+Z / Ctrl+Shift+Z)
  const historyGroup = document.createElement('div');
  historyGroup.className = 'spine-seg-group';
  historyGroup.setAttribute('role', 'group');
  historyGroup.setAttribute('aria-label', 'Cronologia');

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'spine-seg-btn';
  undoBtn.dataset.testid = 'spine-undo';
  undoBtn.textContent = '↩';
  undoBtn.title = 'Annulla (Ctrl+Z)';
  undoBtn.setAttribute('aria-label', 'Annulla (Ctrl+Z)');
  undoBtn.disabled = true;
  setProv(
    undoBtn,
    'U1',
    'Richiesto da Gio: cronologia Annulla (Ctrl+Z) fino a 60 passi senza perdere le manovre sul foglio o sul grafico.',
    true,
  );

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'spine-seg-btn';
  redoBtn.dataset.testid = 'spine-redo';
  redoBtn.textContent = '↪';
  redoBtn.title = 'Ripeti (Ctrl+Shift+Z)';
  redoBtn.setAttribute('aria-label', 'Ripeti (Ctrl+Shift+Z)');
  redoBtn.disabled = true;
  setProv(
    redoBtn,
    'U1',
    'Richiesto da Gio: ripristina l’ultima modifica annullata (Ctrl+Shift+Z / Ctrl+Y).',
    true,
  );

  historyGroup.append(undoBtn, redoBtn);

  // 3. On-demand Parameter Drawer toggle: Parametri
  const inspectorToggleBtn = document.createElement('button');
  inspectorToggleBtn.type = 'button';
  inspectorToggleBtn.className = 'spine-btn';
  inspectorToggleBtn.dataset.testid = 'toggle-inspector';
  inspectorToggleBtn.textContent = 'Parametri';
  inspectorToggleBtn.title = 'Apri o chiudi il cassetto laterale dei parametri numerici e della catena';
  inspectorToggleBtn.setAttribute('aria-expanded', 'false');
  inspectorToggleBtn.setAttribute('aria-controls', 'spine-inspector-drawer');

  // 4. Provenance X-Ray toggle (Rule 4 — OFF by default)
  const provToggleBtn = document.createElement('button');
  provToggleBtn.type = 'button';
  provToggleBtn.className = 'spine-btn';
  provToggleBtn.dataset.testid = 'toggle-provenance-xray';
  provToggleBtn.textContent = 'Origine';
  provToggleBtn.title = 'Mostra o nasconde la mappa Origine a 7 colori (X-Ray)';
  provToggleBtn.setAttribute('aria-pressed', 'false');

  // 5. Export & Navigation popover: Esporta ▾
  const exportPopoverWrap = document.createElement('div');
  exportPopoverWrap.className = 'spine-popover-wrap';

  const exportMenuBtn = document.createElement('button');
  exportMenuBtn.type = 'button';
  exportMenuBtn.className = 'spine-btn';
  exportMenuBtn.dataset.testid = 'toggle-export-menu';
  exportMenuBtn.textContent = 'Esporta ▾';
  exportMenuBtn.title = 'Esporta SVG/JSON oppure apri Hub e Tratto Studio';
  exportMenuBtn.setAttribute('aria-haspopup', 'menu');
  exportMenuBtn.setAttribute('aria-expanded', 'false');

  const exportMenuEl = document.createElement('div');
  exportMenuEl.className = 'spine-header-menu';
  exportMenuEl.setAttribute('role', 'menu');
  exportMenuEl.setAttribute('aria-label', 'Esporta e navigazione');
  exportMenuEl.hidden = true;

  const exportSvgBtn = document.createElement('button');
  exportSvgBtn.type = 'button';
  exportSvgBtn.className = 'spine-menu-item';
  exportSvgBtn.setAttribute('role', 'menuitem');
  exportSvgBtn.title = 'Scarica la spina vettoriale pura in formato SVG (mm)';
  const exportSvgLabel = document.createElement('span');
  exportSvgLabel.textContent = 'Esporta SVG (mm)';
  const exportSvgMeta = document.createElement('span');
  exportSvgMeta.className = 'spine-menu-item-meta';
  exportSvgMeta.textContent = '.svg';
  exportSvgBtn.append(exportSvgLabel, exportSvgMeta);
  setProv(
    exportSvgBtn,
    'A3',
    'Esportazione vettoriale SVG pulita in millimetri dalla catena cubica Bézier pura.',
    true,
  );

  const copyJsonBtn = document.createElement('button');
  copyJsonBtn.type = 'button';
  copyJsonBtn.className = 'spine-menu-item';
  copyJsonBtn.setAttribute('role', 'menuitem');
  copyJsonBtn.title = 'Copia paradigma, parametri e metriche in formato JSON';
  const copyJsonLabel = document.createElement('span');
  copyJsonLabel.textContent = 'Copia JSON';
  const copyJsonMeta = document.createElement('span');
  copyJsonMeta.className = 'spine-menu-item-meta';
  copyJsonMeta.textContent = '{ }';
  copyJsonBtn.append(copyJsonLabel, copyJsonMeta);

  const exportSep = document.createElement('div');
  exportSep.className = 'spine-menu-sep';
  exportSep.setAttribute('role', 'separator');

  const hubLink = document.createElement('a');
  hubLink.className = 'spine-menu-item';
  hubLink.setAttribute('role', 'menuitem');
  hubLink.href = './index.html';
  const hubLabel = document.createElement('span');
  hubLabel.textContent = 'Hub';
  const hubMeta = document.createElement('span');
  hubMeta.className = 'spine-menu-item-meta';
  hubMeta.textContent = '↗';
  hubLink.append(hubLabel, hubMeta);

  const studioLink = document.createElement('a');
  studioLink.className = 'spine-menu-item';
  studioLink.setAttribute('role', 'menuitem');
  studioLink.href = './tratto_lab.html';
  const studioLabel = document.createElement('span');
  studioLabel.textContent = 'Tratto Studio';
  const studioMeta = document.createElement('span');
  studioMeta.className = 'spine-menu-item-meta';
  studioMeta.textContent = '↗';
  studioLink.append(studioLabel, studioMeta);

  exportMenuEl.append(exportSvgBtn, copyJsonBtn, exportSep, hubLink, studioLink);
  exportPopoverWrap.append(exportMenuBtn, exportMenuEl);

  headerActions.append(
    modeGroup,
    historyGroup,
    inspectorToggleBtn,
    provToggleBtn,
    exportPopoverWrap,
  );
  header.append(brand, headerActions);

  // --- Rule 4 Provenance X-Ray Bar ---
  const provBar = document.createElement('div');
  provBar.className = 'spine-prov-bar';
  provBar.setAttribute('aria-live', 'polite');

  const provChipsWrap = document.createElement('div');
  provChipsWrap.className = 'spine-prov-chips';

  const provChipBtns = new Map<string, HTMLButtonElement>();

  const allFilterBtn = document.createElement('button');
  allFilterBtn.type = 'button';
  allFilterBtn.className = 'spine-prov-chip';
  allFilterBtn.textContent = 'Tutti (7)';
  allFilterBtn.dataset.filter = 'all';
  allFilterBtn.setAttribute('aria-pressed', 'true');
  allFilterBtn.addEventListener('click', () => setProvFilter('all'));
  provChipBtns.set('all', allFilterBtn);
  provChipsWrap.append(allFilterBtn);

  for (const spec of PROVENANCE_SPECTRUM) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'spine-prov-chip';
    chip.dataset.filter = spec.badge;
    chip.title = spec.description;
    chip.setAttribute('aria-pressed', 'false');

    const codeSpan = document.createElement('span');
    codeSpan.className = 'spine-prov-chip-code';
    codeSpan.style.background = spec.color;
    codeSpan.textContent = spec.badge;

    const lblSpan = document.createElement('span');
    lblSpan.textContent = spec.label;

    chip.append(codeSpan, lblSpan);
    chip.addEventListener('click', () => {
      setProvFilter(state.provFilter === spec.badge ? 'all' : spec.badge);
    });
    provChipBtns.set(spec.badge, chip);
    provChipsWrap.append(chip);
  }

  const provReasonEl = document.createElement('div');
  provReasonEl.className = 'spine-prov-reason';
  const defaultProvReason =
    'Passa il cursore su un paradigma o una sezione per leggerne l’origine. Clicca un badge sopra per isolare una categoria.';
  provReasonEl.textContent = defaultProvReason;

  provBar.append(provChipsWrap, provReasonEl);

  // --- 2-Column Calm Atelier Workspace (3-Column when .is-inspector-open) ---
  const workspaceEl = document.createElement('main');
  workspaceEl.className = 'spine-workspace';

  // Left Rail: Quiet 8 Paradigms in 2 Groups
  const railEl = document.createElement('aside');
  railEl.className = 'spine-rail';
  railEl.setAttribute('aria-label', 'Paradigmi della spina');

  const paradigmBtnMap = new Map<SpineParadigmId, HTMLButtonElement>();

  const buildRailGroup = (
    groupId: SpineParadigmGroup,
    headingText: string,
    headingWhy: string,
  ): HTMLElement => {
    const groupEl = document.createElement('div');
    groupEl.className = 'spine-rail-group';

    const titleEl = document.createElement('h2');
    titleEl.className = 'spine-rail-group-title';
    titleEl.textContent = headingText;
    setProv(titleEl, 'U1', headingWhy, false);

    const listEl = document.createElement('div');
    listEl.className = 'spine-paradigm-list';

    for (const meta of PARADIGMS.filter((p) => p.group === groupId)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spine-paradigm-btn';
      btn.dataset.paradigmId = meta.id;
      setProv(btn, meta.prov, meta.provWhy, false);

      const topRow = document.createElement('div');
      topRow.className = 'spine-paradigm-top';

      const numSpan = document.createElement('span');
      numSpan.className = 'spine-paradigm-num';
      numSpan.textContent = String(meta.num);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'spine-paradigm-name';
      nameSpan.textContent = meta.title;

      topRow.append(numSpan, nameSpan);

      const tagSpan = document.createElement('span');
      tagSpan.className = 'spine-paradigm-tag';
      tagSpan.textContent = meta.tag;

      btn.append(topRow, tagSpan);
      btn.addEventListener('click', () => {
        selectParadigm(meta.id, true);
      });
      paradigmBtnMap.set(meta.id, btn);
      listEl.append(btn);
    }

    groupEl.append(titleEl, listEl);
    return groupEl;
  };

  railEl.append(
    buildRailGroup(
      'start-only',
      'Dal punto di partenza',
      'Richiesto da Gio: famiglie che generano l’intera spina esclusivamente dalle condizioni del punto di partenza.',
    ),
    buildRailGroup(
      'beyond-start',
      'Oltre la partenza',
      'Esplorazione richiesta da Gio: paradigmi alternativi che introducono attrattori, capi orientati, tratti visivi o corridoi spaziali.',
    ),
  );

  // Center Stage: Calm Work Context Bar + Pure White Canvas + Wide Graph Studio
  const stageEl = document.createElement('section');
  stageEl.className = 'spine-stage';

  const contextBar = document.createElement('div');
  contextBar.className = 'spine-context-bar';

  const contextLeft = document.createElement('div');
  contextLeft.className = 'spine-context-left';

  const contextBadgeEl = document.createElement('span');
  contextBadgeEl.className = 'spine-context-badge';

  const contextPresetsWrap = document.createElement('div');
  contextPresetsWrap.className = 'spine-context-presets';
  contextPresetsWrap.setAttribute('role', 'group');
  contextPresetsWrap.setAttribute('aria-label', 'Preset del paradigma');
  setProv(
    contextPresetsWrap,
    'H1',
    'Preset curati del paradigma attivo: 1 clic per passare da un singolo tratto puro a curve e catene multi-tratto.',
    true,
  );

  contextLeft.append(contextBadgeEl, contextPresetsWrap);

  const contextRight = document.createElement('div');
  contextRight.className = 'spine-context-right';

  const viewPopoverWrap = document.createElement('div');
  viewPopoverWrap.className = 'spine-popover-wrap';

  const viewMenuBtn = document.createElement('button');
  viewMenuBtn.type = 'button';
  viewMenuBtn.className = 'spine-btn spine-btn-sm';
  viewMenuBtn.dataset.testid = 'toggle-view-menu';
  viewMenuBtn.textContent = 'Vista ▾';
  viewMenuBtn.title = 'Mostra o nasconde livelli sul foglio e adatta vista';
  viewMenuBtn.setAttribute('aria-haspopup', 'true');
  viewMenuBtn.setAttribute('aria-expanded', 'false');

  const viewMenuEl = document.createElement('div');
  viewMenuEl.className = 'spine-view-menu';
  viewMenuEl.setAttribute('role', 'dialog');
  viewMenuEl.setAttribute('aria-label', 'Opzioni vista foglio');
  viewMenuEl.hidden = true;

  const viewHeading = document.createElement('div');
  viewHeading.className = 'spine-menu-heading';
  viewHeading.textContent = 'Livelli sul foglio';
  viewMenuEl.append(viewHeading);

  const OVERLAY_DEFS: readonly {
    key: keyof SpineOverlayFlags;
    label: string;
    dot: string;
    prov?: { code: ProvCode; why: string };
  }[] = [
    {
      key: 'handles',
      label: 'Maniglie sul segno',
      dot: '#7C3AED',
      prov: {
        code: 'A1',
        why: 'Maniglie dirette sul segno per sagomare ogni paradigma direttamente sul foglio bianco.',
      },
    },
    {
      key: 'curvatureComb',
      label: 'Pettine curvatura κ',
      dot: '#1D4ED8',
      prov: {
        code: 'A2',
        why: 'Diagnostica differenziale: pettine della curvatura κ(s) con segno (+ blu, − cremisi).',
      },
    },
    {
      key: 'dkappaComb',
      label: 'Pettine variazione κ′',
      dot: '#0E7490',
      prov: {
        code: 'A2',
        why: 'Diagnostica differenziale: pettine della variazione della curvatura dκ/ds.',
      },
    },
    {
      key: 'inflections',
      label: 'Flessi κ=0',
      dot: '#111214',
    },
    {
      key: 'osculating',
      label: 'Cerchio osculatore',
      dot: '#4338CA',
    },
    {
      key: 'guides',
      label: 'Guide costruttive',
      dot: '#047857',
    },
    {
      key: 'grid',
      label: 'Griglia sottile',
      dot: '#8A8D96',
    },
  ];

  const overlayCheckboxMap = new Map<keyof SpineOverlayFlags, HTMLInputElement>();
  for (const def of OVERLAY_DEFS) {
    const row = document.createElement('label');
    row.className = 'spine-menu-check';
    row.dataset.overlayKey = def.key;
    if (def.prov) {
      setProv(row, def.prov.code, def.prov.why, true);
    }

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = state.overlays[def.key];
    input.dataset.overlayKey = def.key;
    input.addEventListener('change', () => {
      setOverlay(def.key, input.checked);
    });

    const dot = document.createElement('span');
    dot.className = 'spine-chip-dot';
    dot.style.background = def.dot;

    const text = document.createElement('span');
    text.textContent = def.label;

    row.append(input, dot, text);
    overlayCheckboxMap.set(def.key, input);
    viewMenuEl.append(row);
  }

  const viewSep = document.createElement('div');
  viewSep.className = 'spine-menu-sep';
  viewSep.setAttribute('role', 'separator');

  const fitViewBtn = document.createElement('button');
  fitViewBtn.type = 'button';
  fitViewBtn.className = 'spine-menu-item';
  fitViewBtn.dataset.testid = 'fit-view';
  fitViewBtn.title = 'Ricentra e adatta lo zoom alla spina corrente';
  const fitLabel = document.createElement('span');
  fitLabel.textContent = 'Adatta vista (Fit)';
  const fitMeta = document.createElement('span');
  fitMeta.className = 'spine-menu-item-meta';
  fitMeta.textContent = '⤢';
  fitViewBtn.append(fitLabel, fitMeta);
  fitViewBtn.addEventListener('click', () => {
    canvasHandle?.fitToBounds();
    setViewMenuOpen(false);
  });

  viewMenuEl.append(viewSep, fitViewBtn);
  viewPopoverWrap.append(viewMenuBtn, viewMenuEl);
  contextRight.append(viewPopoverWrap);

  contextBar.append(contextLeft, contextRight);

  const canvasHost = document.createElement('div');
  canvasHost.className = 'spine-canvas-host';
  setProv(
    canvasHost,
    'U1',
    'Foglio bianco puro (#FFFFFF) con spina nera monocromatica (zero wobble) e maniglie dirette sul segno.',
    false,
  );

  // Persistent 6px draggable vertical resize splitter + wide Bottom Graph Studio dock
  let dockHeightPx = 252;
  const dockSplitter = document.createElement('div');
  dockSplitter.className = 'spine-dock-splitter';
  dockSplitter.setAttribute('role', 'separator');
  dockSplitter.setAttribute('aria-orientation', 'horizontal');
  dockSplitter.setAttribute('aria-label', 'Ridimensiona Graph Studio');
  dockSplitter.title = 'Trascina per ridimensionare il Graph Studio (doppio clic ripristina)';

  const graphDock = document.createElement('div');
  graphDock.className = 'spine-graph-dock';
  const applyDockHeight = (px: number) => {
    dockHeightPx = clamp(Math.round(px), 180, 400);
    graphDock.style.setProperty('--spine-dock-height', `${dockHeightPx}px`);
    graphDock.style.setProperty('--dock-h', `${dockHeightPx}px`);
  };
  applyDockHeight(dockHeightPx);

  let splitterDrag: { pointerId: number; startY: number; startH: number } | null = null;
  dockSplitter.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    if (graphHandle?.isCollapsed()) {
      graphHandle.setCollapsed(false);
    }
    const rectH = graphDock.getBoundingClientRect().height;
    splitterDrag = {
      pointerId: ev.pointerId,
      startY: ev.clientY,
      startH: rectH >= 120 ? rectH : dockHeightPx,
    };
    dockSplitter.setPointerCapture(ev.pointerId);
    dockSplitter.classList.add('is-resizing');
  });
  dockSplitter.addEventListener('pointermove', (ev) => {
    if (!splitterDrag || ev.pointerId !== splitterDrag.pointerId) return;
    ev.preventDefault();
    const dy = splitterDrag.startY - ev.clientY;
    applyDockHeight(splitterDrag.startH + dy);
  });
  const endSplitterDrag = (ev: PointerEvent) => {
    if (!splitterDrag || ev.pointerId !== splitterDrag.pointerId) return;
    if (dockSplitter.hasPointerCapture(ev.pointerId)) {
      dockSplitter.releasePointerCapture(ev.pointerId);
    }
    splitterDrag = null;
    dockSplitter.classList.remove('is-resizing');
  };
  dockSplitter.addEventListener('pointerup', endSplitterDrag);
  dockSplitter.addEventListener('pointercancel', endSplitterDrag);
  dockSplitter.addEventListener('dblclick', () => {
    if (graphHandle?.isCollapsed()) {
      graphHandle.setCollapsed(false);
    }
    applyDockHeight(252);
  });

  stageEl.append(contextBar, canvasHost, dockSplitter, graphDock);

  // Right Column: On-Demand Parameter Drawer (hidden by default; opened via Parametri)
  const inspectorEl = document.createElement('aside');
  inspectorEl.id = 'spine-inspector-drawer';
  inspectorEl.className = 'spine-inspector';
  inspectorEl.setAttribute('aria-label', 'Ispettore parametri');

  workspaceEl.append(railEl, stageEl, inspectorEl);

  // --- Compare-All-8 Live Gallery ---
  const galleryEl = document.createElement('section');
  galleryEl.className = 'spine-gallery';
  galleryEl.hidden = true;

  const galleryHead = document.createElement('div');
  galleryHead.className = 'spine-gallery-head';
  galleryHead.style.maxWidth = '1160px';
  galleryHead.style.width = '100%';
  galleryHead.style.margin = '0 auto';

  const galleryTitleWrap = document.createElement('div');
  galleryTitleWrap.style.display = 'flex';
  galleryTitleWrap.style.flexDirection = 'column';
  galleryTitleWrap.style.gap = '3px';
  setProv(
    galleryTitleWrap,
    'D1',
    'Decisione aperta per Gio: confronta i 4 paradigmi dal solo punto di partenza con i 4 oltre la partenza per scegliere quelli più affini al tuo gesto.',
    false,
  );

  const galleryTitle = document.createElement('h2');
  galleryTitle.className = 'spine-inspector-title';
  galleryTitle.textContent = 'Confronto dal vivo degli 8 paradigmi';

  const gallerySub = document.createElement('p');
  gallerySub.className = 'spine-inspector-desc';
  gallerySub.textContent =
    'Ogni scheda mostra la spina pura generata con i parametri attuali. Clicca una scheda per aprirla nell’Editor.';
  galleryTitleWrap.append(galleryTitle, gallerySub);

  const backToEditorBtn = document.createElement('button');
  backToEditorBtn.type = 'button';
  backToEditorBtn.className = 'spine-btn spine-btn-primary';
  backToEditorBtn.textContent = 'Torna all’Editor';
  backToEditorBtn.addEventListener('click', () => setMode('editor'));

  galleryHead.append(galleryTitleWrap, backToEditorBtn);

  const galleryGrid = document.createElement('div');
  galleryGrid.className = 'spine-gallery-grid';
  galleryGrid.style.maxWidth = '1160px';
  galleryGrid.style.margin = '0 auto';

  galleryEl.append(galleryHead, galleryGrid);

  appRoot.append(header, provBar, workspaceEl, galleryEl);
  mountEl.replaceChildren(appRoot);

  // -------------------------------------------------------------------------
  // Chain Arc-Length Hover Mapping (Global u <-> Selected Link Local u)
  // -------------------------------------------------------------------------

  function getSelectedLinkSpan(): { uStart: number; uEnd: number } {
    const links = state.params['derivative-graph-chain'].links;
    if (links.length <= 1) return { uStart: 0, uEnd: 1 };
    const idx = clamp(state.selectedLinkIndex, 0, links.length - 1);
    const lengths = links.map((l) => clamp(l.lengthMm, 5, 240));
    const total = Math.max(1e-6, lengths.reduce((a, b) => a + b, 0));
    let startS = 0;
    for (let i = 0; i < idx; i++) startS += lengths[i];
    return {
      uStart: startS / total,
      uEnd: (startS + lengths[idx]) / total,
    };
  }

  function globalToLocalU(uGlobal: number | null): number | null {
    if (uGlobal === null) return null;
    const { uStart, uEnd } = getSelectedLinkSpan();
    if (uGlobal < uStart - 1e-4 || uGlobal > uEnd + 1e-4) return null;
    return clamp((uGlobal - uStart) / Math.max(1e-6, uEnd - uStart), 0, 1);
  }

  function localToGlobalU(uLocal: number | null): number | null {
    if (uLocal === null) return null;
    const { uStart, uEnd } = getSelectedLinkSpan();
    return clamp(uStart + clamp(uLocal, 0, 1) * (uEnd - uStart), 0, 1);
  }

  // -------------------------------------------------------------------------
  // Inspector In-Place Sync & Highlight Helpers
  // -------------------------------------------------------------------------

  function syncSliderBinding(key: string, value: number): void {
    const b = sliderBindings.get(key);
    if (!b) return;
    if (document.activeElement !== b.input) {
      b.input.value = String(value);
    }
    b.valueEl.textContent = b.format(value);
  }

  function setSyncedParamKeys(keys: string[] | null): void {
    syncedParamKeys = keys && keys.length > 0 ? [...keys] : [];
    const activeSet = new Set(syncedParamKeys);
    for (const [key, binding] of sliderBindings) {
      binding.wrap.classList.toggle('is-synced', activeSet.has(key));
    }
  }

  function refreshTier3ModifiedBadges(): void {
    for (const tracker of tier3Trackers) {
      tracker.detailsEl.dataset.modified = tracker.isModified() ? 'true' : 'false';
    }
  }

  function updateLinkCardLengthBadge(linkIdx: number, lengthMm: number): void {
    const badge = inspectorEl.querySelector(
      `.spine-link-card[data-link-index="${linkIdx}"] .spine-control-value`,
    );
    if (badge) {
      badge.textContent = `${Math.round(lengthMm)} mm`;
    }
  }

  function markPresetCustom(id: SpineParadigmId): void {
    if (state.activePresets[id] === null) return;
    state.activePresets[id] = null;
    if (id === state.activeParadigm) {
      syncPresetActiveStates();
    }
  }

  // -------------------------------------------------------------------------
  // Undo / Redo History Stack (Up to 60 Snapshots, Single-Step Drags)
  // -------------------------------------------------------------------------

  interface HistorySnapshot {
    activeParadigm: SpineParadigmId;
    selectedLinkIndex: number;
    activePresets: Record<SpineParadigmId, string | null>;
    params: AllParadigmParams;
  }

  const MAX_HISTORY = 60;
  const undoStack: HistorySnapshot[] = [];
  const redoStack: HistorySnapshot[] = [];
  let activeUndoBurstKey: string | null = null;
  let undoBurstTimer: number | null = null;

  function captureHistorySnapshot(): HistorySnapshot {
    return {
      activeParadigm: state.activeParadigm,
      selectedLinkIndex: state.selectedLinkIndex,
      activePresets: { ...state.activePresets },
      params: cloneAllParams(state.params),
    };
  }

  function syncUndoRedoButtons(): void {
    undoBtn.disabled = undoStack.length === 0;
    redoBtn.disabled = redoStack.length === 0;
  }

  function clearUndoBurst(): void {
    activeUndoBurstKey = null;
    if (undoBurstTimer !== null) {
      window.clearTimeout(undoBurstTimer);
      undoBurstTimer = null;
    }
  }

  function pushUndoSnapshot(snapshot?: HistorySnapshot): void {
    undoStack.push(snapshot ?? captureHistorySnapshot());
    if (undoStack.length > MAX_HISTORY) {
      undoStack.shift();
    }
    redoStack.length = 0;
    syncUndoRedoButtons();
  }

  function recordDiscreteUndo(): void {
    clearUndoBurst();
    pushUndoSnapshot();
  }

  function recordCoalescedUndo(burstKey: string): void {
    if (activeUndoBurstKey !== burstKey) {
      pushUndoSnapshot();
      activeUndoBurstKey = burstKey;
    }
    if (undoBurstTimer !== null) {
      window.clearTimeout(undoBurstTimer);
    }
    undoBurstTimer = window.setTimeout(() => {
      activeUndoBurstKey = null;
      undoBurstTimer = null;
    }, 350);
  }

  function restoreHistorySnapshot(snap: HistorySnapshot): void {
    const paradigmChanged = state.activeParadigm !== snap.activeParadigm;
    state.activeParadigm = snap.activeParadigm;
    state.selectedLinkIndex = snap.selectedLinkIndex;
    state.activePresets = { ...snap.activePresets };
    state.params = cloneAllParams(snap.params);
    unlockedFromState = null;
    state.hoverU = null;
    setSyncedParamKeys(null);
    syncRailSelection();
    renderContextBar();
    renderInspector();
    recomputeAndUpdateCanvas(paradigmChanged);
  }

  function performUndo(): boolean {
    clearUndoBurst();
    const prev = undoStack.pop();
    if (!prev) return false;
    redoStack.push(captureHistorySnapshot());
    if (redoStack.length > MAX_HISTORY) {
      redoStack.shift();
    }
    restoreHistorySnapshot(prev);
    syncUndoRedoButtons();
    return true;
  }

  function performRedo(): boolean {
    clearUndoBurst();
    const next = redoStack.pop();
    if (!next) return false;
    undoStack.push(captureHistorySnapshot());
    if (undoStack.length > MAX_HISTORY) {
      undoStack.shift();
    }
    restoreHistorySnapshot(next);
    syncUndoRedoButtons();
    return true;
  }

  // -------------------------------------------------------------------------
  // Chain Actions Shared Between Inspector, Canvas & Bottom Graph Studio
  // -------------------------------------------------------------------------

  function selectChainLink(linkIndex: number): void {
    const links = state.params['derivative-graph-chain'].links;
    if (links.length === 0) return;
    const clamped = clamp(Math.floor(linkIndex), 0, links.length - 1);
    if (state.selectedLinkIndex === clamped) return;
    state.selectedLinkIndex = clamped;
    renderInspector();
    recomputeAndUpdateCanvas(false);
  }

  function addChainLink(): void {
    const chain = state.params['derivative-graph-chain'];
    if (chain.links.length >= 6) return;
    recordDiscreteUndo();
    const last = chain.links[chain.links.length - 1];
    const lastV = last.knots[last.knots.length - 1]?.v ?? 10;
    const newLink: SpineChainLink = {
      id: `link-${Date.now().toString(36)}`,
      label: `Tratto ${chain.links.length + 1}`,
      lengthMm: 44,
      driveOrder: last.driveOrder,
      scale: 1,
      joinContinuity: 'G2',
      anchorGraphToJoin: true,
      knots: [
        { u: 0, v: lastV, continuity: 'C2', spanMode: 'auto' },
        { u: 0.5, v: Math.round(lastV * 0.5), continuity: 'C2', spanMode: 'auto' },
        { u: 1, v: -Math.round(lastV * 0.35), continuity: 'C2', spanMode: 'auto' },
      ],
    };
    chain.links.push(newLink);
    state.selectedLinkIndex = chain.links.length - 1;
    markPresetCustom('derivative-graph-chain');
    renderInspector();
    recomputeAndUpdateCanvas(true);
  }

  function changeActiveLinkDriveOrder(nextOrder: DerivativeDriveOrder): void {
    const chain = state.params['derivative-graph-chain'];
    const selIdx = clamp(state.selectedLinkIndex, 0, chain.links.length - 1);
    const selLink = chain.links[selIdx];
    if (!selLink || selLink.driveOrder === nextOrder) return;
    recordDiscreteUndo();

    const oldOrder = selLink.driveOrder;
    const chainRes = currentResult as DerivativeChainResult;
    const linkPts = chainRes.telemetry.filter((pt) => pt.linkIndex === selIdx);
    let fittedKnots: EnvelopeKnot[] | null = null;

    if (linkPts.length >= 2) {
      const s0 = linkPts[0].sMm;
      const sLen = Math.max(1e-6, linkPts[linkPts.length - 1].sMm - s0);
      const localU = (pt: SpineTelemetryPoint) => clamp((pt.sMm - s0) / sLen, 0, 1);

      if (nextOrder === 'angle') {
        const b = chainRes.linkBoundaries.find((item) => item.linkIndex === selIdx);
        const prevTheta =
          selIdx === 0
            ? chain.startAngleDeg * DEG
            : b?.prevThetaRad ?? linkPts[0].thetaRad;
        const thetaInRad =
          selIdx > 0 && selLink.joinContinuity === 'G0'
            ? prevTheta + (selLink.cornerTurnDeg ?? 0) * DEG
            : prevTheta;
        const unwrapped = unwrapTelemetryAnglesDeg(linkPts);
        const d0 = wrapAngleRad(linkPts[0].thetaRad - thetaInRad) * RAD_TO_DEG;
        const samples: GraphSamplePoint[] = linkPts.map((pt, i) => ({
          u: localU(pt),
          v: d0 + (unwrapped[i] - unwrapped[0]),
        }));
        const maxAbs = samples.reduce((m, s) => Math.max(m, Math.abs(s.v)), 0);
        if (maxAbs > 0.5) {
          fittedKnots = fitPolylineToRule3Knots(samples, {
            maxKnots: 7,
            relTolerance: 0.025,
            yMin: -180,
            yMax: 180,
          });
          selLink.scale = 1;
        }
      } else if (nextOrder === 'curvature') {
        const samples: GraphSamplePoint[] = linkPts.map((pt) => ({
          u: localU(pt),
          v: pt.kappa * RAD_MM_TO_DEG_PER_CM,
        }));
        const maxAbs = samples.reduce((m, s) => Math.max(m, Math.abs(s.v)), 0);
        if (maxAbs > 0.2) {
          fittedKnots = fitPolylineToRule3Knots(samples, {
            maxKnots: 7,
            relTolerance: 0.025,
            yMin: -120,
            yMax: 120,
          });
          selLink.scale = 1;
        }
      } else if (nextOrder === 'curvature-rate') {
        const k0DegCm = clamp(roundHalf(linkPts[0].kappa * RAD_MM_TO_DEG_PER_CM), -80, 80);
        selLink.startKappaDegPerCm = k0DegCm;
        const samples: GraphSamplePoint[] = linkPts.map((pt) => ({
          u: localU(pt),
          v: pt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2,
        }));
        const maxAbs = samples.reduce((m, s) => Math.max(m, Math.abs(s.v)), 0);
        if (maxAbs > 0.15) {
          fittedKnots = fitPolylineToRule3Knots(samples, {
            maxKnots: 7,
            relTolerance: 0.03,
            yMin: -60,
            yMax: 60,
          });
          selLink.scale = 1;
        } else if (Math.abs(k0DegCm) > 0.5) {
          // Constant curvature arc: exact zero κ′ with seeded κ₀ preserves geometry 1:1
          fittedKnots = [
            { u: 0, v: 0, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 0, continuity: 'C2', spanMode: 'auto' },
          ];
          selLink.scale = 1;
        }
      } else {
        // curvature-accel: seed entry constants and remap smoothly
        selLink.startKappaDegPerCm = clamp(
          roundHalf(linkPts[0].kappa * RAD_MM_TO_DEG_PER_CM),
          -80,
          80,
        );
        selLink.startKappaRateDegPerCm2 = clamp(
          roundHalf(linkPts[0].dkappaDs * RAD_MM2_TO_DEG_PER_CM2),
          -30,
          30,
        );
      }
    }

    selLink.knots = fittedKnots ?? remapKnotsForDriveOrder(selLink.knots, oldOrder, nextOrder);
    selLink.driveOrder = nextOrder;
    markPresetCustom('derivative-graph-chain');
    renderInspector();
    recomputeAndUpdateCanvas(false);
  }

  function toggleActiveLinkAnchor(nextAnchored: boolean): void {
    const chain = state.params['derivative-graph-chain'];
    const selIdx = clamp(state.selectedLinkIndex, 0, chain.links.length - 1);
    const selLink = chain.links[selIdx];
    if (!selLink || selIdx <= 0) return;
    recordDiscreteUndo();
    selLink.anchorGraphToJoin = nextAnchored;
    markPresetCustom('derivative-graph-chain');
    renderInspector();
    recomputeAndUpdateCanvas(false);
  }

  // -------------------------------------------------------------------------
  // Direct-on-Sign Dragging & Reset (All 8 Paradigms — Zero Feedback Loop)
  // -------------------------------------------------------------------------

  interface CanvasDragSnapshot {
    id: string;
    paradigm: SpineParadigmId;
    params: AllParadigmParams;
    selectedLinkIndex: number;
    preDragHistory: HistorySnapshot;
    historyRecorded: boolean;
  }

  let canvasDragSnap: CanvasDragSnapshot | null = null;

  function captureCanvasDragSnapshot(id: string): CanvasDragSnapshot {
    return {
      id,
      paradigm: state.activeParadigm,
      params: cloneAllParams(state.params),
      selectedLinkIndex: state.selectedLinkIndex,
      preDragHistory: captureHistorySnapshot(),
      historyRecorded: false,
    };
  }

  function handleCanvasDrag(
    handleId: string,
    worldPos: Vec2,
    ctx: SpineHandleDragContext,
  ): void {
    if (ctx.phase === 'start') {
      clearUndoBurst();
      canvasDragSnap = captureCanvasDragSnapshot(handleId);
      return;
    }

    if (!canvasDragSnap || canvasDragSnap.id !== handleId || canvasDragSnap.paradigm !== state.activeParadigm) {
      canvasDragSnap = captureCanvasDragSnapshot(handleId);
    }

    const snap = canvasDragSnap;
    const axis = ctx.frozenRailAxis;
    let mutated = false;

    switch (state.activeParadigm) {
      case 'derivative-graph-chain': {
        const chain = state.params['derivative-graph-chain'];
        const snapChain = snap.params['derivative-graph-chain'];
        const selIdx = clamp(snap.selectedLinkIndex, 0, chain.links.length - 1);
        const link = chain.links[selIdx];
        const snapLink = snapChain.links[selIdx];

        if (handleId === 'chain-start-angle') {
          const ang =
            Math.atan2(worldPos.y - ctx.frozenAnchor.y, worldPos.x - ctx.frozenAnchor.x) *
            RAD_TO_DEG;
          chain.startAngleDeg = clamp(Math.round(ang), -180, 180);
          syncSliderBinding('startAngleDeg', chain.startAngleDeg);
          mutated = true;
        } else if (handleId === 'chain-link-length' && link && snapLink) {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 1, y: 0 });
          link.lengthMm = clamp(Math.round(snapLink.lengthMm + d), 10, 200);
          syncSliderBinding('lengthMm', link.lengthMm);
          updateLinkCardLengthBadge(selIdx, link.lengthMm);
          mutated = true;
        } else if (handleId === 'chain-link-scale' && link && snapLink) {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          link.scale = clamp(round2(snapLink.scale + d / 10), -2.5, 2.5);
          syncSliderBinding('scale', link.scale);
          mutated = true;
        } else {
          const cornerMatch = /^chain-corner-(\d+)$/.exec(handleId);
          if (cornerMatch) {
            const targetIdx = Number(cornerMatch[1]);
            const targetLink = chain.links[targetIdx];
            if (targetLink) {
              const baseRad = ctx.frozenBaseAngleRad ?? 0;
              const rawRad = Math.atan2(
                worldPos.y - ctx.frozenAnchor.y,
                worldPos.x - ctx.frozenAnchor.x,
              );
              const relDeg = wrapAngleRad(rawRad - baseRad) * RAD_TO_DEG;
              targetLink.cornerTurnDeg = clamp(Math.round(relDeg), -160, 160);
              if (targetIdx === state.selectedLinkIndex) {
                syncSliderBinding('cornerTurnDeg', targetLink.cornerTurnDeg);
              }
              mutated = true;
            }
          }
        }
        break;
      }

      case 'start-jet': {
        const p = state.params['start-jet'];
        const sp = snap.params['start-jet'];
        if (handleId === 'jet-start-angle') {
          p.startAngleDeg = clamp(Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (handleId === 'jet-kappa0') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.kappa0DegPerCm = clamp(Math.round(sp.kappa0DegPerCm + d * 3.0), -120, 120);
          syncSliderBinding('kappa0DegPerCm', p.kappa0DegPerCm);
          mutated = true;
        } else if (handleId === 'jet-lean') {
          const v = sub2(worldPos, ctx.frozenAnchor);
          const dist = Math.hypot(v.x, v.y);
          if (dist < 5) {
            p.leanPull = 0;
          } else {
            p.leanAngleDeg = clamp(Math.round(Math.atan2(v.y, v.x) * RAD_TO_DEG), -180, 180);
            p.leanPull = clamp(round2((dist - 5) / 8), 0, 3);
          }
          syncSliderBinding('leanAngleDeg', p.leanAngleDeg);
          syncSliderBinding('leanPull', p.leanPull);
          mutated = true;
        } else if (handleId === 'jet-kappa-rate') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.kappaRateDegPerCm2 = clamp(roundHalf(sp.kappaRateDegPerCm2 + d * 1.8), -80, 80);
          syncSliderBinding('kappaRateDegPerCm2', p.kappaRateDegPerCm2);
          mutated = true;
        } else if (handleId === 'jet-length') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 1, y: 0 });
          p.lengthMm = clamp(Math.round(sp.lengthMm + d), 5, 240);
          syncSliderBinding('lengthMm', p.lengthMm);
          mutated = true;
        }
        break;
      }

      case 'aesthetic-law': {
        const p = state.params['aesthetic-law'];
        const sp = snap.params['aesthetic-law'];
        if (handleId === 'lac-start-angle') {
          p.startAngleDeg = clamp(Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (handleId === 'lac-length') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 1, y: 0 });
          p.lengthMm = clamp(Math.round(sp.lengthMm + d), 5, 240);
          syncSliderBinding('lengthMm', p.lengthMm);
          mutated = true;
        } else if (handleId === 'lac-kappa-start') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.kappaStartDegPerCm = clamp(Math.round(sp.kappaStartDegPerCm + d * 2.5), -100, 100);
          syncSliderBinding('kappaStartDegPerCm', p.kappaStartDegPerCm);
          mutated = true;
        } else if (handleId === 'lac-alpha') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          let nextAlpha = clamp(round2(sp.alpha + d * 0.08), -2, 2.5);
          if (ctx.shiftKey) {
            const landmarks = [-1, 0, 1, 2];
            let best = landmarks[0];
            let bestDist = Infinity;
            for (const lm of landmarks) {
              const dist = Math.abs(nextAlpha - lm);
              if (dist < bestDist) {
                bestDist = dist;
                best = lm;
              }
            }
            nextAlpha = best;
          }
          p.alpha = nextAlpha;
          syncSliderBinding('alpha', p.alpha);
          mutated = true;
        } else if (handleId === 'lac-kappa-end') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          if (p.law === 'glac-s') {
            p.kappaEndDegPerCm = clamp(
              Math.round(Math.abs(sp.kappaEndDegPerCm) + d * 2.5),
              1,
              100,
            );
          } else {
            p.kappaEndDegPerCm = clamp(Math.round(sp.kappaEndDegPerCm + d * 2.5), -100, 100);
          }
          syncSliderBinding('kappaEndDegPerCm', p.kappaEndDegPerCm);
          mutated = true;
        } else if (handleId === 'lac-inflection-u') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 1, y: 0 });
          p.inflectionU = clamp(round2(sp.inflectionU + d / Math.max(5, sp.lengthMm)), 0.15, 0.85);
          syncSliderBinding('inflectionU', p.inflectionU);
          mutated = true;
        } else if (handleId === 'lac-catenary-a') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.catenaryParamMm = clamp(Math.round(sp.catenaryParamMm + d * 1.2), 4, 90);
          syncSliderBinding('catenaryParamMm', p.catenaryParamMm);
          mutated = true;
        }
        break;
      }

      case 'heavy-elastica': {
        const p = state.params['heavy-elastica'];
        const sp = snap.params['heavy-elastica'];
        if (handleId === 'elastica-root-angle') {
          p.rootAngleDeg = clamp(Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG), -180, 180);
          syncSliderBinding('rootAngleDeg', p.rootAngleDeg);
          mutated = true;
        } else if (handleId === 'elastica-stiffness') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.stiffness = clamp(round2(sp.stiffness + d * 0.12), 0.25, 6);
          syncSliderBinding('stiffness', p.stiffness);
          mutated = true;
        } else if (handleId === 'elastica-wind') {
          const v = sub2(worldPos, ctx.frozenAnchor);
          const dist = Math.hypot(v.x, v.y);
          if (dist < 4.5) {
            p.windForce = 0;
          } else {
            p.windAngleDeg = clamp(Math.round(Math.atan2(v.y, v.x) * RAD_TO_DEG), -180, 180);
            p.windForce = clamp(round2((dist - 4.5) / 6.5), 0, 4);
          }
          syncSliderBinding('windForce', p.windForce);
          syncSliderBinding('windAngleDeg', p.windAngleDeg);
          mutated = true;
        } else if (handleId === 'elastica-tip-load') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: -1 });
          p.tipLoad = clamp(round2(sp.tipLoad + d / 7), 0, 6);
          syncSliderBinding('tipLoad', p.tipLoad);
          mutated = true;
        } else if (handleId === 'elastica-length') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 1, y: 0 });
          p.lengthMm = clamp(Math.round(sp.lengthMm + d), 15, 220);
          syncSliderBinding('lengthMm', p.lengthMm);
          mutated = true;
        }
        break;
      }

      case 'homing-steering': {
        const p = state.params['homing-steering'];
        if (handleId === 'target') {
          p.targetX = clamp(Math.round(worldPos.x), -100, 140);
          p.targetY = clamp(Math.round(worldPos.y), -100, 140);
          syncSliderBinding('targetX', p.targetX);
          syncSliderBinding('targetY', p.targetY);
          mutated = true;
        } else if (handleId === 'homing-launch-angle') {
          p.startAngleDeg = clamp(Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (handleId === 'homing-orbit') {
          const leftAxis = axis ?? { x: 0, y: 1 };
          const d = dot2(sub2(worldPos, ctx.frozenAnchor), leftAxis);
          p.orbitBias = clamp(round2(d / 14), -1.1, 1.1);
          syncSliderBinding('orbitBias', p.orbitBias);
          mutated = true;
        } else if (handleId === 'homing-stop-radius') {
          const dist = Math.hypot(
            worldPos.x - ctx.frozenAnchor.x,
            worldPos.y - ctx.frozenAnchor.y,
          );
          p.stopRadiusMm = clamp(roundHalf(dist), 0.5, 18);
          syncSliderBinding('stopRadiusMm', p.stopRadiusMm);
          mutated = true;
        }
        break;
      }

      case 'two-end-bridge': {
        const p = state.params['two-end-bridge'];
        const sp = snap.params['two-end-bridge'];
        if (handleId === 'end') {
          p.spanMm = clamp(Math.round(worldPos.x), 10, 200);
          p.heightOffsetMm = clamp(Math.round(worldPos.y), -100, 100);
          syncSliderBinding('spanMm', p.spanMm);
          syncSliderBinding('heightOffsetMm', p.heightOffsetMm);
          mutated = true;
        } else if (handleId === 'bridge-start-angle') {
          p.startAngleDeg = clamp(Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (handleId === 'bridge-end-angle') {
          const ang =
            Math.atan2(worldPos.y - ctx.frozenAnchor.y, worldPos.x - ctx.frozenAnchor.x) *
            RAD_TO_DEG;
          p.endAngleDeg = clamp(Math.round(ang), -180, 180);
          syncSliderBinding('endAngleDeg', p.endAngleDeg);
          mutated = true;
        } else if (handleId === 'bridge-mid') {
          const chordLen = Math.max(1e-4, Math.hypot(sp.spanMm, sp.heightOffsetMm));
          const cDir: Vec2 = { x: sp.spanMm / chordLen, y: sp.heightOffsetMm / chordLen };
          const nChord: Vec2 = { x: -cDir.y, y: cDir.x };
          const along = dot2(worldPos, cDir) / chordLen;
          p.asymmetry = clamp(round2((along - 0.5) / 0.35), -0.6, 0.6);
          syncSliderBinding('asymmetry', p.asymmetry);
          if (p.solver !== 'biarc') {
            p.bulgeMm = clamp(Math.round(dot2(worldPos, nChord)), -50, 50);
            syncSliderBinding('bulgeMm', p.bulgeMm);
          }
          mutated = true;
        }
        break;
      }

      case 'shape-traits': {
        const p = state.params['shape-traits'];
        const sp = snap.params['shape-traits'];
        if (handleId === 'traits-span') {
          p.spanMm = clamp(Math.round(worldPos.x), 15, 220);
          syncSliderBinding('spanMm', p.spanMm);
          mutated = true;
        } else if (handleId === 'traits-apex') {
          p.apexU = clamp(round2(worldPos.x / Math.max(15, sp.spanMm)), 0.18, 0.82);
          p.archHeightMm = clamp(Math.round(worldPos.y), -80, 80);
          syncSliderBinding('apexU', p.apexU);
          syncSliderBinding('archHeightMm', p.archHeightMm);
          mutated = true;
        } else if (handleId === 'traits-fullness') {
          const pPeakX = sp.spanMm * sp.apexU;
          p.fullness = clamp(round2((pPeakX - worldPos.x - 6) / 10), 0.25, 1.75);
          syncSliderBinding('fullness', p.fullness);
          mutated = true;
        } else if (handleId === 'traits-swave') {
          const arch = sp.archHeightMm;
          const archRef = Math.abs(arch) >= 8 ? arch : arch >= 0 ? 22 : -22;
          p.sWave = clamp(round2(-worldPos.y / (archRef * 0.62)), -1.1, 1.1);
          syncSliderBinding('sWave', p.sWave);
          mutated = true;
        } else if (handleId === 'traits-tip-curl') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.tipCurlDeg = clamp(roundTo5(sp.tipCurlDeg + d * 6.0), -200, 200);
          syncSliderBinding('tipCurlDeg', p.tipCurlDeg);
          mutated = true;
        }
        break;
      }

      case 'corridor-glide': {
        const p = state.params['corridor-glide'];
        const sp = snap.params['corridor-glide'];
        if (handleId === 'corridor-launch-angle') {
          p.launchAngleDeg = clamp(
            Math.round(Math.atan2(worldPos.y, worldPos.x) * RAD_TO_DEG),
            -70,
            70,
          );
          syncSliderBinding('launchAngleDeg', p.launchAngleDeg);
          mutated = true;
        } else if (handleId === 'corridor-width') {
          const nMid = axis ?? { x: 0, y: 1 };
          const halfW = dot2(sub2(worldPos, ctx.frozenAnchor), nMid);
          p.corridorWidthMm = clamp(Math.round(halfW * 2), 6, 90);
          syncSliderBinding('corridorWidthMm', p.corridorWidthMm);
          mutated = true;
        } else if (handleId === 'corridor-bend-length') {
          // Exact closed-form circular-arc inverse: phi = atan2(y, x) = bend/2, L = chord / sinc(phi)
          const phi = clamp(Math.atan2(worldPos.y, worldPos.x), -80 * DEG, 80 * DEG);
          p.corridorBendDeg = clamp(Math.round(2 * phi * RAD_TO_DEG), -160, 160);
          if (ctx.shiftKey) {
            p.lengthMm = sp.lengthMm;
          } else {
            const sinc = Math.abs(phi) < 1e-4 ? 1 : Math.sin(phi) / phi;
            const chordDist = Math.hypot(worldPos.x, worldPos.y);
            p.lengthMm = clamp(Math.round(chordDist / sinc), 20, 320);
          }
          syncSliderBinding('corridorBendDeg', p.corridorBendDeg);
          syncSliderBinding('lengthMm', p.lengthMm);
          mutated = true;
        } else if (handleId === 'corridor-natural-turn') {
          const d = dot2(ctx.deltaWorld, axis ?? { x: 0, y: 1 });
          p.naturalTurnDegPerCm = clamp(roundHalf(sp.naturalTurnDegPerCm + d * 1.6), -40, 40);
          syncSliderBinding('naturalTurnDegPerCm', p.naturalTurnDegPerCm);
          mutated = true;
        }
        break;
      }
    }

    if (mutated && !snap.historyRecorded) {
      snap.historyRecorded = true;
      pushUndoSnapshot(snap.preDragHistory);
    }

    if (ctx.phase === 'end') {
      canvasDragSnap = null;
    }

    if (mutated) {
      markPresetCustom(state.activeParadigm);
      refreshTier3ModifiedBadges();
      recomputeAndUpdateCanvas(false);
    }
  }

  function handleCanvasReset(handleId: string, resetValue: number): void {
    const preResetSnap = captureHistorySnapshot();
    let mutated = false;

    switch (state.activeParadigm) {
      case 'derivative-graph-chain': {
        const chain = state.params['derivative-graph-chain'];
        const selIdx = clamp(state.selectedLinkIndex, 0, chain.links.length - 1);
        const link = chain.links[selIdx];
        if (handleId === 'chain-link-scale' && link) {
          link.scale = clamp(resetValue, -2.5, 2.5);
          syncSliderBinding('scale', link.scale);
          mutated = true;
        } else {
          const m = /^chain-corner-(\d+)$/.exec(handleId);
          if (m) {
            const idx = Number(m[1]);
            const target = chain.links[idx];
            if (target) {
              target.cornerTurnDeg = clamp(resetValue, -160, 160);
              if (idx === state.selectedLinkIndex) {
                syncSliderBinding('cornerTurnDeg', target.cornerTurnDeg);
              }
              mutated = true;
            }
          }
        }
        break;
      }

      case 'start-jet': {
        const p = state.params['start-jet'];
        if (handleId === 'jet-kappa0') {
          p.kappa0DegPerCm = resetValue;
          syncSliderBinding('kappa0DegPerCm', p.kappa0DegPerCm);
          mutated = true;
        } else if (handleId === 'jet-lean') {
          p.leanPull = resetValue;
          syncSliderBinding('leanPull', p.leanPull);
          mutated = true;
        } else if (handleId === 'jet-kappa-rate') {
          p.kappaRateDegPerCm2 = resetValue;
          syncSliderBinding('kappaRateDegPerCm2', p.kappaRateDegPerCm2);
          mutated = true;
        }
        break;
      }

      case 'aesthetic-law': {
        const p = state.params['aesthetic-law'];
        if (handleId === 'lac-kappa-start') {
          p.kappaStartDegPerCm = resetValue;
          syncSliderBinding('kappaStartDegPerCm', p.kappaStartDegPerCm);
          mutated = true;
        } else if (handleId === 'lac-alpha') {
          p.alpha = resetValue;
          syncSliderBinding('alpha', p.alpha);
          mutated = true;
        } else if (handleId === 'lac-kappa-end') {
          p.kappaEndDegPerCm = resetValue;
          syncSliderBinding('kappaEndDegPerCm', p.kappaEndDegPerCm);
          mutated = true;
        } else if (handleId === 'lac-inflection-u') {
          p.inflectionU = resetValue;
          syncSliderBinding('inflectionU', p.inflectionU);
          mutated = true;
        } else if (handleId === 'lac-catenary-a') {
          p.catenaryParamMm = resetValue;
          syncSliderBinding('catenaryParamMm', p.catenaryParamMm);
          mutated = true;
        }
        break;
      }

      case 'heavy-elastica': {
        const p = state.params['heavy-elastica'];
        if (handleId === 'elastica-stiffness') {
          p.stiffness = resetValue;
          syncSliderBinding('stiffness', p.stiffness);
          mutated = true;
        } else if (handleId === 'elastica-wind') {
          p.windForce = resetValue;
          syncSliderBinding('windForce', p.windForce);
          mutated = true;
        } else if (handleId === 'elastica-tip-load') {
          p.tipLoad = resetValue;
          syncSliderBinding('tipLoad', p.tipLoad);
          mutated = true;
        }
        break;
      }

      case 'homing-steering': {
        const p = state.params['homing-steering'];
        if (handleId === 'homing-orbit') {
          p.orbitBias = resetValue;
          syncSliderBinding('orbitBias', p.orbitBias);
          mutated = true;
        } else if (handleId === 'homing-stop-radius') {
          p.stopRadiusMm = resetValue;
          syncSliderBinding('stopRadiusMm', p.stopRadiusMm);
          mutated = true;
        }
        break;
      }

      case 'two-end-bridge': {
        const p = state.params['two-end-bridge'];
        if (handleId === 'bridge-mid') {
          p.asymmetry = 0;
          syncSliderBinding('asymmetry', 0);
          if (p.solver !== 'biarc') {
            p.bulgeMm = 0;
            syncSliderBinding('bulgeMm', 0);
          }
          mutated = true;
        }
        break;
      }

      case 'shape-traits': {
        const p = state.params['shape-traits'];
        if (handleId === 'traits-fullness') {
          p.fullness = resetValue;
          syncSliderBinding('fullness', p.fullness);
          mutated = true;
        } else if (handleId === 'traits-swave') {
          p.sWave = resetValue;
          syncSliderBinding('sWave', p.sWave);
          mutated = true;
        } else if (handleId === 'traits-tip-curl') {
          p.tipCurlDeg = resetValue;
          syncSliderBinding('tipCurlDeg', p.tipCurlDeg);
          mutated = true;
        }
        break;
      }

      case 'corridor-glide': {
        const p = state.params['corridor-glide'];
        if (handleId === 'corridor-launch-angle') {
          p.launchAngleDeg = resetValue;
          syncSliderBinding('launchAngleDeg', p.launchAngleDeg);
          mutated = true;
        } else if (handleId === 'corridor-width') {
          p.corridorWidthMm = resetValue;
          syncSliderBinding('corridorWidthMm', p.corridorWidthMm);
          mutated = true;
        } else if (handleId === 'corridor-natural-turn') {
          p.naturalTurnDegPerCm = resetValue;
          syncSliderBinding('naturalTurnDegPerCm', p.naturalTurnDegPerCm);
          mutated = true;
        }
        break;
      }
    }

    if (mutated) {
      clearUndoBurst();
      pushUndoSnapshot(preResetSnap);
      markPresetCustom(state.activeParadigm);
      refreshTier3ModifiedBadges();
      recomputeAndUpdateCanvas(false);
    }
  }

  function getJunctionPopoverState(linkIndex: number): SpineJunctionPopoverState | null {
    if (state.activeParadigm !== 'derivative-graph-chain') return null;
    const chain = state.params['derivative-graph-chain'];
    if (linkIndex <= 0 || linkIndex >= chain.links.length) return null;
    const link = chain.links[linkIndex];
    const prevLink = chain.links[linkIndex - 1];
    const chainRes = currentResult as DerivativeChainResult;
    const b = chainRes.linkBoundaries.find((item) => item.linkIndex === linkIndex);

    let incomingSummary: string | undefined;
    if (b && typeof b.prevThetaRad === 'number' && typeof b.prevKappaRadMm === 'number') {
      const thDeg = formatNum(b.prevThetaRad * RAD_TO_DEG, 1, true);
      const kDegCm = formatNum(b.prevKappaRadMm * RAD_MM_TO_DEG_PER_CM, 1, true);
      const dkDegCm2 =
        typeof b.prevDkappaDsRadMm2 === 'number'
          ? ` · κ′ ${formatNum(b.prevDkappaDsRadMm2 * RAD_MM2_TO_DEG_PER_CM2, 1, true)} °/cm²`
          : '';
      incomingSummary = `Ingresso T${linkIndex}: θ ${thDeg}° · κ ${kDegCm} °/cm${dkDegCm2}`;
    }

    return {
      linkIndex,
      linkLabel: link.label,
      prevLinkLabel: prevLink?.label ?? `Tratto ${linkIndex}`,
      joinContinuity: link.joinContinuity,
      anchorGraphToJoin: resolveAnchorFlag(link),
      cornerTurnDeg: link.cornerTurnDeg ?? 0,
      incomingSummary,
    };
  }

  function handleUpdateJunction(linkIndex: number, patch: SpineJunctionPatch): void {
    if (state.activeParadigm !== 'derivative-graph-chain') return;
    const chain = state.params['derivative-graph-chain'];
    const link = chain.links[linkIndex];
    if (!link || linkIndex <= 0) return;

    const changingContinuity =
      patch.joinContinuity !== undefined && link.joinContinuity !== patch.joinContinuity;
    const changingAnchor =
      patch.anchorGraphToJoin !== undefined &&
      resolveAnchorFlag(link) !== patch.anchorGraphToJoin;

    if (changingContinuity || changingAnchor) {
      recordDiscreteUndo();
    } else if (patch.cornerTurnDeg !== undefined) {
      recordCoalescedUndo(`junction-corner-${linkIndex}`);
    }

    let structuralChange = false;

    if (changingContinuity && patch.joinContinuity !== undefined) {
      link.joinContinuity = patch.joinContinuity;
      structuralChange = true;
    }
    if (patch.anchorGraphToJoin !== undefined) {
      link.anchorGraphToJoin = patch.anchorGraphToJoin;
      structuralChange = true;
    }
    if (patch.cornerTurnDeg !== undefined) {
      link.cornerTurnDeg = clamp(Math.round(patch.cornerTurnDeg), -160, 160);
      if (linkIndex === state.selectedLinkIndex) {
        syncSliderBinding('cornerTurnDeg', link.cornerTurnDeg);
      }
    }
    if (patch.selectLink) {
      state.selectedLinkIndex = linkIndex;
      structuralChange = true;
    }

    if (changingContinuity || changingAnchor || patch.cornerTurnDeg !== undefined) {
      markPresetCustom('derivative-graph-chain');
    }
    if (structuralChange) {
      renderInspector();
    } else {
      refreshTier3ModifiedBadges();
    }
    recomputeAndUpdateCanvas(false);
  }

  function handleCanvasHoverU(u: number | null): void {
    state.hoverU = u;
    if (!graphHandle) return;
    const mappedU =
      state.activeParadigm === 'derivative-graph-chain' ? globalToLocalU(u) : u;
    graphHandle.update({ hoverU: mappedU });
  }

  function handleGraphHoverU(uGraph: number | null): void {
    const gU =
      state.activeParadigm === 'derivative-graph-chain' ? localToGlobalU(uGraph) : uGraph;
    state.hoverU = gU;
    canvasHandle?.update({ hoverU: gU });
  }

  // -------------------------------------------------------------------------
  // Mount Persistent Canvas View (showTelemetryStrips: false — Dock Below!)
  // -------------------------------------------------------------------------

  canvasHandle = mountSpineCanvasView(canvasHost, {
    result: currentResult,
    overlays: state.overlays,
    hoverU: null,
    selectedLinkIndex: state.selectedLinkIndex,
    showTelemetryStrips: false,
    onDragHandle: handleCanvasDrag,
    onResetHandle: handleCanvasReset,
    onActiveHandleChange: (info) => {
      setSyncedParamKeys(info?.paramKeys ?? null);
    },
    onSelectLink: (linkIndex) => {
      if (state.activeParadigm === 'derivative-graph-chain') {
        selectChainLink(linkIndex);
      }
    },
    getJunctionPopoverState,
    onUpdateJunction: handleUpdateJunction,
    onToggleHandles: (enabled) => {
      state.overlays.handles = enabled;
      syncOverlayButtons();
    },
    onHoverU: handleCanvasHoverU,
  });

  // -------------------------------------------------------------------------
  // Unified Bottom Interactive Graph Studio (All 8 Paradigms — Knots & Pins)
  // -------------------------------------------------------------------------

  function buildChainAnchorContext(
    chain: DerivativeChainParams,
    chainRes: DerivativeChainResult,
    selIdx: number,
  ): GraphAnchorContext | null {
    if (selIdx <= 0) return null;
    const link = chain.links[selIdx];
    const prevLink = chain.links[selIdx - 1];
    if (!link) return null;

    const b = chainRes.linkBoundaries.find((item) => item.linkIndex === selIdx);
    const anchored = resolveAnchorFlag(link);
    const join = link.joinContinuity;
    const scale = link.scale;
    const g0Val = evalSpineGraph(link.knots, 0, 0).value;
    const prevLinkLabel = prevLink?.label ?? `Tratto ${selIdx}`;

    if (link.driveOrder === 'curvature') {
      const prevKDegCm = (b?.prevKappaRadMm ?? 0) * RAD_MM_TO_DEG_PER_CM;
      const pinsStartKnot = (join === 'G2' || join === 'G3') && anchored;
      const effectiveShift = pinsStartKnot ? prevKDegCm - scale * g0Val : 0;
      return {
        incomingValue: prevKDegCm,
        anchored,
        pinsStartKnot,
        effectiveShift,
        scale,
        prevLinkLabel,
        joinContinuity: join,
      };
    }

    if (link.driveOrder === 'curvature-rate') {
      const prevDkDegCm2 = (b?.prevDkappaDsRadMm2 ?? 0) * RAD_MM2_TO_DEG_PER_CM2;
      const pinsStartKnot = join === 'G3' && anchored;
      const effectiveShift = pinsStartKnot ? prevDkDegCm2 - scale * g0Val : 0;
      return {
        incomingValue: prevDkDegCm2,
        anchored,
        pinsStartKnot,
        effectiveShift,
        scale,
        prevLinkLabel,
        joinContinuity: join,
      };
    }

    if (link.driveOrder === 'angle') {
      const pinsStartKnot = join !== 'G0' && anchored;
      const effectiveShift = pinsStartKnot ? -scale * g0Val : 0;
      return {
        incomingValue: 0,
        anchored,
        pinsStartKnot,
        effectiveShift,
        scale,
        prevLinkLabel,
        joinContinuity: join,
      };
    }

    // curvature-accel: raw graph evaluated directly, seam toggle still exposed for entry inheritance
    return {
      incomingValue: 0,
      anchored,
      pinsStartKnot: false,
      effectiveShift: 0,
      scale,
      prevLinkLabel,
      joinContinuity: join,
    };
  }

  function buildParametricPinsForResult(
    id: Exclude<SpineParadigmId, 'derivative-graph-chain'>,
    channel: GraphChannelId,
    series: Record<GraphChannelId, GraphSamplePoint[]>,
  ): { pins: ParametricGraphPin[]; pinChannels: GraphChannelId[] } {
    const kSamples = series.kappa;
    const thSamples = series.theta;
    const dkSamples = series.dkappa;
    const kStart = evalSeriesAtU(kSamples, 0);
    const kMid = evalSeriesAtU(kSamples, 0.5);
    const kEnd = evalSeriesAtU(kSamples, 1);
    const thEnd = evalSeriesAtU(thSamples, 1);
    const dkEnd = evalSeriesAtU(dkSamples, 1);

    switch (id) {
      case 'start-jet': {
        const p = state.params['start-jet'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta', 'dkappa'];
        if (channel === 'kappa') {
          const Lcm = Math.max(0.5, p.lengthMm / 10);
          const pins: ParametricGraphPin[] = [
            {
              id: 'jet-k0',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 0,
              v: p.kappa0DegPerCm,
              label: 'κ₀',
              valueBadge: `κ₀ ${formatNum(p.kappa0DegPerCm, 0, true)} °/cm`,
              hint: 'Trascina verticalmente per variare la curvatura iniziale κ₀',
            },
            {
              id: 'jet-kRate',
              kind: 'slope',
              u: 0,
              v: p.kappa0DegPerCm,
              slope: p.kappaRateDegPerCm2 * Lcm,
              label: 'κ′₀',
              valueBadge: `κ′₀ ${formatNum(p.kappaRateDegPerCm2, 1, true)} °/cm²`,
              hint: 'Inclina la leva tangente per variare κ′₀ (tasso iniziale di curvatura)',
            },
            {
              id: 'jet-kEnd',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 1,
              v: kEnd,
              label: 'κ″₀',
              valueBadge: `κ″₀ ${formatNum(p.kappaAccelDegPerCm3, 1, true)} °/cm³`,
              hint: 'Trascina il capo finale di κ(u) per variare l’accelerazione κ″₀',
            },
          ];
          if (Math.abs(p.swayAmpDegPerCm) > 0.01) {
            const uSway = clamp(0.25 / Math.max(0.2, p.swayCycles), 0.1, 0.9);
            pins.push({
              id: 'jet-sway',
              kind: 'value',
              axis: 'xy',
              glyph: 'ring',
              u: uSway,
              v: evalSeriesAtU(kSamples, uSway),
              label: 'Onda',
              valueBadge: `Onda ${formatNum(p.swayAmpDegPerCm, 0, true)} °/cm · ${p.swayCycles.toFixed(1)}c`,
              hint: 'Trascina in verticale per l’ampiezza dell’onda armonica e in orizzontale per i cicli',
            });
          }
          return { pins, pinChannels };
        }
        if (channel === 'theta') {
          const pins: ParametricGraphPin[] = [
            {
              id: 'jet-th0',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 0,
              v: p.startAngleDeg,
              label: 'θ₀',
              valueBadge: `θ₀ ${formatNum(p.startAngleDeg, 0, true)}°`,
              hint: 'Trascina verticalmente per variare la direzione iniziale θ₀',
            },
          ];
          if (p.leanPull > 0.02) {
            pins.push({
              id: 'jet-lean',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 1,
              v: p.leanAngleDeg,
              label: 'Inclinazione',
              valueBadge: `Inclin. ${formatNum(p.leanAngleDeg, 0, true)}°`,
              hint: 'Trascina verticalmente per ruotare la direzione del tropismo',
            });
          }
          return { pins, pinChannels };
        }
        return {
          pinChannels,
          pins: [
            {
              id: 'jet-dk0',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 0,
              v: p.kappaRateDegPerCm2,
              label: 'κ′₀',
              valueBadge: `κ′₀ ${formatNum(p.kappaRateDegPerCm2, 1, true)} °/cm²`,
              hint: 'Trascina verticalmente per regolare la variazione iniziale κ′₀',
            },
            {
              id: 'jet-dk1',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 1,
              v: dkEnd,
              label: 'κ″₀',
              valueBadge: `κ″₀ ${formatNum(p.kappaAccelDegPerCm3, 1, true)} °/cm³`,
              hint: 'Trascina verticalmente la fine di κ′(u) per variare l’accelerazione κ″₀',
            },
          ],
        };
      }

      case 'aesthetic-law': {
        const p = state.params['aesthetic-law'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'lac-th0',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.startAngleDeg,
                label: 'θ₀',
                valueBadge: `θ₀ ${formatNum(p.startAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per regolare l’angolo iniziale θ₀',
              },
            ],
          };
        }
        if (channel !== 'kappa') return { pins: [], pinChannels };
        if (p.law === 'log-aesthetic') {
          return {
            pinChannels,
            pins: [
              {
                id: 'lac-k0',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.kappaStartDegPerCm,
                label: 'κ inizio',
                valueBadge: `κ inizio ${formatNum(p.kappaStartDegPerCm, 0, true)} °/cm`,
                hint: 'Trascina verticalmente per la curvatura iniziale',
              },
              {
                id: 'lac-alpha',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0.5,
                v: kMid,
                label: 'α',
                valueBadge: `α = ${formatNum(p.alpha, 2, true)}`,
                hint: 'Trascina il ventre della curva κ per spazzare l’esponente estetico α (−1 Clotoide · 0 Nielsen · +1 Log)',
              },
              {
                id: 'lac-k1',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: p.kappaEndDegPerCm,
                label: 'κ fine',
                valueBadge: `κ fine ${formatNum(p.kappaEndDegPerCm, 0, true)} °/cm`,
                hint: 'Trascina verticalmente per la curvatura finale',
              },
            ],
          };
        }
        if (p.law === 'glac-s') {
          const uHalf = 0.5 * p.inflectionU;
          return {
            pinChannels,
            pins: [
              {
                id: 'glac-k0',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.kappaStartDegPerCm,
                label: 'κ lobo 1',
                valueBadge: `κ₁ ${formatNum(p.kappaStartDegPerCm, 0, true)} °/cm`,
                hint: 'Trascina verticalmente per la curvatura del primo lobo',
              },
              {
                id: 'glac-alpha',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: uHalf,
                v: evalSeriesAtU(kSamples, uHalf),
                label: 'α',
                valueBadge: `α = ${formatNum(p.alpha, 2, true)}`,
                hint: 'Trascina verticalmente il fianco del primo lobo per modellare l’esponente α',
              },
              {
                id: 'glac-inf',
                kind: 'value',
                axis: 'x',
                glyph: 'diamond',
                u: p.inflectionU,
                v: 0,
                label: 'Flesso',
                valueBadge: `Flesso ${Math.round(p.inflectionU * 100)}%`,
                hint: 'Scorri lungo lo zero per spostare la posizione del flesso u',
              },
              {
                id: 'glac-k1',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: kEnd,
                label: 'κ lobo 2',
                valueBadge: `κ₂ ${Math.round(Math.abs(p.kappaEndDegPerCm))} °/cm`,
                hint: 'Trascina verticalmente per regolare la curvatura del secondo lobo',
              },
            ],
          };
        }
        // intrinsic-catenary
        return {
          pinChannels,
          pins: [
            {
              id: 'cat-peak',
              kind: 'value',
              axis: 'y',
              glyph: 'ring',
              u: 0.5,
              v: kMid,
              label: 'Vertice a',
              valueBadge: `a = ${Math.round(p.catenaryParamMm)} mm`,
              hint: 'Trascina il picco centrale per variare il parametro catenaria a (attraversa lo 0 per invertire verso)',
            },
          ],
        };
      }

      case 'heavy-elastica': {
        const p = state.params['heavy-elastica'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'kappa') {
          const uPeak = findPeakAbsU(kSamples, 0.15, 0.9, 0.55);
          return {
            pinChannels,
            pins: [
              {
                id: 'el-rootLoad',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: kStart,
                label: 'Peso fiore',
                valueBadge: `Peso ${p.tipLoad.toFixed(2)}`,
                hint: 'Trascina verticalmente la curvatura alla radice per dosare il peso del fiore',
              },
              {
                id: 'el-peakTaper',
                kind: 'value',
                axis: 'xy',
                glyph: 'ring',
                u: uPeak,
                v: evalSeriesAtU(kSamples, uPeak),
                label: 'EI · Rastr.',
                valueBadge: `EI ${p.stiffness.toFixed(2)} · r ${p.taperRatio.toFixed(2)}`,
                hint: 'Trascina in verticale per rigidezza EI e in orizzontale per la rastremazione punta',
              },
            ],
          };
        }
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'el-rootTh',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.rootAngleDeg,
                label: 'Radice θ₀',
                valueBadge: `Radice ${formatNum(p.rootAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per variare l’angolo d’incastro alla radice',
              },
              {
                id: 'el-tipDroop',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: thEnd,
                label: 'Piegamento',
                valueBadge: `Peso ${p.tipLoad.toFixed(2)}`,
                hint: 'Trascina l’angolo in cima per regolare il peso del fiore',
              },
            ],
          };
        }
        return { pins: [], pinChannels };
      }

      case 'homing-steering': {
        const p = state.params['homing-steering'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'kappa') {
          const uPeak = findPeakAbsU(kSamples, 0.12, 0.85, 0.35);
          return {
            pinChannels,
            pins: [
              {
                id: 'hom-k0',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.kappa0DegPerCm,
                label: 'κ₀',
                valueBadge: `κ₀ ${formatNum(p.kappa0DegPerCm, 0, true)} °/cm`,
                hint: 'Trascina verticalmente per la curvatura di lancio κ₀',
              },
              {
                id: 'hom-agility',
                kind: 'value',
                axis: 'xy',
                glyph: 'ring',
                u: uPeak,
                v: evalSeriesAtU(kSamples, uPeak),
                label: 'Agilità',
                valueBadge: `Agil. ${p.turnAgility.toFixed(2)} · Smorz. ${p.damping.toFixed(2)}`,
                hint: 'Trascina in verticale per l’agilità di sterzata e in orizzontale per lo smorzamento',
              },
              {
                id: 'hom-orbit',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: kEnd,
                label: 'Orbita',
                valueBadge: `Orbita ${formatNum(p.orbitBias, 2, true)}`,
                hint: 'Trascina verticalmente la coda per variare la tendenza all’orbita',
              },
            ],
          };
        }
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'hom-th0',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.startAngleDeg,
                label: 'Lancio θ₀',
                valueBadge: `Lancio ${formatNum(p.startAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per regolare l’angolo di lancio',
              },
            ],
          };
        }
        return { pins: [], pinChannels };
      }

      case 'two-end-bridge': {
        const p = state.params['two-end-bridge'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'kappa') {
          const uMid = clamp(0.5 + p.asymmetry * 0.35, 0.2, 0.8);
          const isBiarc = p.solver === 'biarc';
          return {
            pinChannels,
            pins: [
              {
                id: 'br-tension',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0.15,
                v: evalSeriesAtU(kSamples, 0.15),
                label: 'Tensione',
                valueBadge: `Tensione ${p.tension.toFixed(2)}`,
                hint: 'Trascina verticalmente per tendere o rilassare il raccordo',
              },
              {
                id: 'br-mid',
                kind: 'value',
                axis: isBiarc ? 'x' : 'xy',
                glyph: 'ring',
                u: uMid,
                v: evalSeriesAtU(kSamples, uMid),
                label: isBiarc ? 'Asimmetria' : 'Asimm. · Pancia',
                valueBadge: isBiarc
                  ? `Asimm. ${formatNum(p.asymmetry, 2, true)}`
                  : `Asimm. ${formatNum(p.asymmetry, 2, true)} · Pancia ${formatNum(p.bulgeMm, 0, true)} mm`,
                hint: isBiarc
                  ? 'Scorri orizzontalmente per spostare l’asimmetria del biarco'
                  : 'Trascina in orizzontale per l’asimmetria e in verticale per la pancia centrale',
              },
            ],
          };
        }
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'br-thA',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.startAngleDeg,
                label: 'Capo A',
                valueBadge: `Capo A ${formatNum(p.startAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per regolare l’angolo al capo A',
              },
              {
                id: 'br-thB',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: thEnd,
                label: 'Capo B',
                valueBadge: `Capo B ${formatNum(p.endAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per regolare l’angolo al capo B',
              },
            ],
          };
        }
        return { pins: [], pinChannels };
      }

      case 'shape-traits': {
        const p = state.params['shape-traits'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'kappa') {
          const sTroughU = clamp(p.apexU + (1 - p.apexU) * 0.56, p.apexU + 0.14, 0.9);
          return {
            pinChannels,
            pins: [
              {
                id: 'st-apex',
                kind: 'value',
                axis: 'xy',
                glyph: 'ring',
                u: p.apexU,
                v: evalSeriesAtU(kSamples, p.apexU),
                label: 'Picco',
                valueBadge: `Picco ${Math.round(p.apexU * 100)}% · Freccia ${formatNum(p.archHeightMm, 0, true)} mm`,
                hint: 'Trascina in orizzontale per spostare il picco e in verticale per la freccia arco',
              },
              {
                id: 'st-sWave',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: sTroughU,
                v: evalSeriesAtU(kSamples, sTroughU),
                label: 'Onda S',
                valueBadge: `Onda S ${formatNum(p.sWave, 2, true)}`,
                hint: 'Trascina verticalmente per dosare la controcurva dell’onda a S',
              },
              {
                id: 'st-tipCurl',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: kEnd,
                label: 'Ricciolo',
                valueBadge: `Ricciolo ${formatNum(p.tipCurlDeg, 0, true)}°`,
                hint: 'Trascina la punta per avvolgere o distendere il ricciolo finale',
              },
            ],
          };
        }
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'st-tipTh',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: thEnd,
                label: 'Ricciolo punta',
                valueBadge: `Ricciolo ${formatNum(p.tipCurlDeg, 0, true)}°`,
                hint: 'Trascina l’angolo finale per regolare il ricciolo in punta 1:1 in gradi',
              },
            ],
          };
        }
        return { pins: [], pinChannels };
      }

      case 'corridor-glide': {
        const p = state.params['corridor-glide'];
        const pinChannels: GraphChannelId[] = ['kappa', 'theta'];
        if (channel === 'kappa') {
          const uBounce = findPeakAbsU(kSamples, 0.15, 0.9, 0.5);
          return {
            pinChannels,
            pins: [
              {
                id: 'cor-nat',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: kStart,
                label: 'Curv. nat.',
                valueBadge: `Curv. nat. ${formatNum(p.naturalTurnDegPerCm, 1, true)} °/cm`,
                hint: 'Trascina verticalmente per la tendenza di curvatura naturale',
              },
              {
                id: 'cor-wall',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: uBounce,
                v: evalSeriesAtU(kSamples, uBounce),
                label: 'Pareti',
                valueBadge: `Pareti ${p.wallStiffness.toFixed(1)}`,
                hint: 'Trascina verticalmente il picco di rimbalzo per la forza elastica delle pareti',
              },
            ],
          };
        }
        if (channel === 'theta') {
          return {
            pinChannels,
            pins: [
              {
                id: 'cor-launch',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 0,
                v: p.launchAngleDeg,
                label: 'Lancio',
                valueBadge: `Lancio ${formatNum(p.launchAngleDeg, 0, true)}°`,
                hint: 'Trascina verticalmente per regolare l’angolo di lancio (±70°)',
              },
              {
                id: 'cor-bend',
                kind: 'value',
                axis: 'y',
                glyph: 'ring',
                u: 1,
                v: thEnd,
                label: 'Curva corr.',
                valueBadge: `Corridoio ${formatNum(p.corridorBendDeg, 0, true)}°`,
                hint: 'Trascina verticalmente l’angolo in uscita per curvare il corridoio',
              },
            ],
          };
        }
        return { pins: [], pinChannels };
      }
    }
  }

  interface PinDragSnapshot {
    pinId: string;
    paradigm: SpineParadigmId;
    params: AllParadigmParams;
    startU: number;
    startV: number;
    k0: number;
    th1: number;
    arcLengthMm: number;
    preDragHistory: HistorySnapshot;
    historyRecorded: boolean;
  }

  let pinDragSnap: PinDragSnapshot | null = null;

  function paramKeysForPin(pinId: string): string[] {
    switch (pinId) {
      case 'jet-k0':
        return ['kappa0DegPerCm'];
      case 'jet-kRate':
      case 'jet-dk0':
        return ['kappaRateDegPerCm2'];
      case 'jet-kEnd':
      case 'jet-dk1':
        return ['kappaAccelDegPerCm3'];
      case 'jet-sway':
        return ['swayAmpDegPerCm', 'swayCycles'];
      case 'jet-th0':
      case 'lac-th0':
      case 'hom-th0':
      case 'br-thA':
        return ['startAngleDeg'];
      case 'jet-lean':
        return ['leanAngleDeg'];
      case 'lac-k0':
      case 'glac-k0':
        return ['kappaStartDegPerCm'];
      case 'lac-k1':
      case 'glac-k1':
        return ['kappaEndDegPerCm'];
      case 'lac-alpha':
      case 'glac-alpha':
        return ['alpha'];
      case 'glac-inf':
        return ['inflectionU'];
      case 'cat-peak':
        return ['catenaryParamMm', 'kappaStartDegPerCm'];
      case 'el-rootLoad':
      case 'el-tipDroop':
        return ['tipLoad'];
      case 'el-peakTaper':
        return ['taperRatio', 'stiffness'];
      case 'el-rootTh':
        return ['rootAngleDeg'];
      case 'hom-k0':
        return ['kappa0DegPerCm'];
      case 'hom-agility':
        return ['turnAgility', 'damping'];
      case 'hom-orbit':
        return ['orbitBias'];
      case 'br-tension':
        return ['tension'];
      case 'br-mid':
        return state.params['two-end-bridge'].solver === 'biarc'
          ? ['asymmetry']
          : ['asymmetry', 'bulgeMm'];
      case 'br-thB':
        return ['endAngleDeg'];
      case 'st-apex':
        return ['apexU', 'archHeightMm'];
      case 'st-sWave':
        return ['sWave'];
      case 'st-tipCurl':
      case 'st-tipTh':
        return ['tipCurlDeg'];
      case 'cor-nat':
        return ['naturalTurnDegPerCm'];
      case 'cor-wall':
        return ['wallStiffness'];
      case 'cor-launch':
        return ['launchAngleDeg'];
      case 'cor-bend':
        return ['corridorBendDeg'];
      default:
        return [];
    }
  }

  function capturePinDragSnapshot(ev: GraphPinDragEvent): PinDragSnapshot {
    const series = buildTelemetryChannelSeries(currentResult.telemetry, false, 160);
    return {
      pinId: ev.pinId,
      paradigm: state.activeParadigm,
      params: cloneAllParams(state.params),
      startU: ev.u,
      startV: ev.v,
      k0: evalSeriesAtU(series.kappa, 0),
      th1: evalSeriesAtU(series.theta, 1),
      arcLengthMm: currentResult.arcLengthMm,
      preDragHistory: captureHistorySnapshot(),
      historyRecorded: false,
    };
  }

  function handleGraphPinDrag(ev: GraphPinDragEvent): void {
    if (ev.phase === 'start') {
      clearUndoBurst();
      pinDragSnap = capturePinDragSnapshot(ev);
      setSyncedParamKeys(paramKeysForPin(ev.pinId));
      return;
    }

    if (
      !pinDragSnap ||
      pinDragSnap.pinId !== ev.pinId ||
      pinDragSnap.paradigm !== state.activeParadigm
    ) {
      pinDragSnap = capturePinDragSnapshot(ev);
    }

    const snap = pinDragSnap;
    let mutated = false;

    switch (state.activeParadigm) {
      case 'start-jet': {
        const p = state.params['start-jet'];
        const sp = snap.params['start-jet'];
        const Lcm = Math.max(0.5, sp.lengthMm / 10);
        if (ev.pinId === 'jet-k0') {
          p.kappa0DegPerCm = clamp(Math.round(ev.v), -120, 120);
          syncSliderBinding('kappa0DegPerCm', p.kappa0DegPerCm);
          mutated = true;
        } else if (ev.pinId === 'jet-kRate') {
          p.kappaRateDegPerCm2 = clamp(roundHalf((ev.slope ?? 0) / Lcm), -80, 80);
          syncSliderBinding('kappaRateDegPerCm2', p.kappaRateDegPerCm2);
          mutated = true;
        } else if (ev.pinId === 'jet-kEnd') {
          const denom = Math.max(0.25, 0.5 * Lcm * Lcm * Math.exp(-sp.expDecay));
          p.kappaAccelDegPerCm3 = clamp(
            roundHalf(sp.kappaAccelDegPerCm3 + ev.dv / denom),
            -60,
            60,
          );
          syncSliderBinding('kappaAccelDegPerCm3', p.kappaAccelDegPerCm3);
          mutated = true;
        } else if (ev.pinId === 'jet-sway') {
          p.swayAmpDegPerCm = clamp(Math.round(sp.swayAmpDegPerCm + ev.dv), -90, 90);
          p.swayCycles = clamp(round1(0.25 / Math.max(0.05, ev.u)), 0.2, 5);
          syncSliderBinding('swayAmpDegPerCm', p.swayAmpDegPerCm);
          syncSliderBinding('swayCycles', p.swayCycles);
          mutated = true;
        } else if (ev.pinId === 'jet-th0') {
          p.startAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (ev.pinId === 'jet-lean') {
          p.leanAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('leanAngleDeg', p.leanAngleDeg);
          mutated = true;
        } else if (ev.pinId === 'jet-dk0') {
          p.kappaRateDegPerCm2 = clamp(roundHalf(ev.v), -80, 80);
          syncSliderBinding('kappaRateDegPerCm2', p.kappaRateDegPerCm2);
          mutated = true;
        } else if (ev.pinId === 'jet-dk1') {
          p.kappaAccelDegPerCm3 = clamp(
            roundHalf(sp.kappaAccelDegPerCm3 + ev.dv / Lcm),
            -60,
            60,
          );
          syncSliderBinding('kappaAccelDegPerCm3', p.kappaAccelDegPerCm3);
          mutated = true;
        }
        break;
      }

      case 'aesthetic-law': {
        const p = state.params['aesthetic-law'];
        const sp = snap.params['aesthetic-law'];
        if (ev.pinId === 'lac-k0' || ev.pinId === 'glac-k0') {
          p.kappaStartDegPerCm = clamp(Math.round(ev.v), -100, 100);
          syncSliderBinding('kappaStartDegPerCm', p.kappaStartDegPerCm);
          mutated = true;
        } else if (ev.pinId === 'lac-k1') {
          p.kappaEndDegPerCm = clamp(Math.round(ev.v), -100, 100);
          syncSliderBinding('kappaEndDegPerCm', p.kappaEndDegPerCm);
          mutated = true;
        } else if (ev.pinId === 'glac-k1') {
          p.kappaEndDegPerCm = clamp(Math.round(Math.abs(ev.v)), 1, 100);
          syncSliderBinding('kappaEndDegPerCm', p.kappaEndDegPerCm);
          mutated = true;
        } else if (ev.pinId === 'lac-alpha') {
          p.alpha = solveLacAlphaFromMidKappa(
            sp.kappaStartDegPerCm,
            sp.kappaEndDegPerCm,
            Math.abs(ev.v),
            sp.alpha,
            ev.dv,
          );
          syncSliderBinding('alpha', p.alpha);
          mutated = true;
        } else if (ev.pinId === 'glac-inf') {
          p.inflectionU = clamp(round2(ev.u), 0.15, 0.85);
          syncSliderBinding('inflectionU', p.inflectionU);
          mutated = true;
        } else if (ev.pinId === 'glac-alpha') {
          const peakA = Math.max(1, Math.abs(sp.kappaStartDegPerCm));
          const ratio = clamp(Math.abs(ev.v) / peakA, 0.05, 0.96);
          const gamma = clamp(Math.log(ratio) / Math.log(0.5), 0.5, 2.8);
          p.alpha = clamp(round2((1.5 - 1 / gamma) / 0.35), -2, 2.5);
          syncSliderBinding('alpha', p.alpha);
          mutated = true;
        } else if (ev.pinId === 'cat-peak') {
          p.catenaryParamMm = clamp(
            Math.round(RAD_MM_TO_DEG_PER_CM / Math.max(6, Math.abs(ev.v))),
            4,
            90,
          );
          if (Math.abs(ev.v) > 2 && (ev.v >= 0) !== (p.kappaStartDegPerCm >= 0)) {
            const mag = Math.max(10, Math.abs(p.kappaStartDegPerCm));
            p.kappaStartDegPerCm = ev.v >= 0 ? mag : -mag;
            syncSliderBinding('kappaStartDegPerCm', p.kappaStartDegPerCm);
          }
          syncSliderBinding('catenaryParamMm', p.catenaryParamMm);
          mutated = true;
        } else if (ev.pinId === 'lac-th0') {
          p.startAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        }
        break;
      }

      case 'heavy-elastica': {
        const p = state.params['heavy-elastica'];
        const sp = snap.params['heavy-elastica'];
        if (ev.pinId === 'el-rootLoad') {
          const dir =
            Math.abs(snap.k0) < 2
              ? Math.cos(sp.rootAngleDeg * DEG) >= 0
                ? -1
                : 1
              : snap.k0 <= 0
                ? -1
                : 1;
          p.tipLoad = clamp(round2(sp.tipLoad + (ev.dv * dir) / 22), 0, 6);
          syncSliderBinding('tipLoad', p.tipLoad);
          mutated = true;
        } else if (ev.pinId === 'el-peakTaper') {
          p.taperRatio = clamp(round2(1.05 - ev.u * 0.95), 0.25, 1.0);
          p.stiffness = clamp(
            round2(
              sp.stiffness *
                clamp((Math.abs(snap.startV) + 4) / (Math.abs(ev.v) + 4), 0.25, 4),
            ),
            0.25,
            6,
          );
          syncSliderBinding('taperRatio', p.taperRatio);
          syncSliderBinding('stiffness', p.stiffness);
          mutated = true;
        } else if (ev.pinId === 'el-rootTh') {
          p.rootAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('rootAngleDeg', p.rootAngleDeg);
          mutated = true;
        } else if (ev.pinId === 'el-tipDroop') {
          const dir = snap.th1 - sp.rootAngleDeg <= 0 ? -1 : 1;
          p.tipLoad = clamp(round2(sp.tipLoad + (ev.dv * dir) / 35), 0, 6);
          syncSliderBinding('tipLoad', p.tipLoad);
          mutated = true;
        }
        break;
      }

      case 'homing-steering': {
        const p = state.params['homing-steering'];
        const sp = snap.params['homing-steering'];
        if (ev.pinId === 'hom-k0') {
          p.kappa0DegPerCm = clamp(Math.round(ev.v), -80, 80);
          syncSliderBinding('kappa0DegPerCm', p.kappa0DegPerCm);
          mutated = true;
        } else if (ev.pinId === 'hom-agility') {
          p.turnAgility = clamp(
            round2(sp.turnAgility + (Math.abs(ev.v) - Math.abs(snap.startV)) / 25),
            0.1,
            5,
          );
          p.damping = clamp(round2(sp.damping + ev.du * 4), 0.15, 5);
          syncSliderBinding('turnAgility', p.turnAgility);
          syncSliderBinding('damping', p.damping);
          mutated = true;
        } else if (ev.pinId === 'hom-orbit') {
          p.orbitBias = clamp(round2(sp.orbitBias + ev.dv / 45), -1.1, 1.1);
          syncSliderBinding('orbitBias', p.orbitBias);
          mutated = true;
        } else if (ev.pinId === 'hom-th0') {
          p.startAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        }
        break;
      }

      case 'two-end-bridge': {
        const p = state.params['two-end-bridge'];
        const sp = snap.params['two-end-bridge'];
        if (ev.pinId === 'br-tension') {
          p.tension = clamp(
            round2(sp.tension - (Math.abs(ev.v) - Math.abs(snap.startV)) * 0.025),
            0.4,
            2.4,
          );
          syncSliderBinding('tension', p.tension);
          mutated = true;
        } else if (ev.pinId === 'br-mid') {
          p.asymmetry = clamp(round2((ev.u - 0.5) / 0.35), -0.6, 0.6);
          syncSliderBinding('asymmetry', p.asymmetry);
          if (p.solver !== 'biarc') {
            p.bulgeMm = clamp(Math.round(sp.bulgeMm - ev.dv * 0.8), -50, 50);
            syncSliderBinding('bulgeMm', p.bulgeMm);
          }
          mutated = true;
        } else if (ev.pinId === 'br-thA') {
          p.startAngleDeg = clamp(Math.round(ev.v), -180, 180);
          syncSliderBinding('startAngleDeg', p.startAngleDeg);
          mutated = true;
        } else if (ev.pinId === 'br-thB') {
          p.endAngleDeg = clamp(Math.round(wrapDeg(sp.endAngleDeg + ev.dv)), -180, 180);
          syncSliderBinding('endAngleDeg', p.endAngleDeg);
          mutated = true;
        }
        break;
      }

      case 'shape-traits': {
        const p = state.params['shape-traits'];
        const sp = snap.params['shape-traits'];
        if (ev.pinId === 'st-apex') {
          p.apexU = clamp(round2(ev.u), 0.18, 0.82);
          p.archHeightMm = clamp(Math.round(sp.archHeightMm - ev.dv * 0.85), -80, 80);
          syncSliderBinding('apexU', p.apexU);
          syncSliderBinding('archHeightMm', p.archHeightMm);
          mutated = true;
        } else if (ev.pinId === 'st-sWave') {
          const sgn = sp.archHeightMm >= 0 ? 1 : -1;
          p.sWave = clamp(round2(sp.sWave + (ev.dv * sgn) / 35), -1.1, 1.1);
          syncSliderBinding('sWave', p.sWave);
          mutated = true;
        } else if (ev.pinId === 'st-tipCurl') {
          p.tipCurlDeg = clamp(
            roundTo5(sp.tipCurlDeg + (ev.dv * (0.38 * snap.arcLengthMm)) / 20),
            -200,
            200,
          );
          syncSliderBinding('tipCurlDeg', p.tipCurlDeg);
          mutated = true;
        } else if (ev.pinId === 'st-tipTh') {
          p.tipCurlDeg = clamp(roundTo5(sp.tipCurlDeg + ev.dv), -200, 200);
          syncSliderBinding('tipCurlDeg', p.tipCurlDeg);
          mutated = true;
        }
        break;
      }

      case 'corridor-glide': {
        const p = state.params['corridor-glide'];
        const sp = snap.params['corridor-glide'];
        if (ev.pinId === 'cor-nat') {
          p.naturalTurnDegPerCm = clamp(
            roundHalf(sp.naturalTurnDegPerCm + ev.dv),
            -40,
            40,
          );
          syncSliderBinding('naturalTurnDegPerCm', p.naturalTurnDegPerCm);
          mutated = true;
        } else if (ev.pinId === 'cor-wall') {
          p.wallStiffness = clamp(
            round1(sp.wallStiffness + (Math.abs(ev.v) - Math.abs(snap.startV)) / 22),
            0.3,
            4.5,
          );
          syncSliderBinding('wallStiffness', p.wallStiffness);
          mutated = true;
        } else if (ev.pinId === 'cor-launch') {
          p.launchAngleDeg = clamp(Math.round(ev.v), -70, 70);
          syncSliderBinding('launchAngleDeg', p.launchAngleDeg);
          mutated = true;
        } else if (ev.pinId === 'cor-bend') {
          p.corridorBendDeg = clamp(Math.round(sp.corridorBendDeg + ev.dv), -160, 160);
          syncSliderBinding('corridorBendDeg', p.corridorBendDeg);
          mutated = true;
        }
        break;
      }
    }

    if (mutated && !snap.historyRecorded) {
      snap.historyRecorded = true;
      pushUndoSnapshot(snap.preDragHistory);
    }

    if (ev.phase === 'end') {
      pinDragSnap = null;
      setSyncedParamKeys(null);
    }

    if (mutated) {
      markPresetCustom(state.activeParadigm);
      refreshTier3ModifiedBadges();
      recomputeAndUpdateCanvas(false);
    }
  }

  function unlockToFreeGraph(): void {
    if (state.activeParadigm === 'derivative-graph-chain') return;
    const sourceId = state.activeParadigm;
    const sourceMeta = PARADIGM_MAP[sourceId];
    const tel = currentResult.telemetry;
    if (tel.length < 2) return;
    recordDiscreteUndo();

    const useDkappa = state.activeGraphChannel === 'dkappa';
    const driveOrder: DerivativeDriveOrder = useDkappa ? 'curvature-rate' : 'curvature';
    const samples: GraphSamplePoint[] = tel.map((pt) => ({
      u: clamp(pt.u, 0, 1),
      v: useDkappa ? pt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2 : pt.kappa * RAD_MM_TO_DEG_PER_CM,
    }));
    const fittedKnots = fitPolylineToRule3Knots(samples, {
      maxKnots: 7,
      relTolerance: 0.02,
    });
    const th0Deg = clamp(Math.round(tel[0].thetaRad * RAD_TO_DEG), -180, 180);
    const arcLen = clamp(Math.round(currentResult.arcLengthMm), 10, 200);
    const startKappaDegPerCm = useDkappa
      ? clamp(roundHalf(tel[0].kappa * RAD_MM_TO_DEG_PER_CM), -80, 80)
      : undefined;

    // Source paradigm params stay completely untouched for 1-click return
    state.params['derivative-graph-chain'] = {
      startAngleDeg: th0Deg,
      links: [
        {
          id: `unlocked-${Date.now().toString(36)}`,
          label: `Da ${sourceMeta.title}`,
          lengthMm: arcLen,
          driveOrder,
          scale: 1,
          joinContinuity: 'G2',
          startKappaDegPerCm,
          knots: fittedKnots,
        },
      ],
    };
    state.activePresets['derivative-graph-chain'] = null;
    state.selectedLinkIndex = 0;

    unlockedFromState = {
      label: sourceMeta.title,
      onReturn: () => {
        unlockedFromState = null;
        selectParadigm(sourceId, true);
      },
    };

    selectParadigm('derivative-graph-chain', true, true);
  }

  function buildGraphStudioOptions(): DerivativeGraphEditorOptions {
    if (state.activeParadigm === 'derivative-graph-chain') {
      const chain = state.params['derivative-graph-chain'];
      const chainRes = currentResult as DerivativeChainResult;
      const selIdx = clamp(state.selectedLinkIndex, 0, Math.max(0, chain.links.length - 1));
      const selLink = chain.links[selIdx];
      const spec = DRIVE_SPEC_MAP[selLink.driveOrder];
      const anchorContext = buildChainAnchorContext(chain, chainRes, selIdx);
      const bounds = computeGraphYBounds(selLink.driveOrder, selLink.knots, anchorContext);

      // Compute chainTabs from exact link arc lengths (matching linkBoundaries)
      const lengths = chain.links.map((l) => clamp(l.lengthMm, 5, 240));
      const totalL = Math.max(1e-6, lengths.reduce((a, b) => a + b, 0));
      let sAcc = 0;
      const chainTabs: GraphChainTabItem[] = chain.links.map((link, idx) => {
        const uStart = sAcc / totalL;
        sAcc += lengths[idx];
        const uEnd = sAcc / totalL;
        return {
          index: idx,
          label: link.label,
          driveOrder: link.driveOrder,
          joinContinuity: idx > 0 ? link.joinContinuity : undefined,
          uStart,
          uEnd,
        };
      });

      const activeTab = chainTabs[selIdx] ?? { uStart: 0, uEnd: 1 };
      const localSpan = Math.max(1e-6, activeTab.uEnd - activeTab.uStart);
      const localInflectionUs = chainRes.inflections
        .filter((inf) => inf.u >= activeTab.uStart - 1e-4 && inf.u <= activeTab.uEnd + 1e-4)
        .map((inf) => clamp((inf.u - activeTab.uStart) / localSpan, 0, 1));

      const linkPts = chainRes.telemetry.filter((pt) => pt.linkIndex === selIdx);
      const localSeries = buildTelemetryChannelSeries(linkPts, true, 160);
      const activeCh: GraphChannelId | null =
        selLink.driveOrder === 'angle'
          ? 'theta'
          : selLink.driveOrder === 'curvature'
            ? 'kappa'
            : selLink.driveOrder === 'curvature-rate'
              ? 'dkappa'
              : null;
      const ghosts = makeGhostsExcluding(localSeries, activeCh);

      return {
        mode: 'knots',
        knots: selLink.knots,
        samples: [],
        signedCurvatureStyle: selLink.driveOrder === 'curvature',
        inflectionUs: localInflectionUs,
        yMin: bounds.yMin,
        yMax: bounds.yMax,
        unit: spec.unit,
        title: `${spec.title} · Tratto ${selIdx + 1}`,
        subtitle: spec.subtitle,
        hoverU: globalToLocalU(state.hoverU),
        ghosts,
        driveOrder: selLink.driveOrder,
        safeScale: spec.safeScale,
        chainTabs,
        activeLinkIndex: selIdx,
        canAddLink: chain.links.length < 6,
        anchorContext,
        unlockedFrom: unlockedFromState,
        onSelectLink: selectChainLink,
        onAddLink: addChainLink,
        onChangeDriveOrder: changeActiveLinkDriveOrder,
        onToggleAnchorToJoin: toggleActiveLinkAnchor,
        onChange: (nextKnots: EnvelopeKnot[]) => {
          const activeLink = state.params['derivative-graph-chain'].links[state.selectedLinkIndex];
          if (!activeLink) return;
          const prevKnots = activeLink.knots;
          let changedCount = 0;
          if (nextKnots.length === prevKnots.length) {
            for (let i = 0; i < nextKnots.length; i++) {
              const a = prevKnots[i];
              const b = nextKnots[i];
              if (
                Math.abs(a.u - b.u) > 1e-6 ||
                Math.abs(a.v - b.v) > 1e-6 ||
                a.continuity !== b.continuity ||
                a.spanMode !== b.spanMode ||
                a.slope !== b.slope ||
                a.outSlope !== b.outSlope
              ) {
                changedCount++;
              }
            }
          }
          // Discrete snapshot for insert/delete/quick-shape/sketch; 350ms coalesced for continuous knot/tangent drag
          if (nextKnots.length !== prevKnots.length || changedCount > 1) {
            recordDiscreteUndo();
          } else {
            recordCoalescedUndo(`graph-knots-${state.selectedLinkIndex}`);
          }
          activeLink.knots = nextKnots;
          markPresetCustom('derivative-graph-chain');
          recomputeAndUpdateCanvas(false);
        },
        onHoverU: handleGraphHoverU,
      };
    }

    // Paradigms #2–#8: mode: 'pins' with native interactive pins + ghosts + Sblocca CTA
    const id = state.activeParadigm;
    const meta = PARADIGM_MAP[id];
    const channel = state.activeGraphChannel;
    const chMeta = channelDisplayMeta(channel);
    const series = buildTelemetryChannelSeries(currentResult.telemetry, false, 180);
    const activeSamples = series[channel];
    const ghosts = makeGhostsExcluding(series, channel);
    const { pins, pinChannels } = buildParametricPinsForResult(id, channel, series);
    const bounds = computePinChannelYBounds(channel, activeSamples, pins);
    const inflectionUs =
      channel === 'kappa' ? currentResult.inflections.map((inf) => clamp(inf.u, 0, 1)) : [];

    return {
      mode: 'pins',
      knots: [
        { u: 0, v: 0, continuity: 'C2' },
        { u: 1, v: 0, continuity: 'C2' },
      ],
      samples: activeSamples,
      signedCurvatureStyle: chMeta.signed,
      inflectionUs,
      yMin: bounds.yMin,
      yMax: bounds.yMax,
      unit: chMeta.unit,
      title: meta.title,
      subtitle: meta.tag,
      hoverU: state.hoverU,
      ghosts,
      chainTabs: [],
      anchorContext: null,
      unlockedFrom: null,
      activeChannel: channel,
      pinChannels,
      pins,
      onChangeChannel: (nextCh: GraphChannelId) => {
        if (state.activeGraphChannel === nextCh) return;
        state.activeGraphChannel = nextCh;
        syncGraphStudio();
      },
      onPinDrag: handleGraphPinDrag,
      onUnlockToFreeGraph: unlockToFreeGraph,
      onChange: () => {
        // Unused in 'pins' mode
      },
      onHoverU: handleGraphHoverU,
    };
  }

  function syncGraphStudio(): void {
    const opts = buildGraphStudioOptions();
    if (!graphHandle) {
      graphHandle = mountDerivativeGraphEditor(graphDock, opts);
      const editorRoot = graphDock.querySelector('.spine-graph-editor');
      if (editorRoot instanceof HTMLElement) {
        setProv(
          editorRoot,
          'U1',
          'Graph Studio unificato (Rule 3): modifica nodi/tangenti, disegno a mano libera, pin parametrici diretti e Sblocca nel Grafico Libero.',
          false,
        );
      }
    } else {
      graphHandle.update(opts);
    }
  }

  // -------------------------------------------------------------------------
  // Core Update & Sync Functions
  // -------------------------------------------------------------------------

  function updateIncomingBoundaryReadout(): void {
    if (
      !incomingInfoEl ||
      state.activeParadigm !== 'derivative-graph-chain' ||
      state.selectedLinkIndex <= 0
    ) {
      return;
    }
    const chainRes = currentResult as DerivativeChainResult;
    const prevIdx = state.selectedLinkIndex - 1;
    let prevPt = null;
    for (let i = chainRes.telemetry.length - 1; i >= 0; i--) {
      if (chainRes.telemetry[i].linkIndex === prevIdx) {
        prevPt = chainRes.telemetry[i];
        break;
      }
    }
    if (!prevPt) {
      incomingInfoEl.textContent = '';
      return;
    }
    const thDeg = formatNum(prevPt.thetaRad * RAD_TO_DEG, 1, true);
    const kDegCm = formatNum(prevPt.kappa * RAD_MM_TO_DEG_PER_CM, 1, true);
    const dkDegCm2 = formatNum(prevPt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2, 1, true);
    incomingInfoEl.textContent = `Uscita tratto ${prevIdx + 1}: θ ${thDeg}° · κ ${kDegCm} °/cm · κ′ ${dkDegCm2} °/cm²`;
  }

  function recomputeAndUpdateCanvas(autoFit: boolean): void {
    currentResult = computePureSpine(
      state.activeParadigm,
      state.params,
      state.selectedLinkIndex,
    );
    canvasHandle?.update({
      result: currentResult,
      overlays: state.overlays,
      selectedLinkIndex: state.selectedLinkIndex,
      autoFit,
    });
    syncGraphStudio();
    updateIncomingBoundaryReadout();
    refreshTier3ModifiedBadges();
    if (state.mode === 'compare') {
      renderCompareGallery();
    }
  }

  function getPresetsForParadigm(
    id: SpineParadigmId,
  ): ReadonlyArray<{ key: string; label: string }> {
    switch (id) {
      case 'derivative-graph-chain':
        return CHAIN_PRESET_ORDER.filter((k) => Boolean(DERIVATIVE_CHAIN_PRESETS[k])).map((k) => ({
          key: k,
          label: CHAIN_PRESET_SHORT_LABELS[k] ?? DERIVATIVE_CHAIN_PRESETS[k].label,
        }));
      case 'start-jet':
        return START_JET_PRESETS;
      case 'aesthetic-law':
        return AESTHETIC_LAW_PRESETS;
      case 'heavy-elastica':
        return HEAVY_ELASTICA_PRESETS;
      case 'homing-steering':
        return HOMING_STEERING_PRESETS;
      case 'two-end-bridge':
        return TWO_END_BRIDGE_PRESETS;
      case 'shape-traits':
        return SHAPE_TRAITS_PRESETS;
      case 'corridor-glide':
        return CORRIDOR_GLIDE_PRESETS;
    }
  }

  function syncPresetActiveStates(): void {
    const activeKey = state.activePresets[state.activeParadigm];
    for (const [key, btn] of presetBtnMap) {
      const active = key === activeKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [key, btn] of contextPresetBtnMap) {
      const active = key === activeKey;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function renderContextBar(): void {
    const meta = PARADIGM_MAP[state.activeParadigm];
    contextBadgeEl.textContent = `${meta.num} · ${meta.shortTitle ?? meta.title}`;

    contextPresetBtnMap.clear();
    const frag = document.createDocumentFragment();
    const activeKey = state.activePresets[state.activeParadigm];
    for (const p of getPresetsForParadigm(state.activeParadigm)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spine-preset-btn${activeKey === p.key ? ' is-active' : ''}`;
      btn.textContent = p.label;
      btn.dataset.presetKey = p.key;
      btn.setAttribute('aria-pressed', String(activeKey === p.key));
      btn.addEventListener('click', () => selectPreset(p.key));
      contextPresetBtnMap.set(p.key, btn);
      frag.append(btn);
    }
    contextPresetsWrap.replaceChildren(frag);
  }

  function syncInspectorOpen(): void {
    appRoot.classList.toggle('is-inspector-open', state.inspectorOpen);
    inspectorToggleBtn.classList.toggle('is-active', state.inspectorOpen);
    inspectorToggleBtn.setAttribute('aria-expanded', String(state.inspectorOpen));
  }

  function setInspectorOpen(open: boolean): void {
    state.inspectorOpen = Boolean(open);
    syncInspectorOpen();
  }

  function setExportMenuOpen(open: boolean): void {
    const next = Boolean(open);
    if (next && viewMenuOpen) {
      setViewMenuOpen(false);
    }
    exportMenuOpen = next;
    exportMenuEl.hidden = !next;
    exportMenuBtn.classList.toggle('is-active', next);
    exportMenuBtn.setAttribute('aria-expanded', String(next));
  }

  function setViewMenuOpen(open: boolean): void {
    const next = Boolean(open);
    if (next && exportMenuOpen) {
      setExportMenuOpen(false);
    }
    viewMenuOpen = next;
    viewMenuEl.hidden = !next;
    viewMenuBtn.classList.toggle('is-active', next);
    viewMenuBtn.setAttribute('aria-expanded', String(next));
  }

  function syncRailSelection(): void {
    for (const [id, btn] of paradigmBtnMap) {
      const active = id === state.activeParadigm;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    }
  }

  function syncOverlayButtons(): void {
    for (const [key, input] of overlayCheckboxMap) {
      input.checked = state.overlays[key];
    }
  }

  function syncModeButtons(): void {
    const isEditor = state.mode === 'editor';
    editorModeBtn.classList.toggle('is-active', isEditor);
    editorModeBtn.setAttribute('aria-pressed', String(isEditor));
    compareModeBtn.classList.toggle('is-active', !isEditor);
    compareModeBtn.setAttribute('aria-pressed', String(!isEditor));

    workspaceEl.hidden = !isEditor;
    galleryEl.hidden = isEditor;
  }

  function setProvFilter(filter: string): void {
    state.provFilter = filter;
    document.body.dataset.provFilter = filter;
    for (const [code, btn] of provChipBtns) {
      const active = code === filter;
      btn.setAttribute('aria-pressed', String(active));
      btn.style.borderColor = active ? 'var(--spine-ink)' : '';
      btn.style.background = active ? 'var(--spine-surface)' : '';
      btn.style.fontWeight = active ? '700' : '500';
    }
  }

  function setProvenanceView(on: boolean, filter?: string): void {
    state.provenanceView = on;
    document.body.dataset.provenanceView = on ? 'on' : 'off';
    provToggleBtn.classList.toggle('is-active', on);
    provToggleBtn.setAttribute('aria-pressed', String(on));
    if (filter !== undefined) {
      setProvFilter(filter);
    } else if (!on) {
      setProvFilter('all');
      provReasonEl.textContent = defaultProvReason;
    }
  }

  function setOverlay(key: keyof SpineOverlayFlags, value: boolean): void {
    state.overlays[key] = value;
    syncOverlayButtons();
    canvasHandle?.update({ overlays: state.overlays, autoFit: false });
  }

  function setMode(mode: ViewMode): void {
    if (state.mode === mode) return;
    setExportMenuOpen(false);
    setViewMenuOpen(false);
    state.mode = mode;
    syncModeButtons();
    if (mode === 'compare') {
      renderCompareGallery();
    } else {
      window.requestAnimationFrame(() => {
        canvasHandle?.update({
          result: currentResult,
          overlays: state.overlays,
          selectedLinkIndex: state.selectedLinkIndex,
          autoFit: true,
        });
        canvasHandle?.fitToBounds();
      });
    }
  }

  function selectParadigm(
    id: SpineParadigmId,
    autoFit = true,
    keepUnlockedBanner = false,
  ): void {
    if (!keepUnlockedBanner && id !== state.activeParadigm) {
      unlockedFromState = null;
    }
    state.activeParadigm = id;
    state.hoverU = null;
    setSyncedParamKeys(null);
    syncRailSelection();
    renderContextBar();
    renderInspector();
    recomputeAndUpdateCanvas(autoFit);
  }

  // -------------------------------------------------------------------------
  // Preset Selection Across All 8 Paradigms
  // -------------------------------------------------------------------------

  function selectPreset(presetKey: string): void {
    const id = state.activeParadigm;

    if (id === 'derivative-graph-chain') {
      const found = DERIVATIVE_CHAIN_PRESETS[presetKey];
      if (!found) return;
      recordDiscreteUndo();
      unlockedFromState = null;
      state.params['derivative-graph-chain'] = cloneChainParams(found.params);
      state.activePresets[id] = presetKey;
      const count = state.params['derivative-graph-chain'].links.length;
      state.selectedLinkIndex = count > 1 ? 1 : 0;
      renderInspector();
      syncPresetActiveStates();
      recomputeAndUpdateCanvas(true);
      return;
    }

    const applyFromList = <K extends Exclude<SpineParadigmId, 'derivative-graph-chain'>>(
      paradigm: K,
      list: readonly NamedPreset<AllParadigmParams[K]>[],
    ) => {
      const found = list.find((item) => item.key === presetKey);
      if (!found) return;
      recordDiscreteUndo();
      state.params[paradigm] = { ...found.params };
      state.activePresets[paradigm] = found.key;
      renderInspector();
      syncPresetActiveStates();
      recomputeAndUpdateCanvas(true);
    };

    switch (id) {
      case 'start-jet':
        applyFromList('start-jet', START_JET_PRESETS);
        break;
      case 'aesthetic-law':
        applyFromList('aesthetic-law', AESTHETIC_LAW_PRESETS);
        break;
      case 'heavy-elastica':
        applyFromList('heavy-elastica', HEAVY_ELASTICA_PRESETS);
        break;
      case 'homing-steering':
        applyFromList('homing-steering', HOMING_STEERING_PRESETS);
        break;
      case 'two-end-bridge':
        applyFromList('two-end-bridge', TWO_END_BRIDGE_PRESETS);
        break;
      case 'shape-traits':
        applyFromList('shape-traits', SHAPE_TRAITS_PRESETS);
        break;
      case 'corridor-glide':
        applyFromList('corridor-glide', CORRIDOR_GLIDE_PRESETS);
        break;
    }
  }

  function resetCurrentParadigm(): void {
    const id = state.activeParadigm;
    if (id === 'derivative-graph-chain') {
      selectPreset(state.activePresets[id] ?? initialChainPreset);
      return;
    }
    const defaultKeys: Record<Exclude<SpineParadigmId, 'derivative-graph-chain'>, string> = {
      'start-jet': START_JET_PRESETS[0].key,
      'aesthetic-law': AESTHETIC_LAW_PRESETS[0].key,
      'heavy-elastica': HEAVY_ELASTICA_PRESETS[0].key,
      'homing-steering': HOMING_STEERING_PRESETS[0].key,
      'two-end-bridge': TWO_END_BRIDGE_PRESETS[0].key,
      'shape-traits': SHAPE_TRAITS_PRESETS[0].key,
      'corridor-glide': CORRIDOR_GLIDE_PRESETS[0].key,
    };
    selectPreset(state.activePresets[id] ?? defaultKeys[id]);
  }

  // -------------------------------------------------------------------------
  // 3-Tier Calm Atelier Inspector Builders (Tier 1 Presets · Tier 2 Core · Tier 3 <details>)
  // -------------------------------------------------------------------------

  function getPresetBaseline<K extends Exclude<SpineParadigmId, 'derivative-graph-chain'>>(
    paradigm: K,
    list: readonly NamedPreset<AllParadigmParams[K]>[],
  ): AllParadigmParams[K] {
    const key = state.activePresets[paradigm];
    const found = key ? list.find((item) => item.key === key) : undefined;
    return (found ?? list[0]).params;
  }

  function hasNumericDiff<T extends object>(
    current: T,
    baseline: T,
    keys: ReadonlyArray<keyof T>,
  ): boolean {
    for (const k of keys) {
      const a = current[k];
      const b = baseline[k];
      if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) > 1e-4) {
        return true;
      }
    }
    return false;
  }

  function buildPresetSection(
    presets: ReadonlyArray<{ key: string; label: string }>,
  ): HTMLElement {
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'spine-btn spine-btn-sm';
    resetBtn.textContent = 'Ripristina';
    resetBtn.addEventListener('click', resetCurrentParadigm);

    const { section } = createSection(
      'Preset',
      {
        code: 'H1',
        why: 'Preset curati e intervalli parametrici iniziali proposti per esplorare rapidamente il carattere della curva.',
      },
      resetBtn,
    );

    const row = document.createElement('div');
    row.className = 'spine-preset-row';
    presetBtnMap = new Map();

    const activeKey = state.activePresets[state.activeParadigm];
    for (const p of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spine-preset-btn${activeKey === p.key ? ' is-active' : ''}`;
      btn.textContent = p.label;
      btn.dataset.presetKey = p.key;
      btn.setAttribute('aria-pressed', String(activeKey === p.key));
      btn.addEventListener('click', () => selectPreset(p.key));
      presetBtnMap.set(p.key, btn);
      row.append(btn);
    }

    section.append(row);
    return section;
  }

  function buildDerivativeChainInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const chain = state.params['derivative-graph-chain'];
    state.selectedLinkIndex = clamp(state.selectedLinkIndex, 0, Math.max(0, chain.links.length - 1));
    const selIdx = state.selectedLinkIndex;
    const selLink = chain.links[selIdx];

    // Tier 1: Presets (all 6 DERIVATIVE_CHAIN_PRESETS)
    const presetItems = CHAIN_PRESET_ORDER.filter((k) => Boolean(DERIVATIVE_CHAIN_PRESETS[k])).map(
      (k) => ({
        key: k,
        label: CHAIN_PRESET_SHORT_LABELS[k] ?? DERIVATIVE_CHAIN_PRESETS[k].label,
      }),
    );
    frag.append(buildPresetSection(presetItems));

    // Tier 2A: Chain Links List (1..6 links)
    const addLinkBtn = document.createElement('button');
    addLinkBtn.type = 'button';
    addLinkBtn.className = 'spine-btn spine-btn-sm';
    addLinkBtn.textContent = '+ Aggiungi';
    addLinkBtn.title = 'Aggiungi un nuovo tratto alla catena';
    addLinkBtn.disabled = chain.links.length >= 6;
    addLinkBtn.addEventListener('click', addChainLink);

    const linksSec = createSection(
      `Catena tratti (${chain.links.length}/6)`,
      {
        code: 'U2',
        why: 'Concatenazione multi-tratto con continuità geometrica G0–G3 ereditata dalla grammatica a socket dei tuoi progetti Segno e Alberi.',
      },
      addLinkBtn,
    );

    const listEl = document.createElement('div');
    listEl.className = 'spine-link-list';

    chain.links.forEach((link, idx) => {
      const card = document.createElement('div');
      card.className = `spine-link-card${idx === selIdx ? ' is-active' : ''}`;
      card.dataset.linkIndex = String(idx);
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      const selectThis = () => selectChainLink(idx);
      card.addEventListener('click', selectThis);
      card.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectThis();
        }
      });

      const top = document.createElement('div');
      top.className = 'spine-link-header';

      const nameEl = document.createElement('span');
      nameEl.className = 'spine-link-name';
      nameEl.textContent = `${idx + 1}. ${link.label}`;

      const badges = document.createElement('div');
      badges.style.display = 'inline-flex';
      badges.style.alignItems = 'center';
      badges.style.gap = '4px';
      badges.style.flexShrink = '0';

      if (idx > 0) {
        const jBadge = document.createElement('span');
        jBadge.className = `spine-badge spine-badge-${link.joinContinuity.toLowerCase()}`;
        jBadge.textContent = link.joinContinuity;
        badges.append(jBadge);
      }

      const ordBadge = document.createElement('span');
      ordBadge.className = 'spine-badge';
      ordBadge.textContent = DRIVE_SPEC_MAP[link.driveOrder].short;
      badges.append(ordBadge);

      const lenBadge = document.createElement('span');
      lenBadge.className = 'spine-control-value';
      lenBadge.textContent = `${Math.round(link.lengthMm)} mm`;
      badges.append(lenBadge);

      top.append(nameEl, badges);
      card.append(top);

      if (idx === selIdx) {
        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.alignItems = 'center';
        actions.style.gap = '4px';
        actions.style.flexWrap = 'wrap';

        const makeAction = (
          label: string,
          title: string,
          disabled: boolean,
          danger: boolean,
          handler: () => void,
        ) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `spine-btn spine-btn-sm${danger ? ' spine-btn-danger' : ''}`;
          b.textContent = label;
          b.title = title;
          b.disabled = disabled;
          b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            handler();
          });
          return b;
        };

        actions.append(
          makeAction('↑', 'Sposta tratto su', idx === 0, false, () => {
            recordDiscreteUndo();
            const tmp = chain.links[idx - 1];
            chain.links[idx - 1] = chain.links[idx];
            chain.links[idx] = tmp;
            state.selectedLinkIndex = idx - 1;
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(false);
          }),
          makeAction('↓', 'Sposta tratto giù', idx === chain.links.length - 1, false, () => {
            recordDiscreteUndo();
            const tmp = chain.links[idx + 1];
            chain.links[idx + 1] = chain.links[idx];
            chain.links[idx] = tmp;
            state.selectedLinkIndex = idx + 1;
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(false);
          }),
          makeAction('Duplica', 'Duplica questo tratto', chain.links.length >= 6, false, () => {
            recordDiscreteUndo();
            const dup: SpineChainLink = {
              ...cloneLink(link),
              id: `link-${Date.now().toString(36)}`,
              label: `${link.label} (copia)`,
            };
            chain.links.splice(idx + 1, 0, dup);
            state.selectedLinkIndex = idx + 1;
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(true);
          }),
          makeAction('Elimina', 'Rimuovi questo tratto', chain.links.length <= 1, true, () => {
            recordDiscreteUndo();
            chain.links.splice(idx, 1);
            state.selectedLinkIndex = clamp(idx - 1, 0, chain.links.length - 1);
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(true);
          }),
        );
        card.append(actions);
      }

      listEl.append(card);
    });

    linksSec.body.append(listEl);
    frag.append(linksSec.section);

    // Tier 2B: Selected Link Core Controls (Length, Smart Drive Order, Scale)
    const linkSec = createSection(`Tratto ${selIdx + 1} · ${selLink.label}`);

    linkSec.body.append(
      createSliderControl(
        {
          key: 'lengthMm',
          label: 'Lunghezza tratto',
          value: selLink.lengthMm,
          min: 10,
          max: 200,
          step: 1,
          unit: 'mm',
          onChange: (v) => {
            recordCoalescedUndo(`chain-len-${selIdx}`);
            selLink.lengthMm = v;
            markPresetCustom('derivative-graph-chain');
            updateLinkCardLengthBadge(selIdx, v);
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );

    const driveWrap = document.createElement('div');
    driveWrap.className = 'spine-control';
    const driveLabel = document.createElement('span');
    driveLabel.className = 'spine-control-label';
    driveLabel.textContent = 'Ordine guidato dal grafico';

    const driveGroup = document.createElement('div');
    driveGroup.className = 'spine-seg-group';
    for (const spec of DRIVE_ORDER_SPECS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spine-seg-btn${selLink.driveOrder === spec.id ? ' is-active' : ''}`;
      btn.textContent = spec.btnLabel;
      btn.setAttribute('aria-pressed', String(selLink.driveOrder === spec.id));
      btn.addEventListener('click', () => changeActiveLinkDriveOrder(spec.id));
      driveGroup.append(btn);
    }
    driveWrap.append(driveLabel, driveGroup);
    linkSec.body.append(driveWrap);

    linkSec.body.append(
      createSliderControl(
        {
          key: 'scale',
          label: 'Scala ampiezza grafo',
          value: selLink.scale,
          min: -2.5,
          max: 2.5,
          step: 0.05,
          unit: '×',
          decimals: 2,
          signed: true,
          onChange: (v) => {
            recordCoalescedUndo(`chain-scale-${selIdx}`);
            selLink.scale = v;
            markPresetCustom('derivative-graph-chain');
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );

    frag.append(linkSec.section);

    // Tier 2C: Gio Freedom Rule Controls on Active Joint (link i > 0)
    incomingInfoEl = null;
    if (selIdx > 0) {
      const joinSec = createSection('Giunzione e libertà sul tratto', {
        code: 'U1',
        why: 'Regola di libertà chiesta da Gio: scegli sempre esplicitamente continuità G0–G3, aggancio al tratto precedente o valori indipendenti, e sovrascrittura libera di κ₀ / κ′₀.',
      });

      incomingInfoEl = document.createElement('div');
      incomingInfoEl.className = 'spine-graph-hint';
      incomingInfoEl.style.fontFamily = 'var(--spine-font-mono)';
      joinSec.body.append(incomingInfoEl);

      const jWrap = document.createElement('div');
      jWrap.className = 'spine-control';
      const jLabel = document.createElement('span');
      jLabel.className = 'spine-control-label';
      jLabel.textContent = 'Continuità giunzione';
      const jGroup = document.createElement('div');
      jGroup.className = 'spine-seg-group';

      for (const jc of JOIN_CONTINUITIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `spine-seg-btn${selLink.joinContinuity === jc.id ? ' is-active' : ''}`;
        btn.textContent = jc.label;
        btn.title = jc.title;
        btn.setAttribute('aria-pressed', String(selLink.joinContinuity === jc.id));
        btn.addEventListener('click', () => {
          if (selLink.joinContinuity === jc.id) return;
          recordDiscreteUndo();
          selLink.joinContinuity = jc.id;
          // Never silently overwrite an explicit anchorGraphToJoin choice!
          markPresetCustom('derivative-graph-chain');
          renderInspector();
          recomputeAndUpdateCanvas(false);
        });
        jGroup.append(btn);
      }
      jWrap.append(jLabel, jGroup);
      joinSec.body.append(jWrap);

      if (selLink.joinContinuity === 'G0') {
        joinSec.body.append(
          createSliderControl(
            {
              key: 'cornerTurnDeg',
              label: 'Angolo spigolo G0',
              value: selLink.cornerTurnDeg ?? 0,
              min: -160,
              max: 160,
              step: 1,
              unit: '°',
              signed: true,
              onChange: (v) => {
                recordCoalescedUndo(`chain-corner-${selIdx}`);
                selLink.cornerTurnDeg = v;
                markPresetCustom('derivative-graph-chain');
                recomputeAndUpdateCanvas(false);
              },
            },
            sliderBindings,
          ),
        );
      }

      const anchorWrap = document.createElement('div');
      anchorWrap.className = 'spine-control';
      const anchorLabel = document.createElement('span');
      anchorLabel.className = 'spine-control-label';
      anchorLabel.textContent = 'Riferimento del grafico';

      const anchoredNow = resolveAnchorFlag(selLink);
      const anchorGroup = document.createElement('div');
      anchorGroup.className = 'spine-seg-group';

      const anchorOnBtn = document.createElement('button');
      anchorOnBtn.type = 'button';
      anchorOnBtn.className = `spine-seg-btn${anchoredNow ? ' is-active' : ''}`;
      anchorOnBtn.textContent = 'Aggancia al prec.';
      anchorOnBtn.title = 'Trasla il grafico per partire dal valore di uscita del tratto precedente';
      anchorOnBtn.setAttribute('aria-pressed', String(anchoredNow));
      anchorOnBtn.addEventListener('click', () => toggleActiveLinkAnchor(true));

      const anchorOffBtn = document.createElement('button');
      anchorOffBtn.type = 'button';
      anchorOffBtn.className = `spine-seg-btn${!anchoredNow ? ' is-active' : ''}`;
      anchorOffBtn.textContent = 'Valori indipendenti';
      anchorOffBtn.title = 'Usa i valori esatti disegnati sul grafico, indipendenti dal tratto precedente';
      anchorOffBtn.setAttribute('aria-pressed', String(!anchoredNow));
      anchorOffBtn.addEventListener('click', () => toggleActiveLinkAnchor(false));

      anchorGroup.append(anchorOnBtn, anchorOffBtn);
      anchorWrap.append(anchorLabel, anchorGroup);
      joinSec.body.append(anchorWrap);

      frag.append(joinSec.section);
    }

    // Tier 3 (Collapsed by default): Global start angle θ₀ & integration constants / overrides κ₀, κ′₀
    const basePresetKey = state.activePresets['derivative-graph-chain'] ?? initialChainPreset;
    const baseChain = DERIVATIVE_CHAIN_PRESETS[basePresetKey]?.params;
    const hasChainTier3Diff = (): boolean => {
      if (baseChain && Math.abs(chain.startAngleDeg - baseChain.startAngleDeg) > 1e-4) return true;
      if (selIdx > 0) {
        if (selLink.startKappaOverrideDegPerCm !== undefined) return true;
        if (selLink.startKappaRateOverrideDegPerCm2 !== undefined) return true;
      } else {
        if ((selLink.startKappaDegPerCm ?? 0) !== 0) return true;
        if ((selLink.startKappaRateDegPerCm2 ?? 0) !== 0) return true;
      }
      return false;
    };

    const adv = createTier3Details(
      'Partenza e costanti κ₀ / κ′₀',
      hasChainTier3Diff,
      tier3Trackers,
      {
        code: 'U1',
        why: 'Angolo globale θ₀ (trascinabile anche dalla freccia blu all’origine) e costanti/sovrascritture di integrazione κ₀ e κ′₀.',
      },
    );

    adv.body.append(
      createSliderControl(
        {
          key: 'startAngleDeg',
          label: 'Angolo iniziale θ₀',
          value: chain.startAngleDeg,
          min: -180,
          max: 180,
          step: 1,
          unit: '°',
          signed: true,
          onChange: (v) => {
            recordCoalescedUndo('chain-start-angle');
            chain.startAngleDeg = v;
            markPresetCustom('derivative-graph-chain');
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );

    if (selIdx === 0) {
      if (selLink.driveOrder === 'curvature-rate' || selLink.driveOrder === 'curvature-accel') {
        adv.body.append(
          createSliderControl(
            {
              key: 'link0-startKappa',
              label: 'Curvatura iniziale κ₀',
              value: selLink.startKappaDegPerCm ?? 0,
              min: -80,
              max: 80,
              step: 0.5,
              unit: '°/cm',
              signed: true,
              onChange: (v) => {
                recordCoalescedUndo('chain-link0-k0');
                selLink.startKappaDegPerCm = v;
                selLink.startKappaOverrideDegPerCm = undefined;
                markPresetCustom('derivative-graph-chain');
                recomputeAndUpdateCanvas(false);
              },
            },
            sliderBindings,
          ),
        );
      }
      if (selLink.driveOrder === 'curvature-accel') {
        adv.body.append(
          createSliderControl(
            {
              key: 'link0-startKappaRate',
              label: 'Variazione iniziale κ′₀',
              value: selLink.startKappaRateDegPerCm2 ?? 0,
              min: -30,
              max: 30,
              step: 0.5,
              unit: '°/cm²',
              signed: true,
              onChange: (v) => {
                recordCoalescedUndo('chain-link0-dk0');
                selLink.startKappaRateDegPerCm2 = v;
                selLink.startKappaRateOverrideDegPerCm2 = undefined;
                markPresetCustom('derivative-graph-chain');
                recomputeAndUpdateCanvas(false);
              },
            },
            sliderBindings,
          ),
        );
      }
    } else {
      // Explicit optional override for κ₀ (active for curvature-rate & curvature-accel)
      if (selLink.driveOrder === 'curvature-rate' || selLink.driveOrder === 'curvature-accel') {
        const hasKappaOverride =
          selLink.startKappaOverrideDegPerCm !== undefined ||
          (selLink.joinContinuity === 'G0' && selLink.startKappaDegPerCm !== undefined);
        const curKappaOverrideVal =
          selLink.startKappaOverrideDegPerCm ?? selLink.startKappaDegPerCm ?? 0;
        const kappaInheritsWhenUnchecked =
          selLink.joinContinuity === 'G2' ||
          selLink.joinContinuity === 'G3' ||
          (selLink.joinContinuity === 'G1' && selLink.anchorGraphToJoin !== false);

        const kOverrideRow = document.createElement('label');
        kOverrideRow.style.display = 'flex';
        kOverrideRow.style.alignItems = 'center';
        kOverrideRow.style.gap = '8px';
        kOverrideRow.style.cursor = 'pointer';
        kOverrideRow.style.fontSize = '12.5px';
        kOverrideRow.style.fontWeight = '500';

        const kCheck = document.createElement('input');
        kCheck.type = 'checkbox';
        kCheck.checked = hasKappaOverride;
        kCheck.style.accentColor = 'var(--spine-ink)';
        kCheck.addEventListener('change', () => {
          recordDiscreteUndo();
          if (kCheck.checked) {
            const chainRes = currentResult as DerivativeChainResult;
            const prevPt = [...chainRes.telemetry]
              .reverse()
              .find((pt) => pt.linkIndex === selIdx - 1);
            const seed =
              selLink.startKappaDegPerCm ??
              (prevPt ? Math.round(prevPt.kappa * RAD_MM_TO_DEG_PER_CM * 2) / 2 : 0);
            selLink.startKappaOverrideDegPerCm = clamp(seed, -80, 80);
          } else {
            selLink.startKappaOverrideDegPerCm = undefined;
            selLink.startKappaDegPerCm = undefined;
          }
          markPresetCustom('derivative-graph-chain');
          renderInspector();
          recomputeAndUpdateCanvas(false);
        });

        const kCheckText = document.createElement('span');
        kCheckText.textContent = hasKappaOverride
          ? 'Sovrascrivi κ₀ (valore esplicito)'
          : kappaInheritsWhenUnchecked
            ? 'Sovrascrivi κ₀ (attualmente ereditato)'
            : 'Sovrascrivi κ₀ (attualmente 0 °/cm)';

        kOverrideRow.append(kCheck, kCheckText);
        adv.body.append(kOverrideRow);

        if (hasKappaOverride) {
          adv.body.append(
            createSliderControl(
              {
                key: 'link-override-kappa',
                label: 'Curvatura iniziale κ₀',
                value: curKappaOverrideVal,
                min: -80,
                max: 80,
                step: 0.5,
                unit: '°/cm',
                signed: true,
                onChange: (v) => {
                  recordCoalescedUndo(`chain-ov-k-${selIdx}`);
                  selLink.startKappaOverrideDegPerCm = v;
                  if (selLink.joinContinuity === 'G0') {
                    selLink.startKappaDegPerCm = v;
                  }
                  markPresetCustom('derivative-graph-chain');
                  recomputeAndUpdateCanvas(false);
                },
              },
              sliderBindings,
            ),
          );
        }
      }

      // Explicit optional override for κ′₀ (active for curvature-accel)
      if (selLink.driveOrder === 'curvature-accel') {
        const hasDkOverride =
          selLink.startKappaRateOverrideDegPerCm2 !== undefined ||
          (selLink.joinContinuity !== 'G3' && selLink.startKappaRateDegPerCm2 !== undefined);
        const curDkOverrideVal =
          selLink.startKappaRateOverrideDegPerCm2 ?? selLink.startKappaRateDegPerCm2 ?? 0;
        const dkInheritsWhenUnchecked = selLink.joinContinuity === 'G3';

        const dkOverrideRow = document.createElement('label');
        dkOverrideRow.style.display = 'flex';
        dkOverrideRow.style.alignItems = 'center';
        dkOverrideRow.style.gap = '8px';
        dkOverrideRow.style.cursor = 'pointer';
        dkOverrideRow.style.fontSize = '12.5px';
        dkOverrideRow.style.fontWeight = '500';

        const dkCheck = document.createElement('input');
        dkCheck.type = 'checkbox';
        dkCheck.checked = hasDkOverride;
        dkCheck.style.accentColor = 'var(--spine-ink)';
        dkCheck.addEventListener('change', () => {
          recordDiscreteUndo();
          if (dkCheck.checked) {
            const chainRes = currentResult as DerivativeChainResult;
            const prevPt = [...chainRes.telemetry]
              .reverse()
              .find((pt) => pt.linkIndex === selIdx - 1);
            const seed =
              selLink.startKappaRateDegPerCm2 ??
              (prevPt ? Math.round(prevPt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2 * 2) / 2 : 0);
            selLink.startKappaRateOverrideDegPerCm2 = clamp(seed, -30, 30);
          } else {
            selLink.startKappaRateOverrideDegPerCm2 = undefined;
            selLink.startKappaRateDegPerCm2 = undefined;
          }
          markPresetCustom('derivative-graph-chain');
          renderInspector();
          recomputeAndUpdateCanvas(false);
        });

        const dkCheckText = document.createElement('span');
        dkCheckText.textContent = hasDkOverride
          ? 'Sovrascrivi κ′₀ (valore esplicito)'
          : dkInheritsWhenUnchecked
            ? 'Sovrascrivi κ′₀ (attualmente ereditato)'
            : 'Sovrascrivi κ′₀ (attualmente 0 °/cm²)';

        dkOverrideRow.append(dkCheck, dkCheckText);
        adv.body.append(dkOverrideRow);

        if (hasDkOverride) {
          adv.body.append(
            createSliderControl(
              {
                key: 'link-override-dkappa',
                label: 'Variazione iniziale κ′₀',
                value: curDkOverrideVal,
                min: -30,
                max: 30,
                step: 0.5,
                unit: '°/cm²',
                signed: true,
                onChange: (v) => {
                  recordCoalescedUndo(`chain-ov-dk-${selIdx}`);
                  selLink.startKappaRateOverrideDegPerCm2 = v;
                  if (selLink.joinContinuity !== 'G3') {
                    selLink.startKappaRateDegPerCm2 = v;
                  }
                  markPresetCustom('derivative-graph-chain');
                  recomputeAndUpdateCanvas(false);
                },
              },
              sliderBindings,
            ),
          );
        }
      }
    }

    frag.append(adv.details);
    return frag;
  }

  function buildStartJetInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['start-jet'];
    const base = getPresetBaseline('start-jet', START_JET_PRESETS);

    frag.append(buildPresetSection(START_JET_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<StartJetParams>) => {
      recordCoalescedUndo(`start-jet-${key}`);
      Object.assign(p, patch);
      markPresetCustom('start-jet');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): 4 primary jet sliders
    const coreSec = createSection('Getto iniziale', {
      code: 'U1',
      why: 'Parametri puri al punto di partenza: lunghezza, direzione, curvatura iniziale e variazione κ′₀.',
    });
    coreSec.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 5, max: 240, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('lengthMm', { lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Direzione iniziale θ₀', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('startAngleDeg', { startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappa0DegPerCm', label: 'Curvatura iniziale κ₀', value: p.kappa0DegPerCm, min: -120, max: 120, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate('kappa0DegPerCm', { kappa0DegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappaRateDegPerCm2', label: 'Variazione curvatura κ′₀', value: p.kappaRateDegPerCm2, min: -80, max: 80, step: 0.5, unit: '°/cm²', signed: true, onChange: (v) => setAndUpdate('kappaRateDegPerCm2', { kappaRateDegPerCm2: v }) },
        sliderBindings,
      ),
    );
    frag.append(coreSec.section);

    // Tier 3 (Collapsed): κ″₀, decay, tropism & harmonic sway
    const adv = createTier3Details(
      'Avanzati: κ″₀, λ, tropismo, onda',
      () =>
        hasNumericDiff(p, base, [
          'kappaAccelDegPerCm3',
          'expDecay',
          'leanAngleDeg',
          'leanPull',
          'swayAmpDegPerCm',
          'swayCycles',
          'swayGrowth',
        ]),
      tier3Trackers,
      {
        code: 'A2',
        why: 'Campi lisci e deterministici (accelerazione, smorzamento esponenziale, tropismo e oscillazione armonica regolare).',
      },
    );
    adv.body.append(
      createSliderControl(
        { key: 'kappaAccelDegPerCm3', label: 'Accelerazione κ″₀', value: p.kappaAccelDegPerCm3, min: -60, max: 60, step: 0.5, unit: '°/cm³', signed: true, onChange: (v) => setAndUpdate('kappaAccelDegPerCm3', { kappaAccelDegPerCm3: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'expDecay', label: 'Smorzamento esponenziale λ', value: p.expDecay, min: -3, max: 5, step: 0.1, signed: true, onChange: (v) => setAndUpdate('expDecay', { expDecay: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'leanAngleDeg', label: 'Direzione inclinazione', value: p.leanAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('leanAngleDeg', { leanAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'leanPull', label: 'Forza inclinazione', value: p.leanPull, min: 0, max: 3, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('leanPull', { leanPull: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayAmpDegPerCm', label: 'Ampiezza onda armonica', value: p.swayAmpDegPerCm, min: -90, max: 90, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate('swayAmpDegPerCm', { swayAmpDegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayCycles', label: 'Cicli onda', value: p.swayCycles, min: 0, max: 5, step: 0.1, onChange: (v) => setAndUpdate('swayCycles', { swayCycles: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayGrowth', label: 'Crescita onda verso punta', value: p.swayGrowth, min: -2.5, max: 2.5, step: 0.1, signed: true, onChange: (v) => setAndUpdate('swayGrowth', { swayGrowth: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildAestheticLawInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['aesthetic-law'];
    const base = getPresetBaseline('aesthetic-law', AESTHETIC_LAW_PRESETS);

    frag.append(buildPresetSection(AESTHETIC_LAW_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<AestheticLawParams>) => {
      recordCoalescedUndo(`aesthetic-law-${key}`);
      Object.assign(p, patch);
      markPresetCustom('aesthetic-law');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2: Law selector + law-specific shape sliders
    const sec = createSection('Legge intrinseca', {
      code: 'A1',
      why: 'Famiglia LAC / GLAC / Catenaria intrinseca: curve canoniche con andamento regolare del raggio di curvatura.',
    });

    const lawWrap = document.createElement('div');
    lawWrap.className = 'spine-control';
    const lawLbl = document.createElement('span');
    lawLbl.className = 'spine-control-label';
    lawLbl.textContent = 'Famiglia';
    const lawGroup = document.createElement('div');
    lawGroup.className = 'spine-seg-group';
    const laws: readonly { id: AestheticLawParams['law']; label: string }[] = [
      { id: 'log-aesthetic', label: 'Log-Estetica' },
      { id: 'glac-s', label: 'GLAC a S' },
      { id: 'intrinsic-catenary', label: 'Catenaria' },
    ];
    for (const item of laws) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spine-seg-btn${p.law === item.id ? ' is-active' : ''}`;
      btn.textContent = item.label;
      btn.setAttribute('aria-pressed', String(p.law === item.id));
      btn.addEventListener('click', () => {
        if (p.law === item.id) return;
        recordDiscreteUndo();
        p.law = item.id;
        markPresetCustom('aesthetic-law');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });
      lawGroup.append(btn);
    }
    lawWrap.append(lawLbl, lawGroup);
    sec.body.append(lawWrap);

    if (p.law !== 'intrinsic-catenary') {
      sec.body.append(
        createSliderControl(
          { key: 'alpha', label: 'Esponente α', value: p.alpha, min: -2, max: 2.5, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate('alpha', { alpha: v }) },
          sliderBindings,
        ),
      );
      const alphaHint = document.createElement('p');
      alphaHint.className = 'spine-graph-hint';
      alphaHint.textContent = '−1 Clotoide · 0 Nielsen · +1 Spirale log · +2 Evolvente';
      sec.body.append(alphaHint);

      sec.body.append(
        createSliderControl(
          {
            key: 'kappaStartDegPerCm',
            label: p.law === 'glac-s' ? 'Curvatura lobo 1' : 'Curvatura iniziale',
            value: p.kappaStartDegPerCm,
            min: -100,
            max: 100,
            step: 1,
            unit: '°/cm',
            signed: true,
            onChange: (v) => setAndUpdate('kappaStartDegPerCm', { kappaStartDegPerCm: v }),
          },
          sliderBindings,
        ),
        createSliderControl(
          {
            key: 'kappaEndDegPerCm',
            label: p.law === 'glac-s' ? 'Curvatura lobo 2' : 'Curvatura finale',
            value: p.kappaEndDegPerCm,
            min: -100,
            max: 100,
            step: 1,
            unit: '°/cm',
            signed: true,
            onChange: (v) => setAndUpdate('kappaEndDegPerCm', { kappaEndDegPerCm: v }),
          },
          sliderBindings,
        ),
      );
    }

    if (p.law === 'glac-s') {
      sec.body.append(
        createSliderControl(
          {
            key: 'inflectionU',
            label: 'Posizione flesso u',
            value: p.inflectionU,
            min: 0.15,
            max: 0.85,
            step: 0.01,
            formatValue: (v) => `${Math.round(v * 100)}%`,
            onChange: (v) => setAndUpdate('inflectionU', { inflectionU: v }),
          },
          sliderBindings,
        ),
      );
    }

    if (p.law === 'intrinsic-catenary') {
      sec.body.append(
        createSliderControl(
          { key: 'catenaryParamMm', label: 'Parametro catenaria a', value: p.catenaryParamMm, min: 4, max: 90, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('catenaryParamMm', { catenaryParamMm: v }) },
          sliderBindings,
        ),
        createSliderControl(
          { key: 'kappaStartDegPerCm', label: 'Verso curvatura (segno)', value: p.kappaStartDegPerCm, min: -100, max: 100, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate('kappaStartDegPerCm', { kappaStartDegPerCm: v }) },
          sliderBindings,
        ),
      );
    }

    frag.append(sec.section);

    // Tier 3 (Collapsed): Direct-on-sign start geometry
    const adv = createTier3Details(
      'Geometria di partenza',
      () => hasNumericDiff(p, base, ['lengthMm', 'startAngleDeg']),
      tier3Trackers,
    );
    adv.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 5, max: 240, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('lengthMm', { lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo iniziale θ₀', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('startAngleDeg', { startAngleDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildHeavyElasticaInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['heavy-elastica'];
    const base = getPresetBaseline('heavy-elastica', HEAVY_ELASTICA_PRESETS);

    frag.append(buildPresetSection(HEAVY_ELASTICA_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<HeavyElasticaParams>) => {
      recordCoalescedUndo(`heavy-elastica-${key}`);
      Object.assign(p, patch);
      markPresetCustom('heavy-elastica');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): Primary physical balance controls
    const stemSec = createSection('Equilibrio stelo', {
      code: 'A1',
      why: 'Stelo elastico rastremato con rigidezza proporzionale a r⁴ in equilibrio sotto peso del fiore e vento.',
    });
    stemSec.body.append(
      createSliderControl(
        { key: 'tipLoad', label: 'Peso fiore in cima', value: p.tipLoad, min: 0, max: 6, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('tipLoad', { tipLoad: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'windForce', label: 'Forza vento', value: p.windForce, min: 0, max: 4, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('windForce', { windForce: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'stiffness', label: 'Rigidezza EI', value: p.stiffness, min: 0.25, max: 6, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('stiffness', { stiffness: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'taperRatio', label: 'Rastremazione punta', value: p.taperRatio, min: 0.25, max: 1.0, step: 0.02, decimals: 2, onChange: (v) => setAndUpdate('taperRatio', { taperRatio: v }) },
        sliderBindings,
      ),
    );
    frag.append(stemSec.section);

    // Tier 3 (Collapsed): Geometry & secondary loads
    const adv = createTier3Details(
      'Geometria e carichi secondari',
      () => hasNumericDiff(p, base, ['lengthMm', 'rootAngleDeg', 'selfWeight', 'windAngleDeg']),
      tier3Trackers,
      {
        code: 'A2',
        why: 'Equilibrio elastico risolto con shooting RK4 fino a momento nullo in punta.',
      },
    );
    adv.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza stelo', value: p.lengthMm, min: 15, max: 220, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('lengthMm', { lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'rootAngleDeg', label: 'Angolo radice', value: p.rootAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('rootAngleDeg', { rootAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'selfWeight', label: 'Peso proprio', value: p.selfWeight, min: 0, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('selfWeight', { selfWeight: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'windAngleDeg', label: 'Direzione vento', value: p.windAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('windAngleDeg', { windAngleDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildHomingSteeringInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['homing-steering'];
    const base = getPresetBaseline('homing-steering', HOMING_STEERING_PRESETS);

    frag.append(buildPresetSection(HOMING_STEERING_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<HomingSteeringParams>) => {
      recordCoalescedUndo(`homing-steering-${key}`);
      Object.assign(p, patch);
      markPresetCustom('homing-steering');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): Steering dynamics
    const dynSec = createSection('Dinamica di sterzata', {
      code: 'A1',
      why: 'Sterzata dinamica fluida verso (o in orbita attorno a) un bersaglio nello spazio.',
    });
    dynSec.body.append(
      createSliderControl(
        { key: 'turnAgility', label: 'Agilità sterzata', value: p.turnAgility, min: 0.1, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('turnAgility', { turnAgility: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'damping', label: 'Smorzamento', value: p.damping, min: 0.15, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('damping', { damping: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'orbitBias', label: 'Tendenza orbita', value: p.orbitBias, min: -1.1, max: 1.1, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate('orbitBias', { orbitBias: v }) },
        sliderBindings,
      ),
    );
    frag.append(dynSec.section);

    // Tier 3 (Collapsed): Launch & spatial coordinates (directly draggable on canvas)
    const adv = createTier3Details(
      'Lancio e coordinate meta',
      () =>
        hasNumericDiff(p, base, [
          'maxLengthMm',
          'startAngleDeg',
          'kappa0DegPerCm',
          'targetX',
          'targetY',
          'stopRadiusMm',
        ]),
      tier3Trackers,
    );
    adv.body.append(
      createSliderControl(
        { key: 'maxLengthMm', label: 'Lunghezza max', value: p.maxLengthMm, min: 15, max: 320, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('maxLengthMm', { maxLengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo lancio', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('startAngleDeg', { startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappa0DegPerCm', label: 'Curvatura lancio κ₀', value: p.kappa0DegPerCm, min: -80, max: 80, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate('kappa0DegPerCm', { kappa0DegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'targetX', label: 'Bersaglio X', value: p.targetX, min: -100, max: 140, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('targetX', { targetX: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'targetY', label: 'Bersaglio Y', value: p.targetY, min: -100, max: 140, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('targetY', { targetY: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'stopRadiusMm', label: 'Raggio arresto', value: p.stopRadiusMm, min: 0.5, max: 18, step: 0.5, unit: 'mm', onChange: (v) => setAndUpdate('stopRadiusMm', { stopRadiusMm: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildTwoEndBridgeInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['two-end-bridge'];
    const base = getPresetBaseline('two-end-bridge', TWO_END_BRIDGE_PRESETS);

    frag.append(buildPresetSection(TWO_END_BRIDGE_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<TwoEndBridgeParams>) => {
      recordCoalescedUndo(`two-end-bridge-${key}`);
      Object.assign(p, patch);
      markPresetCustom('two-end-bridge');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): Solver & perceptual character
    const sec = createSection('Risolutore e carattere', {
      code: 'A2',
      why: 'Connessione G2/G1 tra due capi tramite Minima Variazione (MVC), spline di Hobby o Biarco senza maniglie.',
    });

    const solverWrap = document.createElement('div');
    solverWrap.className = 'spine-control';
    const solverLbl = document.createElement('span');
    solverLbl.className = 'spine-control-label';
    solverLbl.textContent = 'Risolutore';
    const solverGroup = document.createElement('div');
    solverGroup.className = 'spine-seg-group';
    const solvers: readonly { id: TwoEndBridgeParams['solver']; label: string }[] = [
      { id: 'mvc-g2', label: 'MVC G2' },
      { id: 'hobby-g2', label: 'Hobby G2' },
      { id: 'biarc', label: 'Biarco' },
    ];
    for (const s of solvers) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `spine-seg-btn${p.solver === s.id ? ' is-active' : ''}`;
      btn.textContent = s.label;
      btn.setAttribute('aria-pressed', String(p.solver === s.id));
      btn.addEventListener('click', () => {
        if (p.solver === s.id) return;
        recordDiscreteUndo();
        p.solver = s.id;
        markPresetCustom('two-end-bridge');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });
      solverGroup.append(btn);
    }
    solverWrap.append(solverLbl, solverGroup);
    sec.body.append(solverWrap);

    sec.body.append(
      createSliderControl(
        { key: 'tension', label: 'Tensione', value: p.tension, min: 0.4, max: 2.4, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('tension', { tension: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'asymmetry', label: 'Asimmetria', value: p.asymmetry, min: -0.6, max: 0.6, step: 0.02, decimals: 2, signed: true, onChange: (v) => setAndUpdate('asymmetry', { asymmetry: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'bulgeMm', label: 'Pancia centrale', value: p.bulgeMm, min: -50, max: 50, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate('bulgeMm', { bulgeMm: v }) },
        sliderBindings,
      ),
    );
    frag.append(sec.section);

    // Tier 3 (Collapsed): Endpoint coordinates & angles (directly draggable on canvas)
    const adv = createTier3Details(
      'Coordinate e angoli capi A–B',
      () => hasNumericDiff(p, base, ['spanMm', 'heightOffsetMm', 'startAngleDeg', 'endAngleDeg']),
      tier3Trackers,
    );
    adv.body.append(
      createSliderControl(
        { key: 'spanMm', label: 'Distanza X (Capo B)', value: p.spanMm, min: 10, max: 200, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('spanMm', { spanMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'heightOffsetMm', label: 'Dislivello Y (Capo B)', value: p.heightOffsetMm, min: -100, max: 100, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate('heightOffsetMm', { heightOffsetMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo capo A', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('startAngleDeg', { startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'endAngleDeg', label: 'Angolo capo B', value: p.endAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('endAngleDeg', { endAngleDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildShapeTraitsInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['shape-traits'];
    const base = getPresetBaseline('shape-traits', SHAPE_TRAITS_PRESETS);

    frag.append(buildPresetSection(SHAPE_TRAITS_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<ShapeTraitsParams>) => {
      recordCoalescedUndo(`shape-traits-${key}`);
      Object.assign(p, patch);
      markPresetCustom('shape-traits');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): Perceptual character
    const sec = createSection('Carattere della forma', {
      code: 'A1',
      why: 'Controllo percettivo senza maniglie: pienezza, onda S e ricciolo finale.',
    });
    sec.body.append(
      createSliderControl(
        { key: 'fullness', label: 'Pienezza', value: p.fullness, min: 0.25, max: 1.75, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate('fullness', { fullness: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'sWave', label: 'Onda S', value: p.sWave, min: -1.1, max: 1.1, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate('sWave', { sWave: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'tipCurlDeg', label: 'Ricciolo punta', value: p.tipCurlDeg, min: -200, max: 200, step: 5, unit: '°', signed: true, onChange: (v) => setAndUpdate('tipCurlDeg', { tipCurlDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(sec.section);

    // Tier 3 (Collapsed): Span, arch height & apex position (directly draggable on canvas)
    const adv = createTier3Details(
      'Ingombro e picco',
      () => hasNumericDiff(p, base, ['spanMm', 'archHeightMm', 'apexU']),
      tier3Trackers,
    );
    adv.body.append(
      createSliderControl(
        { key: 'spanMm', label: 'Apertura', value: p.spanMm, min: 15, max: 220, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('spanMm', { spanMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'archHeightMm', label: 'Freccia arco', value: p.archHeightMm, min: -80, max: 80, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate('archHeightMm', { archHeightMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        {
          key: 'apexU',
          label: 'Posizione picco',
          value: p.apexU,
          min: 0.18,
          max: 0.82,
          step: 0.01,
          formatValue: (v) => `${Math.round(v * 100)}%`,
          onChange: (v) => setAndUpdate('apexU', { apexU: v }),
        },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function buildCorridorGlideInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['corridor-glide'];
    const base = getPresetBaseline('corridor-glide', CORRIDOR_GLIDE_PRESETS);

    frag.append(buildPresetSection(CORRIDOR_GLIDE_PRESETS));

    const setAndUpdate = (key: string, patch: Partial<CorridorGlideParams>) => {
      recordCoalescedUndo(`corridor-glide-${key}`);
      Object.assign(p, patch);
      markPresetCustom('corridor-glide');
      recomputeAndUpdateCanvas(false);
    };

    // Tier 2 (Always open): Corridor geometry & walls
    const sec = createSection('Corridoio elastico', {
      code: 'A1',
      why: 'Coordinate intrinseche (ξ, η) nel corridoio curvo con potenziale elastico alle pareti.',
    });
    sec.body.append(
      createSliderControl(
        { key: 'corridorWidthMm', label: 'Larghezza corridoio', value: p.corridorWidthMm, min: 6, max: 90, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('corridorWidthMm', { corridorWidthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'corridorBendDeg', label: 'Curvatura corridoio', value: p.corridorBendDeg, min: -160, max: 160, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('corridorBendDeg', { corridorBendDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'wallStiffness', label: 'Forza pareti', value: p.wallStiffness, min: 0.3, max: 4.5, step: 0.1, onChange: (v) => setAndUpdate('wallStiffness', { wallStiffness: v }) },
        sliderBindings,
      ),
    );
    frag.append(sec.section);

    // Tier 3 (Collapsed): Length, launch & natural turn
    const adv = createTier3Details(
      'Lancio e lunghezza',
      () => hasNumericDiff(p, base, ['lengthMm', 'launchAngleDeg', 'naturalTurnDegPerCm']),
      tier3Trackers,
    );
    adv.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 20, max: 320, step: 1, unit: 'mm', onChange: (v) => setAndUpdate('lengthMm', { lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'launchAngleDeg', label: 'Angolo lancio', value: p.launchAngleDeg, min: -70, max: 70, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate('launchAngleDeg', { launchAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'naturalTurnDegPerCm', label: 'Curvatura naturale', value: p.naturalTurnDegPerCm, min: -40, max: 40, step: 0.5, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate('naturalTurnDegPerCm', { naturalTurnDegPerCm: v }) },
        sliderBindings,
      ),
    );
    frag.append(adv.details);

    return frag;
  }

  function renderInspector(): void {
    sliderBindings.clear();
    tier3Trackers.length = 0;
    const meta = PARADIGM_MAP[state.activeParadigm];

    const head = document.createElement('div');
    head.className = 'spine-inspector-head';

    const headRow = document.createElement('div');
    headRow.className = 'spine-inspector-head-row';

    const titleEl = document.createElement('h2');
    titleEl.className = 'spine-inspector-title';
    titleEl.textContent = `${meta.num}. ${meta.title}`;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'spine-inspector-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Chiudi cassetto Parametri';
    closeBtn.setAttribute('aria-label', 'Chiudi cassetto Parametri');
    closeBtn.addEventListener('click', () => setInspectorOpen(false));

    headRow.append(titleEl, closeBtn);

    const descEl = document.createElement('p');
    descEl.className = 'spine-inspector-desc';
    descEl.textContent = meta.description;

    head.append(headRow, descEl);

    let bodyFrag: DocumentFragment;
    switch (state.activeParadigm) {
      case 'derivative-graph-chain':
        bodyFrag = buildDerivativeChainInspector();
        break;
      case 'start-jet':
        bodyFrag = buildStartJetInspector();
        break;
      case 'aesthetic-law':
        bodyFrag = buildAestheticLawInspector();
        break;
      case 'heavy-elastica':
        bodyFrag = buildHeavyElasticaInspector();
        break;
      case 'homing-steering':
        bodyFrag = buildHomingSteeringInspector();
        break;
      case 'two-end-bridge':
        bodyFrag = buildTwoEndBridgeInspector();
        break;
      case 'shape-traits':
        bodyFrag = buildShapeTraitsInspector();
        break;
      case 'corridor-glide':
        bodyFrag = buildCorridorGlideInspector();
        break;
    }

    inspectorEl.replaceChildren(head, bodyFrag);
    if (syncedParamKeys.length > 0) {
      setSyncedParamKeys(syncedParamKeys);
    }
    updateIncomingBoundaryReadout();
    refreshTier3ModifiedBadges();
  }

  // -------------------------------------------------------------------------
  // Compare-All-8 Live Gallery Renderer
  // -------------------------------------------------------------------------

  function renderCompareGallery(): void {
    const frag = document.createDocumentFragment();

    for (const meta of PARADIGMS) {
      const res =
        meta.id === state.activeParadigm
          ? currentResult
          : computePureSpine(meta.id, state.params, state.selectedLinkIndex);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `spine-gallery-card${meta.id === state.activeParadigm ? ' is-active' : ''}`;
      card.dataset.paradigmId = meta.id;
      setProv(card, meta.prov, meta.provWhy, false);

      const topRow = document.createElement('div');
      topRow.className = 'spine-link-header';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'spine-gallery-title';
      titleSpan.textContent = `${meta.num}. ${meta.title}`;

      const grpBadge = document.createElement('span');
      grpBadge.className = 'spine-badge';
      grpBadge.textContent = meta.group === 'start-only' ? 'Solo partenza' : 'Oltre partenza';

      topRow.append(titleSpan, grpBadge);

      const thumb = document.createElement('div');
      thumb.className = 'spine-gallery-thumb';
      thumb.innerHTML = renderPureSpineThumbnailSvg(res, 320, 200);

      const sub = document.createElement('div');
      sub.className = 'spine-gallery-sub';
      sub.textContent = meta.tag;

      const maxKDegCm = res.maxAbsKappa * RAD_MM_TO_DEG_PER_CM;
      const stats = document.createElement('div');
      stats.className = 'spine-gallery-stats';
      stats.textContent = `L ${res.arcLengthMm.toFixed(1)} mm · |κ|max ${maxKDegCm.toFixed(1)} °/cm · flessi ${res.inflections.length}`;

      card.append(topRow, thumb, sub, stats);
      card.addEventListener('click', () => {
        selectParadigm(meta.id, true);
        setMode('editor');
      });

      frag.append(card);
    }

    galleryGrid.replaceChildren(frag);
  }

  // -------------------------------------------------------------------------
  // Header, Popovers, Keyboard Shortcuts & Provenance Hover Wiring
  // -------------------------------------------------------------------------

  editorModeBtn.addEventListener('click', () => setMode('editor'));
  compareModeBtn.addEventListener('click', () => setMode('compare'));
  undoBtn.addEventListener('click', () => performUndo());
  redoBtn.addEventListener('click', () => performRedo());
  inspectorToggleBtn.addEventListener('click', () => {
    if (state.mode === 'compare') {
      setMode('editor');
      setInspectorOpen(true);
      return;
    }
    setInspectorOpen(!state.inspectorOpen);
  });
  provToggleBtn.addEventListener('click', () => setProvenanceView(!state.provenanceView));

  exportMenuBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setExportMenuOpen(!exportMenuOpen);
  });
  viewMenuBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setViewMenuOpen(!viewMenuOpen);
  });
  hubLink.addEventListener('click', () => setExportMenuOpen(false));
  studioLink.addEventListener('click', () => setExportMenuOpen(false));

  document.addEventListener('pointerdown', (ev) => {
    const target = ev.target as Node | null;
    if (exportMenuOpen && (!target || !exportPopoverWrap.contains(target))) {
      setExportMenuOpen(false);
    }
    if (viewMenuOpen && (!target || !viewPopoverWrap.contains(target))) {
      setViewMenuOpen(false);
    }
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (exportMenuOpen) {
        setExportMenuOpen(false);
        exportMenuBtn.focus();
      }
      if (viewMenuOpen) {
        setViewMenuOpen(false);
        viewMenuBtn.focus();
      }
      return;
    }
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        (target.tagName === 'INPUT' &&
          (target as HTMLInputElement).type !== 'range' &&
          (target as HTMLInputElement).type !== 'checkbox' &&
          (target as HTMLInputElement).type !== 'button'))
    ) {
      return;
    }
    const key = ev.key.toLowerCase();
    if (key === 'z' && !ev.shiftKey) {
      if (undoStack.length > 0) {
        ev.preventDefault();
        performUndo();
      }
    } else if ((key === 'z' && ev.shiftKey) || key === 'y') {
      if (redoStack.length > 0) {
        ev.preventDefault();
        performRedo();
      }
    }
  });

  exportSvgBtn.addEventListener('click', () => {
    const svgText = buildExportSvg(currentResult);
    downloadTextFile(`hand-spine-${state.activeParadigm}.svg`, svgText, 'image/svg+xml;charset=utf-8');
    setExportMenuOpen(false);
  });

  let copyResetTimer: number | null = null;
  copyJsonBtn.addEventListener('click', () => {
    const payload = {
      paradigmId: state.activeParadigm,
      params: cloneAllParams(state.params)[state.activeParadigm],
      stats: {
        arcLengthMm: Number(currentResult.arcLengthMm.toFixed(2)),
        maxAbsKappaDegPerCm: Number((currentResult.maxAbsKappa * RAD_MM_TO_DEG_PER_CM).toFixed(2)),
        totalTurningDeg: Number(currentResult.totalTurningDeg.toFixed(2)),
        inflections: currentResult.inflections.length,
        cubicSegments: currentResult.spine.length,
      },
    };
    setExportMenuOpen(false);
    void copyTextToClipboard(JSON.stringify(payload, null, 2)).then((ok) => {
      exportMenuBtn.textContent = ok ? 'Copiato ✓' : 'Errore copia';
      if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(() => {
        exportMenuBtn.textContent = 'Esporta ▾';
      }, 1800);
    });
  });

  // Live provenance rationale readout on pointer hover / keyboard focus
  const updateProvReadoutFromTarget = (target: EventTarget | null) => {
    if (!state.provenanceView) return;
    const el = target instanceof Element ? target.closest('[data-prov]') : null;
    if (!el) return;
    const code = el.getAttribute('data-prov') ?? '';
    const why = el.getAttribute('data-prov-why') ?? el.getAttribute('data-prov-reason') ?? '';
    const spec = PROVENANCE_SPECTRUM.find((s) => s.badge === code || s.id === code);
    const label = spec ? `${spec.badge} · ${spec.label}` : code;
    provReasonEl.textContent = why ? `[${label}] ${why}` : `[${label}]`;
  };

  appRoot.addEventListener('pointerover', (ev) => updateProvReadoutFromTarget(ev.target));
  appRoot.addEventListener('focusin', (ev) => updateProvReadoutFromTarget(ev.target));

  // -------------------------------------------------------------------------
  // Initial Render & QA Hook
  // -------------------------------------------------------------------------

  syncRailSelection();
  renderContextBar();
  syncOverlayButtons();
  syncModeButtons();
  syncInspectorOpen();
  syncUndoRedoButtons();
  setProvFilter('all');
  renderInspector();
  recomputeAndUpdateCanvas(true);

  window.__SPINE_LAB__ = {
    setParadigm(id: SpineParadigmId): void {
      if (!PARADIGM_MAP[id]) return;
      selectParadigm(id, true);
    },
    setMode(mode: ViewMode): void {
      setMode(mode);
    },
    setInspectorOpen(open: boolean): void {
      setInspectorOpen(open);
    },
    setViewMenuOpen(open: boolean): void {
      setViewMenuOpen(open);
    },
    setProvenanceView(on: boolean, filter?: string): void {
      setProvenanceView(on, filter);
    },
    setOverlay(key: keyof SpineOverlayFlags, value: boolean): void {
      setOverlay(key, value);
    },
    selectPreset(presetKey: string): void {
      selectPreset(presetKey);
    },
    setGraphChannel(channel: GraphChannelId): void {
      state.activeGraphChannel = channel;
      syncGraphStudio();
    },
    setGraphTool(tool: GraphEditTool): void {
      graphHandle?.setEditTool(tool);
    },
    unlockToFreeGraph(): void {
      unlockToFreeGraph();
    },
    openJunctionPopover(linkIndex: number): void {
      const badge = canvasHost.querySelector(`[data-junction-link="${linkIndex}"]`);
      if (!badge) return;
      const openPop = canvasHost.querySelector('.spine-joint-popover:not([hidden])');
      const expectedTitle = `Giunzione T${linkIndex} → T${linkIndex + 1}`;
      if (openPop && openPop.textContent?.includes(expectedTitle)) return;
      badge.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    },
    getHandles(): SpineLabQaHandleInfo[] {
      const out: SpineLabQaHandleInfo[] = [];
      for (const g of currentResult.guides) {
        if (g.kind === 'point' && (g.handle || g.draggableId)) {
          const id = g.handle?.id ?? g.draggableId ?? '';
          if (!id) continue;
          out.push({
            id,
            kind: g.handle?.kind ?? 'position',
            pos: { ...g.pos },
            anchor: g.handle?.railOrigin ? { ...g.handle.railOrigin } : { ...g.pos },
            hint: g.handle?.hint ?? '',
            valueText: g.handle?.valueText,
            paramKeys: g.handle?.paramKeys ? [...g.handle.paramKeys] : undefined,
            dormant: g.handle?.dormant,
          });
        } else if (g.kind === 'ray' && (g.handle || g.draggableId)) {
          const id = g.handle?.id ?? g.draggableId ?? '';
          if (!id) continue;
          out.push({
            id,
            kind: g.handle?.kind ?? 'angle',
            pos: { ...g.to },
            anchor: g.handle?.railOrigin ? { ...g.handle.railOrigin } : { ...g.from },
            hint: g.handle?.hint ?? '',
            valueText: g.handle?.valueText,
            paramKeys: g.handle?.paramKeys ? [...g.handle.paramKeys] : undefined,
            dormant: g.handle?.dormant,
          });
        }
      }
      return out;
    },
    undo(): boolean {
      return performUndo();
    },
    redo(): boolean {
      return performRedo();
    },
    getState() {
      return {
        activeParadigm: state.activeParadigm,
        mode: state.mode,
        inspectorOpen: state.inspectorOpen,
        provenanceView: state.provenanceView,
        provFilter: state.provFilter,
        overlays: { ...state.overlays },
        activePresets: { ...state.activePresets },
        selectedLinkIndex: state.selectedLinkIndex,
        activeGraphChannel: state.activeGraphChannel,
        params: cloneAllParams(state.params),
        stats: {
          arcLengthMm: Number(currentResult.arcLengthMm.toFixed(2)),
          maxAbsKappaDegPerCm: Number(
            (currentResult.maxAbsKappa * RAD_MM_TO_DEG_PER_CM).toFixed(2),
          ),
          totalTurningDeg: Number(currentResult.totalTurningDeg.toFixed(2)),
          inflections: currentResult.inflections.length,
          cubicSegments: currentResult.spine.length,
        },
      };
    },
  };
}

// Boot on DOM ready
const mountNode = document.getElementById('spine-app');
if (mountNode) {
  mountSpineLab(mountNode);
}
