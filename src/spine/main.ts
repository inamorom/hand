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
  type SpineParadigmGroup,
  type SpineParadigmId,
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
  type SpineOverlayFlags,
} from './canvasView';
import {
  mountDerivativeGraphEditor,
  type DerivativeGraphEditorHandle,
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

const RAD_TO_DEG = 180 / Math.PI;
const RAD_MM2_TO_DEG_PER_CM2 = RAD_TO_DEG * 100;

interface ParadigmMeta {
  id: SpineParadigmId;
  num: number;
  group: SpineParadigmGroup;
  title: string;
  tag: string;
  description: string;
  prov: ProvCode;
  provWhy: string;
}

const PARADIGMS: readonly ParadigmMeta[] = [
  // Group 1 — Dal solo punto di partenza
  {
    id: 'derivative-graph-chain',
    num: 1,
    group: 'start-only',
    title: 'Grafici derivate & Catene',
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
  'chain-g2-g0-g3',
  'straight-to-bend',
  'accelerating-hook',
  's-wave-kappa-rate',
  'teardrop-loop',
  'stem-to-curl-g3',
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
  provenanceView: boolean;
  provFilter: string;
  overlays: SpineOverlayFlags;
  selectedLinkIndex: number;
  hoverU: number | null;
  params: AllParadigmParams;
  activePresets: Record<SpineParadigmId, string | null>;
}

export interface SpineLabQaApi {
  setParadigm(id: SpineParadigmId): void;
  setMode(mode: ViewMode): void;
  setProvenanceView(on: boolean, filter?: string): void;
  setOverlay(key: keyof SpineOverlayFlags, value: boolean): void;
  selectPreset(presetKey: string): void;
  getState(): {
    activeParadigm: SpineParadigmId;
    mode: ViewMode;
    provenanceView: boolean;
    provFilter: string;
    overlays: SpineOverlayFlags;
    activePresets: Record<SpineParadigmId, string | null>;
    selectedLinkIndex: number;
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
): { yMin: number; yMax: number } {
  const spec = DRIVE_SPEC_MAP[order];
  let maxAbs = spec.yMax;
  for (const k of knots) {
    const av = Math.abs(k.v);
    if (av > maxAbs) {
      maxAbs = Math.ceil(av / 5) * 5;
    }
  }
  return { yMin: -maxAbs, yMax: maxAbs };
}

// ---------------------------------------------------------------------------
// Spine Computation & Vector SVG Export
// ---------------------------------------------------------------------------

function computePureSpine(id: SpineParadigmId, params: AllParadigmParams): PureSpineResult {
  switch (id) {
    case 'derivative-graph-chain':
      return generateDerivativeChainSpine(params['derivative-graph-chain']);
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
  input: HTMLInputElement;
  valueEl: HTMLElement;
  format: (v: number) => string;
}

function createSliderControl(
  cfg: SliderConfig,
  registry?: Map<string, BoundSlider>,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'spine-control';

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
    registry.set(cfg.key, { input, valueEl: valEl, format: fmt });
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

// ---------------------------------------------------------------------------
// Main Application Mount
// ---------------------------------------------------------------------------

function mountSpineLab(mountEl: HTMLElement): void {
  const initialChainPreset = 'chain-g2-g0-g3';

  const state: SpineLabState = {
    activeParadigm: 'derivative-graph-chain',
    mode: 'editor',
    provenanceView: false,
    provFilter: 'all',
    overlays: { ...DEFAULT_SPINE_OVERLAY_FLAGS },
    selectedLinkIndex: 1, // Highlights "Raccordo G2" so Gio immediately sees 3-knot graph + G2/freedom controls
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

  let currentResult: PureSpineResult = computePureSpine(state.activeParadigm, state.params);
  let canvasHandle: SpineCanvasViewHandle | null = null;
  let graphHandle: DerivativeGraphEditorHandle | null = null;
  const graphHost = document.createElement('div');
  graphHost.className = 'spine-graph-host';

  const sliderBindings = new Map<string, BoundSlider>();
  let presetBtnMap = new Map<string, HTMLButtonElement>();
  let incomingInfoEl: HTMLElement | null = null;

  // -------------------------------------------------------------------------
  // Persistent App Shell DOM
  // -------------------------------------------------------------------------

  const appRoot = document.createElement('div');
  appRoot.className = 'spine-app';

  // --- Header ---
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

  // Mode segmented control: Editor | Confronta 8 paradigmi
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
  compareModeBtn.textContent = 'Confronta 8 paradigmi';
  compareModeBtn.setAttribute('aria-pressed', 'false');
  setProv(
    compareModeBtn,
    'A3',
    'Vista comparativa 2×4 dal vivo per confrontare tutti gli 8 paradigmi affiancati.',
    true,
  );

  modeGroup.append(editorModeBtn, compareModeBtn);

  // Provenance X-Ray toggle (Rule 4 — OFF by default)
  const provToggleBtn = document.createElement('button');
  provToggleBtn.type = 'button';
  provToggleBtn.className = 'spine-btn';
  provToggleBtn.dataset.testid = 'toggle-provenance-xray';
  provToggleBtn.textContent = 'Origine';
  provToggleBtn.title = 'Mostra o nasconde la mappa Origine a 7 colori (X-Ray)';
  provToggleBtn.setAttribute('aria-pressed', 'false');

  // Export SVG & Copy JSON
  const exportSvgBtn = document.createElement('button');
  exportSvgBtn.type = 'button';
  exportSvgBtn.className = 'spine-btn';
  exportSvgBtn.textContent = 'Esporta SVG';
  exportSvgBtn.title = 'Scarica la spina vettoriale pura in formato SVG (mm)';
  setProv(
    exportSvgBtn,
    'A3',
    'Esportazione vettoriale SVG pulita in millimetri dalla catena cubica Bézier pura.',
    true,
  );

  const copyJsonBtn = document.createElement('button');
  copyJsonBtn.type = 'button';
  copyJsonBtn.className = 'spine-btn';
  copyJsonBtn.textContent = 'Copia JSON';
  copyJsonBtn.title = 'Copia paradigma, parametri e metriche in formato JSON';

  // Nav links
  const hubLink = document.createElement('a');
  hubLink.className = 'spine-nav-link';
  hubLink.href = './index.html';
  hubLink.textContent = 'Hub';

  const studioLink = document.createElement('a');
  studioLink.className = 'spine-nav-link';
  studioLink.href = './tratto_lab.html';
  studioLink.textContent = 'Tratto Studio';

  headerActions.append(
    modeGroup,
    provToggleBtn,
    exportSvgBtn,
    copyJsonBtn,
    hubLink,
    studioLink,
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

  // --- 3-Column Editor Workspace ---
  const workspaceEl = document.createElement('main');
  workspaceEl.className = 'spine-workspace';

  // Left Rail: 8 Paradigms in 2 Groups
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

  const railDecisionSec = createSection('Scelta aperta', {
    code: 'D1',
    why: 'Decisione aperta per Gio: confronta le famiglie dal solo punto di partenza con quelle oltre la partenza per scegliere quali portare nello Studio.',
  });
  const railDecisionNote = document.createElement('p');
  railDecisionNote.className = 'spine-graph-hint';
  railDecisionNote.textContent =
    'Quali paradigmi senti più vicini al tuo gesto? Mettili a confronto fianco a fianco.';
  const railCompareBtn = document.createElement('button');
  railCompareBtn.type = 'button';
  railCompareBtn.className = 'spine-btn spine-btn-sm';
  railCompareBtn.textContent = 'Confronta tutti (8)';
  railCompareBtn.addEventListener('click', () => setMode('compare'));
  railDecisionSec.body.append(railDecisionNote, railCompareBtn);

  railEl.append(
    buildRailGroup(
      'start-only',
      'Dal solo punto di partenza',
      'Richiesto da Gio: famiglie che generano l’intera spina esclusivamente dalle condizioni del punto di partenza.',
    ),
    buildRailGroup(
      'beyond-start',
      'Oltre il punto di partenza',
      'Esplorazione richiesta da Gio: paradigmi alternativi che introducono attrattori, capi orientati, tratti visivi o corridoi spaziali.',
    ),
    railDecisionSec.section,
  );

  // Center Stage: Overlay Bar + Persistent Canvas View
  const stageEl = document.createElement('section');
  stageEl.className = 'spine-stage';

  const overlayBar = document.createElement('div');
  overlayBar.className = 'spine-overlay-bar';

  const overlayChipsWrap = document.createElement('div');
  overlayChipsWrap.className = 'spine-overlay-chips';

  const OVERLAY_DEFS: readonly {
    key: keyof SpineOverlayFlags;
    label: string;
    dot: string;
    prov?: { code: ProvCode; why: string };
  }[] = [
    {
      key: 'curvatureComb',
      label: 'Pettine κ',
      dot: '#1D4ED8',
      prov: {
        code: 'A2',
        why: 'Diagnostica differenziale: pettine della curvatura κ(s) con segno (+ blu, − cremisi).',
      },
    },
    {
      key: 'dkappaComb',
      label: 'Pettine κ′',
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
      label: 'Guide',
      dot: '#047857',
    },
    {
      key: 'grid',
      label: 'Griglia',
      dot: '#8A8D96',
    },
  ];

  const overlayBtnMap = new Map<keyof SpineOverlayFlags, HTMLButtonElement>();
  for (const def of OVERLAY_DEFS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'spine-chip';
    chip.dataset.overlayKey = def.key;
    if (def.prov) {
      setProv(chip, def.prov.code, def.prov.why, true);
    }

    const dot = document.createElement('span');
    dot.className = 'spine-chip-dot';
    dot.style.background = def.dot;

    const text = document.createElement('span');
    text.textContent = def.label;

    chip.append(dot, text);
    chip.addEventListener('click', () => {
      setOverlay(def.key, !state.overlays[def.key]);
    });
    overlayBtnMap.set(def.key, chip);
    overlayChipsWrap.append(chip);
  }

  const fitViewBtn = document.createElement('button');
  fitViewBtn.type = 'button';
  fitViewBtn.className = 'spine-btn spine-btn-sm';
  fitViewBtn.textContent = 'Adatta vista';
  fitViewBtn.title = 'Ricentra e adatta lo zoom alla spina corrente';
  fitViewBtn.addEventListener('click', () => {
    canvasHandle?.fitToBounds();
  });

  overlayBar.append(overlayChipsWrap, fitViewBtn);

  const canvasHost = document.createElement('div');
  canvasHost.className = 'spine-canvas-host';
  setProv(
    canvasHost,
    'U1',
    'Foglio bianco puro (#FFFFFF) con spina nera monocromatica (zero wobble) e telemetria differenziale sincronizzata.',
    false,
  );

  stageEl.append(overlayBar, canvasHost);

  // Right Column: Dynamic Paradigm Inspector
  const inspectorEl = document.createElement('aside');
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
  // Mount Persistent Canvas View
  // -------------------------------------------------------------------------

  function handleCanvasDrag(handleId: string, worldPos: Vec2): void {
    if (state.activeParadigm === 'homing-steering' && handleId === 'target') {
      const p = state.params['homing-steering'];
      p.targetX = Math.round(clamp(worldPos.x, -100, 140));
      p.targetY = Math.round(clamp(worldPos.y, -100, 140));
      markPresetCustom('homing-steering');
      syncSliderBinding('targetX', p.targetX);
      syncSliderBinding('targetY', p.targetY);
      recomputeAndUpdateCanvas(false);
      return;
    }

    if (state.activeParadigm === 'two-end-bridge' && handleId === 'end') {
      const p = state.params['two-end-bridge'];
      p.spanMm = Math.round(clamp(worldPos.x, 10, 200));
      p.heightOffsetMm = Math.round(clamp(worldPos.y, -100, 100));
      markPresetCustom('two-end-bridge');
      syncSliderBinding('spanMm', p.spanMm);
      syncSliderBinding('heightOffsetMm', p.heightOffsetMm);
      recomputeAndUpdateCanvas(false);
    }
  }

  function handleCanvasHoverU(u: number | null): void {
    state.hoverU = u;
    if (state.activeParadigm === 'derivative-graph-chain' && graphHandle) {
      graphHandle.update({ hoverU: globalToLocalU(u) });
    }
  }

  canvasHandle = mountSpineCanvasView(canvasHost, {
    result: currentResult,
    overlays: state.overlays,
    hoverU: null,
    onDragHandle: handleCanvasDrag,
    onHoverU: handleCanvasHoverU,
  });

  // -------------------------------------------------------------------------
  // Core Update & Sync Functions
  // -------------------------------------------------------------------------

  function syncSliderBinding(key: string, value: number): void {
    const b = sliderBindings.get(key);
    if (!b) return;
    b.input.value = String(value);
    b.valueEl.textContent = b.format(value);
  }

  function markPresetCustom(id: SpineParadigmId): void {
    if (state.activePresets[id] === null) return;
    state.activePresets[id] = null;
    for (const btn of presetBtnMap.values()) {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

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
    // Find last telemetry point of previous link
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
    currentResult = computePureSpine(state.activeParadigm, state.params);
    canvasHandle?.update({
      result: currentResult,
      overlays: state.overlays,
      autoFit,
    });
    updateIncomingBoundaryReadout();
    if (state.mode === 'compare') {
      renderCompareGallery();
    }
  }

  function syncRailSelection(): void {
    for (const [id, btn] of paradigmBtnMap) {
      const active = id === state.activeParadigm;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    }
  }

  function syncOverlayButtons(): void {
    for (const [key, btn] of overlayBtnMap) {
      const active = state.overlays[key];
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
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
    state.mode = mode;
    syncModeButtons();
    if (mode === 'compare') {
      renderCompareGallery();
    } else {
      window.requestAnimationFrame(() => {
        canvasHandle?.update({
          result: currentResult,
          overlays: state.overlays,
          autoFit: true,
        });
        canvasHandle?.fitToBounds();
      });
    }
  }

  function selectParadigm(id: SpineParadigmId, autoFit = true): void {
    const changed = state.activeParadigm !== id;
    if (changed && state.activeParadigm === 'derivative-graph-chain' && graphHandle) {
      graphHandle.destroy();
      graphHandle = null;
    }
    state.activeParadigm = id;
    state.hoverU = null;
    syncRailSelection();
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
      state.params['derivative-graph-chain'] = cloneChainParams(found.params);
      state.activePresets[id] = presetKey;
      const count = state.params['derivative-graph-chain'].links.length;
      state.selectedLinkIndex = count > 1 ? 1 : 0;
      renderInspector();
      recomputeAndUpdateCanvas(true);
      return;
    }

    const applyFromList = <K extends Exclude<SpineParadigmId, 'derivative-graph-chain'>>(
      paradigm: K,
      list: readonly NamedPreset<AllParadigmParams[K]>[],
    ) => {
      const found = list.find((item) => item.key === presetKey);
      if (!found) return;
      state.params[paradigm] = { ...found.params };
      state.activePresets[paradigm] = found.key;
      renderInspector();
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
  // Inspector Builders
  // -------------------------------------------------------------------------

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

    // 1. Presets (all 6 DERIVATIVE_CHAIN_PRESETS)
    const presetItems = CHAIN_PRESET_ORDER.filter((k) => Boolean(DERIVATIVE_CHAIN_PRESETS[k])).map(
      (k) => ({
        key: k,
        label: CHAIN_PRESET_SHORT_LABELS[k] ?? DERIVATIVE_CHAIN_PRESETS[k].label,
      }),
    );
    frag.append(buildPresetSection(presetItems));

    // 2. Global Start Direction θ₀
    const startSec = createSection('Partenza globale', {
      code: 'U1',
      why: 'Direzione iniziale θ₀ della catena dal solo punto di origine (0, 0).',
    });
    startSec.body.append(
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
            chain.startAngleDeg = v;
            markPresetCustom('derivative-graph-chain');
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );
    frag.append(startSec.section);

    // 3. Chain Links List (1..6 links)
    const addLinkBtn = document.createElement('button');
    addLinkBtn.type = 'button';
    addLinkBtn.className = 'spine-btn spine-btn-sm';
    addLinkBtn.textContent = '+ Aggiungi tratto';
    addLinkBtn.disabled = chain.links.length >= 6;
    addLinkBtn.addEventListener('click', () => {
      if (chain.links.length >= 6) return;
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
    });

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

      const selectThis = () => {
        if (state.selectedLinkIndex === idx) return;
        state.selectedLinkIndex = idx;
        renderInspector();
        updateIncomingBoundaryReadout();
      };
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

      // Compact action row on active card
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
            const tmp = chain.links[idx - 1];
            chain.links[idx - 1] = chain.links[idx];
            chain.links[idx] = tmp;
            state.selectedLinkIndex = idx - 1;
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(false);
          }),
          makeAction('↓', 'Sposta tratto giù', idx === chain.links.length - 1, false, () => {
            const tmp = chain.links[idx + 1];
            chain.links[idx + 1] = chain.links[idx];
            chain.links[idx] = tmp;
            state.selectedLinkIndex = idx + 1;
            markPresetCustom('derivative-graph-chain');
            renderInspector();
            recomputeAndUpdateCanvas(false);
          }),
          makeAction('Duplica', 'Duplica questo tratto', chain.links.length >= 6, false, () => {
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

    // 4. Selected Link Parameters (Length, Drive Order, Scale)
    const linkSec = createSection(`Tratto ${selIdx + 1} · ${selLink.label}`);

    linkSec.body.append(
      createSliderControl(
        {
          key: 'link-lengthMm',
          label: 'Lunghezza tratto',
          value: selLink.lengthMm,
          min: 10,
          max: 200,
          step: 1,
          unit: 'mm',
          onChange: (v) => {
            selLink.lengthMm = v;
            markPresetCustom('derivative-graph-chain');
            // Update active link card badge text in place
            const activeCard = listEl.querySelector(`.spine-link-card[data-link-index="${selIdx}"] .spine-control-value`);
            if (activeCard) activeCard.textContent = `${Math.round(v)} mm`;
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );

    // Drive order segmented buttons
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
      btn.addEventListener('click', () => {
        if (selLink.driveOrder === spec.id) return;
        selLink.knots = remapKnotsForDriveOrder(selLink.knots, selLink.driveOrder, spec.id);
        selLink.driveOrder = spec.id;
        markPresetCustom('derivative-graph-chain');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });
      driveGroup.append(btn);
    }
    driveWrap.append(driveLabel, driveGroup);
    linkSec.body.append(driveWrap);

    linkSec.body.append(
      createSliderControl(
        {
          key: 'link-scale',
          label: 'Scala ampiezza grafo',
          value: selLink.scale,
          min: -2.5,
          max: 2.5,
          step: 0.05,
          unit: '×',
          decimals: 2,
          signed: true,
          onChange: (v) => {
            selLink.scale = v;
            markPresetCustom('derivative-graph-chain');
            recomputeAndUpdateCanvas(false);
          },
        },
        sliderBindings,
      ),
    );

    // Link 0 initial integration constants (when driving κ′ or κ″)
    if (selIdx === 0) {
      if (selLink.driveOrder === 'curvature-rate' || selLink.driveOrder === 'curvature-accel') {
        linkSec.body.append(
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
        linkSec.body.append(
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
    }

    frag.append(linkSec.section);

    // 5. CRITICAL Gio Freedom Rule Controls (for link i > 0)
    incomingInfoEl = null;
    if (selIdx > 0) {
      const joinSec = createSection('Giunzione e libertà sul tratto', {
        code: 'U1',
        why: 'Regola di libertà chiesta da Gio: scegli sempre esplicitamente continuità G0–G3, aggancio al tratto precedente o valori assoluti indipendenti, e sovrascrittura libera di κ₀ / κ′₀.',
      });

      // Live incoming state summary
      incomingInfoEl = document.createElement('div');
      incomingInfoEl.className = 'spine-graph-hint';
      incomingInfoEl.style.fontFamily = 'var(--spine-font-mono)';
      joinSec.body.append(incomingInfoEl);

      // Join continuity G0 / G1 / G2 / G3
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

      // Explicit G0 corner turn slider
      if (selLink.joinContinuity === 'G0') {
        joinSec.body.append(
          createSliderControl(
            {
              key: 'link-cornerTurnDeg',
              label: 'Angolo spigolo G0',
              value: selLink.cornerTurnDeg ?? 0,
              min: -160,
              max: 160,
              step: 1,
              unit: '°',
              signed: true,
              onChange: (v) => {
                selLink.cornerTurnDeg = v;
                markPresetCustom('derivative-graph-chain');
                recomputeAndUpdateCanvas(false);
              },
            },
            sliderBindings,
          ),
        );
      }

      // Explicit anchorGraphToJoin toggle (NEVER silently forced)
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
      anchorOnBtn.textContent = 'Aggancia grafico al tratto precedente';
      anchorOnBtn.title = 'Trasla il grafico per partire dal valore di uscita del tratto precedente';
      anchorOnBtn.setAttribute('aria-pressed', String(anchoredNow));
      anchorOnBtn.addEventListener('click', () => {
        selLink.anchorGraphToJoin = true;
        markPresetCustom('derivative-graph-chain');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });

      const anchorOffBtn = document.createElement('button');
      anchorOffBtn.type = 'button';
      anchorOffBtn.className = `spine-seg-btn${!anchoredNow ? ' is-active' : ''}`;
      anchorOffBtn.textContent = 'Valori assoluti indipendenti';
      anchorOffBtn.title = 'Usa i valori esatti disegnati sul grafico, indipendenti dal tratto precedente';
      anchorOffBtn.setAttribute('aria-pressed', String(!anchoredNow));
      anchorOffBtn.addEventListener('click', () => {
        selLink.anchorGraphToJoin = false;
        markPresetCustom('derivative-graph-chain');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });

      anchorGroup.append(anchorOnBtn, anchorOffBtn);
      anchorWrap.append(anchorLabel, anchorGroup);
      joinSec.body.append(anchorWrap);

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
          if (kCheck.checked) {
            // Seed with current incoming kappa so enabling override feels seamless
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
        joinSec.body.append(kOverrideRow);

        if (hasKappaOverride) {
          joinSec.body.append(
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
        joinSec.body.append(dkOverrideRow);

        if (hasDkOverride) {
          joinSec.body.append(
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

      if (selLink.driveOrder === 'curvature' || selLink.driveOrder === 'angle') {
        const freedomHint = document.createElement('p');
        freedomHint.className = 'spine-graph-hint';
        freedomHint.textContent =
          selLink.driveOrder === 'curvature'
            ? 'In modalità κ(u), scegli «Valori assoluti indipendenti» per impostare liberamente κ₀ dal primo nodo del grafico.'
            : 'In modalità θ(u), scegli «Valori assoluti indipendenti» per applicare la rotazione disegnata senza azzerare l’offset iniziale.';
        joinSec.body.append(freedomHint);
      }

      frag.append(joinSec.section);
    }

    // 6. Persistent Rule-3 1D Derivative Graph Editor
    const graphSec = createSection('Grafico 1D della derivata (Rule 3)', {
      code: 'U1',
      why: 'Editor 1D richiesto da Gio (Rule 3): nodi trascinabili, continuità Step / C0 / C1 con maniglie tangenti / C2 e interpolazione di tratto.',
    });

    const spec = DRIVE_SPEC_MAP[selLink.driveOrder];
    const bounds = computeGraphYBounds(selLink.driveOrder, selLink.knots);
    const graphOpts = {
      knots: selLink.knots,
      yMin: bounds.yMin,
      yMax: bounds.yMax,
      unit: spec.unit,
      title: `${spec.title} · Tratto ${selIdx + 1}`,
      subtitle: spec.subtitle,
      hoverU: globalToLocalU(state.hoverU),
      onChange: (nextKnots: EnvelopeKnot[]) => {
        const activeLink = state.params['derivative-graph-chain'].links[state.selectedLinkIndex];
        if (!activeLink) return;
        activeLink.knots = nextKnots;
        markPresetCustom('derivative-graph-chain');
        recomputeAndUpdateCanvas(false);
      },
      onHoverU: (uLocal: number | null) => {
        const gU = localToGlobalU(uLocal);
        state.hoverU = gU;
        canvasHandle?.update({ hoverU: gU });
      },
    };

    if (!graphHandle) {
      graphHandle = mountDerivativeGraphEditor(graphHost, graphOpts);
    } else {
      graphHandle.update(graphOpts);
    }

    graphSec.body.append(graphHost);
    frag.append(graphSec.section);

    return frag;
  }

  function buildStartJetInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['start-jet'];

    frag.append(buildPresetSection(START_JET_PRESETS));

    const coreSec = createSection('Getto differenziale al punto iniziale', {
      code: 'U1',
      why: 'Parametri puri al punto di partenza: lunghezza, direzione, curvatura, variazione, accelerazione e smorzamento.',
    });

    const setAndUpdate = (patch: Partial<StartJetParams>) => {
      Object.assign(p, patch);
      markPresetCustom('start-jet');
      recomputeAndUpdateCanvas(false);
    };

    coreSec.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 5, max: 240, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Direzione iniziale θ₀', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappa0DegPerCm', label: 'Curvatura iniziale κ₀', value: p.kappa0DegPerCm, min: -120, max: 120, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ kappa0DegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappaRateDegPerCm2', label: 'Variazione curvatura κ′₀', value: p.kappaRateDegPerCm2, min: -80, max: 80, step: 0.5, unit: '°/cm²', signed: true, onChange: (v) => setAndUpdate({ kappaRateDegPerCm2: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappaAccelDegPerCm3', label: 'Accelerazione κ″₀', value: p.kappaAccelDegPerCm3, min: -60, max: 60, step: 0.5, unit: '°/cm³', signed: true, onChange: (v) => setAndUpdate({ kappaAccelDegPerCm3: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'expDecay', label: 'Smorzamento esponenziale λ', value: p.expDecay, min: -3, max: 5, step: 0.1, signed: true, onChange: (v) => setAndUpdate({ expDecay: v }) },
        sliderBindings,
      ),
    );
    frag.append(coreSec.section);

    const tropismSec = createSection('Inclinazione & Onda armonica pura', {
      code: 'A2',
      why: 'Campi lisci e deterministici (tropismo direzionale e oscillazione armonica regolare, zero rumore).',
    });
    tropismSec.body.append(
      createSliderControl(
        { key: 'leanAngleDeg', label: 'Direzione inclinazione', value: p.leanAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ leanAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'leanPull', label: 'Forza inclinazione', value: p.leanPull, min: 0, max: 3, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ leanPull: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayAmpDegPerCm', label: 'Ampiezza onda armonica', value: p.swayAmpDegPerCm, min: -90, max: 90, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ swayAmpDegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayCycles', label: 'Cicli onda', value: p.swayCycles, min: 0, max: 5, step: 0.1, onChange: (v) => setAndUpdate({ swayCycles: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'swayGrowth', label: 'Crescita onda verso punta', value: p.swayGrowth, min: -2.5, max: 2.5, step: 0.1, signed: true, onChange: (v) => setAndUpdate({ swayGrowth: v }) },
        sliderBindings,
      ),
    );
    frag.append(tropismSec.section);

    return frag;
  }

  function buildAestheticLawInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['aesthetic-law'];

    frag.append(buildPresetSection(AESTHETIC_LAW_PRESETS));

    const sec = createSection('Legge intrinseca', {
      code: 'A1',
      why: 'Famiglia LAC / GLAC / Catenaria intrinseca: curve canoniche con andamento regolare del raggio di curvatura.',
    });

    const setAndUpdate = (patch: Partial<AestheticLawParams>) => {
      Object.assign(p, patch);
      markPresetCustom('aesthetic-law');
      recomputeAndUpdateCanvas(false);
    };

    // Law selector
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
        p.law = item.id;
        markPresetCustom('aesthetic-law');
        renderInspector();
        recomputeAndUpdateCanvas(false);
      });
      lawGroup.append(btn);
    }
    lawWrap.append(lawLbl, lawGroup);
    sec.body.append(lawWrap);

    sec.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 5, max: 240, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo iniziale θ₀', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ startAngleDeg: v }) },
        sliderBindings,
      ),
    );

    if (p.law !== 'intrinsic-catenary') {
      sec.body.append(
        createSliderControl(
          { key: 'alpha', label: 'Esponente α', value: p.alpha, min: -2, max: 2.5, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate({ alpha: v }) },
          sliderBindings,
        ),
      );
      const alphaHint = document.createElement('p');
      alphaHint.className = 'spine-graph-hint';
      alphaHint.textContent = '−1 Clotoide · 0 Nielsen · +1 Spirale log · +2 Evolvente';
      sec.body.append(alphaHint);

      sec.body.append(
        createSliderControl(
          { key: 'kappaStartDegPerCm', label: 'Curvatura iniziale', value: p.kappaStartDegPerCm, min: -100, max: 100, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ kappaStartDegPerCm: v }) },
          sliderBindings,
        ),
        createSliderControl(
          { key: 'kappaEndDegPerCm', label: 'Curvatura finale', value: p.kappaEndDegPerCm, min: -100, max: 100, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ kappaEndDegPerCm: v }) },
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
            onChange: (v) => setAndUpdate({ inflectionU: v }),
          },
          sliderBindings,
        ),
      );
    }

    if (p.law === 'intrinsic-catenary') {
      sec.body.append(
        createSliderControl(
          { key: 'catenaryParamMm', label: 'Parametro catenaria a', value: p.catenaryParamMm, min: 4, max: 90, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ catenaryParamMm: v }) },
          sliderBindings,
        ),
        createSliderControl(
          { key: 'kappaStartDegPerCm', label: 'Verso curvatura (segno)', value: p.kappaStartDegPerCm, min: -100, max: 100, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ kappaStartDegPerCm: v }) },
          sliderBindings,
        ),
      );
    }

    frag.append(sec.section);
    return frag;
  }

  function buildHeavyElasticaInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['heavy-elastica'];

    frag.append(buildPresetSection(HEAVY_ELASTICA_PRESETS));

    const setAndUpdate = (patch: Partial<HeavyElasticaParams>) => {
      Object.assign(p, patch);
      markPresetCustom('heavy-elastica');
      recomputeAndUpdateCanvas(false);
    };

    const stemSec = createSection('Geometria e rigidezza stelo', {
      code: 'A1',
      why: 'Stelo elastico rastremato con rigidezza flessionale proporzionale a r⁴.',
    });
    stemSec.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza stelo', value: p.lengthMm, min: 15, max: 220, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'rootAngleDeg', label: 'Angolo radice', value: p.rootAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ rootAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'stiffness', label: 'Rigidezza EI', value: p.stiffness, min: 0.25, max: 6, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ stiffness: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'taperRatio', label: 'Rastremazione punta', value: p.taperRatio, min: 0.25, max: 1.0, step: 0.02, decimals: 2, onChange: (v) => setAndUpdate({ taperRatio: v }) },
        sliderBindings,
      ),
    );
    frag.append(stemSec.section);

    const loadsSec = createSection('Carichi fisici', {
      code: 'A2',
      why: 'Equilibrio elastico risolto con shooting RK4 fino a momento nullo in punta.',
    });
    loadsSec.body.append(
      createSliderControl(
        { key: 'tipLoad', label: 'Peso fiore in cima', value: p.tipLoad, min: 0, max: 6, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ tipLoad: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'selfWeight', label: 'Peso proprio', value: p.selfWeight, min: 0, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ selfWeight: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'windForce', label: 'Forza vento', value: p.windForce, min: 0, max: 4, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ windForce: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'windAngleDeg', label: 'Direzione vento', value: p.windAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ windAngleDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(loadsSec.section);

    return frag;
  }

  function buildHomingSteeringInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['homing-steering'];

    frag.append(buildPresetSection(HOMING_STEERING_PRESETS));

    const setAndUpdate = (patch: Partial<HomingSteeringParams>) => {
      Object.assign(p, patch);
      markPresetCustom('homing-steering');
      recomputeAndUpdateCanvas(false);
    };

    const launchSec = createSection('Lancio e bersaglio', {
      code: 'A1',
      why: 'Trascina direttamente la maniglia blu del bersaglio sul foglio oppure regola le coordinate qui.',
    });
    launchSec.body.append(
      createSliderControl(
        { key: 'maxLengthMm', label: 'Lunghezza max', value: p.maxLengthMm, min: 15, max: 320, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ maxLengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo lancio', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'kappa0DegPerCm', label: 'Curvatura lancio κ₀', value: p.kappa0DegPerCm, min: -80, max: 80, step: 1, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ kappa0DegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'targetX', label: 'Bersaglio X', value: p.targetX, min: -100, max: 140, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ targetX: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'targetY', label: 'Bersaglio Y', value: p.targetY, min: -100, max: 140, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ targetY: v }) },
        sliderBindings,
      ),
    );
    const dragHint = document.createElement('p');
    dragHint.className = 'spine-graph-hint';
    dragHint.textContent = 'Suggerimento: trascina il punto «Bersaglio» direttamente sul foglio bianco.';
    launchSec.body.append(dragHint);
    frag.append(launchSec.section);

    const dynSec = createSection('Dinamica di sterzata');
    dynSec.body.append(
      createSliderControl(
        { key: 'turnAgility', label: 'Agilità sterzata', value: p.turnAgility, min: 0.1, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ turnAgility: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'damping', label: 'Smorzamento', value: p.damping, min: 0.15, max: 5, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ damping: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'orbitBias', label: 'Tendenza orbita', value: p.orbitBias, min: -1.1, max: 1.1, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate({ orbitBias: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'stopRadiusMm', label: 'Raggio arresto', value: p.stopRadiusMm, min: 0.5, max: 18, step: 0.5, unit: 'mm', onChange: (v) => setAndUpdate({ stopRadiusMm: v }) },
        sliderBindings,
      ),
    );
    frag.append(dynSec.section);

    return frag;
  }

  function buildTwoEndBridgeInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['two-end-bridge'];

    frag.append(buildPresetSection(TWO_END_BRIDGE_PRESETS));

    const setAndUpdate = (patch: Partial<TwoEndBridgeParams>) => {
      Object.assign(p, patch);
      markPresetCustom('two-end-bridge');
      recomputeAndUpdateCanvas(false);
    };

    const sec = createSection('Risolutore e capi orientati', {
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
        { key: 'spanMm', label: 'Distanza X (Capo B)', value: p.spanMm, min: 10, max: 200, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ spanMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'heightOffsetMm', label: 'Dislivello Y (Capo B)', value: p.heightOffsetMm, min: -100, max: 100, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate({ heightOffsetMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'startAngleDeg', label: 'Angolo capo A', value: p.startAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ startAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'endAngleDeg', label: 'Angolo capo B', value: p.endAngleDeg, min: -180, max: 180, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ endAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'tension', label: 'Tensione', value: p.tension, min: 0.4, max: 2.4, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ tension: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'asymmetry', label: 'Asimmetria', value: p.asymmetry, min: -0.6, max: 0.6, step: 0.02, decimals: 2, signed: true, onChange: (v) => setAndUpdate({ asymmetry: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'bulgeMm', label: 'Pancia centrale', value: p.bulgeMm, min: -50, max: 50, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate({ bulgeMm: v }) },
        sliderBindings,
      ),
    );
    const dragHint = document.createElement('p');
    dragHint.className = 'spine-graph-hint';
    dragHint.textContent = 'Suggerimento: trascina «Capo B» direttamente sul foglio bianco.';
    sec.body.append(dragHint);

    frag.append(sec.section);
    return frag;
  }

  function buildShapeTraitsInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['shape-traits'];

    frag.append(buildPresetSection(SHAPE_TRAITS_PRESETS));

    const setAndUpdate = (patch: Partial<ShapeTraitsParams>) => {
      Object.assign(p, patch);
      markPresetCustom('shape-traits');
      recomputeAndUpdateCanvas(false);
    };

    const sec = createSection('Qualità visive della forma', {
      code: 'A1',
      why: 'Controllo percettivo senza maniglie: apertura, freccia, posizione del picco, pienezza, onda S e ricciolo finale.',
    });
    sec.body.append(
      createSliderControl(
        { key: 'spanMm', label: 'Apertura', value: p.spanMm, min: 15, max: 220, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ spanMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'archHeightMm', label: 'Freccia arco', value: p.archHeightMm, min: -80, max: 80, step: 1, unit: 'mm', signed: true, onChange: (v) => setAndUpdate({ archHeightMm: v }) },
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
          onChange: (v) => setAndUpdate({ apexU: v }),
        },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'fullness', label: 'Pienezza', value: p.fullness, min: 0.25, max: 1.75, step: 0.05, decimals: 2, onChange: (v) => setAndUpdate({ fullness: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'sWave', label: 'Onda S', value: p.sWave, min: -1.1, max: 1.1, step: 0.05, decimals: 2, signed: true, onChange: (v) => setAndUpdate({ sWave: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'tipCurlDeg', label: 'Ricciolo punta', value: p.tipCurlDeg, min: -200, max: 200, step: 5, unit: '°', signed: true, onChange: (v) => setAndUpdate({ tipCurlDeg: v }) },
        sliderBindings,
      ),
    );
    frag.append(sec.section);
    return frag;
  }

  function buildCorridorGlideInspector(): DocumentFragment {
    const frag = document.createDocumentFragment();
    const p = state.params['corridor-glide'];

    frag.append(buildPresetSection(CORRIDOR_GLIDE_PRESETS));

    const setAndUpdate = (patch: Partial<CorridorGlideParams>) => {
      Object.assign(p, patch);
      markPresetCustom('corridor-glide');
      recomputeAndUpdateCanvas(false);
    };

    const sec = createSection('Corridoio e scorrimento elastico', {
      code: 'A1',
      why: 'Coordinate intrinseche (ξ, η) nel corridoio curvo con potenziale elastico alle pareti.',
    });
    sec.body.append(
      createSliderControl(
        { key: 'lengthMm', label: 'Lunghezza', value: p.lengthMm, min: 20, max: 320, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ lengthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'corridorWidthMm', label: 'Larghezza corridoio', value: p.corridorWidthMm, min: 6, max: 90, step: 1, unit: 'mm', onChange: (v) => setAndUpdate({ corridorWidthMm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'corridorBendDeg', label: 'Curvatura corridoio', value: p.corridorBendDeg, min: -160, max: 160, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ corridorBendDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'launchAngleDeg', label: 'Angolo lancio', value: p.launchAngleDeg, min: -70, max: 70, step: 1, unit: '°', signed: true, onChange: (v) => setAndUpdate({ launchAngleDeg: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'naturalTurnDegPerCm', label: 'Curvatura naturale', value: p.naturalTurnDegPerCm, min: -40, max: 40, step: 0.5, unit: '°/cm', signed: true, onChange: (v) => setAndUpdate({ naturalTurnDegPerCm: v }) },
        sliderBindings,
      ),
      createSliderControl(
        { key: 'wallStiffness', label: 'Forza pareti', value: p.wallStiffness, min: 0.3, max: 4.5, step: 0.1, onChange: (v) => setAndUpdate({ wallStiffness: v }) },
        sliderBindings,
      ),
    );
    frag.append(sec.section);
    return frag;
  }

  function renderInspector(): void {
    sliderBindings.clear();
    const meta = PARADIGM_MAP[state.activeParadigm];

    const head = document.createElement('div');
    head.className = 'spine-inspector-head';

    const titleEl = document.createElement('h2');
    titleEl.className = 'spine-inspector-title';
    titleEl.textContent = `${meta.num}. ${meta.title}`;

    const descEl = document.createElement('p');
    descEl.className = 'spine-inspector-desc';
    descEl.textContent = meta.description;

    head.append(titleEl, descEl);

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
    updateIncomingBoundaryReadout();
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
          : computePureSpine(meta.id, state.params);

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
  // Header & Provenance Hover Wiring
  // -------------------------------------------------------------------------

  editorModeBtn.addEventListener('click', () => setMode('editor'));
  compareModeBtn.addEventListener('click', () => setMode('compare'));
  provToggleBtn.addEventListener('click', () => setProvenanceView(!state.provenanceView));

  exportSvgBtn.addEventListener('click', () => {
    const svgText = buildExportSvg(currentResult);
    downloadTextFile(`hand-spine-${state.activeParadigm}.svg`, svgText, 'image/svg+xml;charset=utf-8');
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
    void copyTextToClipboard(JSON.stringify(payload, null, 2)).then((ok) => {
      copyJsonBtn.textContent = ok ? 'Copiato ✓' : 'Errore copia';
      if (copyResetTimer !== null) window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(() => {
        copyJsonBtn.textContent = 'Copia JSON';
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
  syncOverlayButtons();
  syncModeButtons();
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
    setProvenanceView(on: boolean, filter?: string): void {
      setProvenanceView(on, filter);
    },
    setOverlay(key: keyof SpineOverlayFlags, value: boolean): void {
      setOverlay(key, value);
    },
    selectPreset(presetKey: string): void {
      selectPreset(presetKey);
    },
    getState() {
      return {
        activeParadigm: state.activeParadigm,
        mode: state.mode,
        provenanceView: state.provenanceView,
        provFilter: state.provFilter,
        overlays: { ...state.overlays },
        activePresets: { ...state.activePresets },
        selectedLinkIndex: state.selectedLinkIndex,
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
