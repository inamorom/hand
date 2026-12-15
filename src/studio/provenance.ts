import type {
  FeatureProvenanceId,
  PaperSheetTone,
  PenStrategyId,
  ProposalFamilyId,
} from '../core/index';
import type { PresetSceneId } from '../composition/index';

export interface ProvenanceSpec {
  id: FeatureProvenanceId;
  color: string;
  badge: string;
  label: string;
  short: string;
  description: string;
}

export interface ProvenanceEntry {
  id: FeatureProvenanceId;
  reason: string;
}

export const PROVENANCE_SPECTRUM: readonly ProvenanceSpec[] = [
  {
    id: 'user-explicit',
    color: '#1D4ED8',
    badge: 'U1',
    label: 'Chiesto da te',
    short: 'Esplicito',
    description: 'Funzionalità, penne o studi richiesti esplicitamente da Gio in questa sessione.',
  },
  {
    id: 'user-inherited',
    color: '#4338CA',
    badge: 'U2',
    label: 'Progetti / Drive',
    short: 'Recuperato',
    description: 'Specifiche recuperate dai tuoi file Segno, Alberi e Google Drive (B1, Nucleo+Uscite, Gambo_S).',
  },
  {
    id: 'agent-sota-expansion',
    color: '#047857',
    badge: 'A1',
    label: 'Ricerca SOTA',
    short: 'Espansione SOTA',
    description: 'Motori SOTA e proposte architetturali sviluppati per esplorare lo stato dell’arte del tratto.',
  },
  {
    id: 'agent-math-infra',
    color: '#0E7490',
    badge: 'A2',
    label: 'Motore Matematico',
    short: 'Scelta Tecnica',
    description: 'Infrastruttura matematica scelta dall’agente: spline Hobby 1986, Plamondon, Kubelka-Munk, Rudolf, fold clamp.',
  },
  {
    id: 'agent-experimental',
    color: '#7C3AED',
    badge: 'A3',
    label: 'Esperimento Bonus',
    short: 'Bonus Creativo',
    description: 'Esperimenti grafici o composizioni bonus oltre la richiesta di base.',
  },
  {
    id: 'parametric-hypothesis',
    color: '#B45309',
    badge: 'H1',
    label: 'Ipotesi Parametrica',
    short: 'Da Calibrare',
    description: 'Parametri fisici stimati in attesa di calibrazione Fase 0 dalle scansioni reali delle tue penne.',
  },
  {
    id: 'needs-your-decision',
    color: '#BE123C',
    badge: 'D1',
    label: 'Tua Opinione',
    short: 'Decisione Aperta',
    description: 'Scelte aperte di architettura, compositing o pipeline su cui serve la tua direzione.',
  },
] as const;

export const PROVENANCE_MAP: Record<FeatureProvenanceId, ProvenanceSpec> = {
  'user-explicit': PROVENANCE_SPECTRUM[0],
  'user-inherited': PROVENANCE_SPECTRUM[1],
  'agent-sota-expansion': PROVENANCE_SPECTRUM[2],
  'agent-math-infra': PROVENANCE_SPECTRUM[3],
  'agent-experimental': PROVENANCE_SPECTRUM[4],
  'parametric-hypothesis': PROVENANCE_SPECTRUM[5],
  'needs-your-decision': PROVENANCE_SPECTRUM[6],
};

const PEN_PROVENANCE_TABLE: Record<PenStrategyId, ProvenanceEntry> = {
  // Gio's explicitly named real studio instruments + direct requests
  's1-fineliner-308': {
    id: 'user-explicit',
    reason: 'STAEDTLER pigment liner 308 0.3 mm: una delle 4 penne reali scelte direttamente da Gio.',
  },
  's1-lumocolor-halo': {
    id: 'user-explicit',
    reason: 'STAEDTLER Lumocolor F 318 con alone capillare e multiply: strumento reale richiesto da Gio.',
  },
  's2-pocket-brush': {
    id: 'user-explicit',
    reason: 'Pentel Pocket Brush GFKP (vettoriale a setole): una delle 4 penne reali richieste da Gio.',
  },
  's-pentel-hyperreal': {
    id: 'user-explicit',
    reason: 'Pentel Pocket Brush 36-Hair Hyper-Real: simulazione fisica a 36 setole nata dalla richiesta di iper-realismo di Gio.',
  },
  's3-woody-dry': {
    id: 'user-explicit',
    reason: 'STABILO woody 880/405 a secco (punta): cera pastello reale richiesta da Gio con smearing Rudolf.',
  },
  's3-woody-dry-side': {
    id: 'user-explicit',
    reason: 'STABILO woody 880/405 inclinato di piatto (3–10 mm): variazione d’inclinazione reale richiesta da Gio.',
  },
  's3-woody-wet': {
    id: 'user-explicit',
    reason: 'STABILO woody acquerellato (Dry ↔ Wash): attivazione ad acqua con backrun K-M richiesta da Gio.',
  },
  's-bic-ballpoint': {
    id: 'user-explicit',
    reason: 'Bic Cristal 1.0 mm: penna a sfera oleosa con tratteggio e globuli richiesta esplicitamente da Gio.',
  },
  's-gesso-pastel': {
    id: 'user-explicit',
    reason: 'Gesso Soft Chalk Pastel (secco ↔ cremoso): i tuoi gessi con polvere e sfumatura richiesti esplicitamente.',
  },
  's-gesso-conte': {
    id: 'user-explicit',
    reason: 'Gessetto Rettangolare Conté: taglio architettonico 1.1–8.2 mm per gli studi a gesso richiesti da Gio.',
  },

  // SOTA capability expansions & specialty physical/calligraphy research
  's4-quilted-exemplar': {
    id: 'agent-sota-expansion',
    reason: 'RealBrush + Efros-Freeman Image Quilting (Proposal C): pronto per le tue scansioni reali in Fase 0.',
  },
  's-sumi-wick': {
    id: 'agent-sota-expansion',
    reason: 'Sumi-e MoXi (Chu & Tai): diffusione capillare anisotropa su fibre di cellulosa, espansione SOTA.',
  },
  's-sailor-fude': {
    id: 'agent-sota-expansion',
    reason: 'Sailor Fude 55°: pennino piegato sensibile all’inclinazione (ideale anche per Apple Pencil tilt).',
  },
  's-kakimori-brass': {
    id: 'agent-sota-expansion',
    reason: 'Kakimori Brass Dip Nib: serbatoio con decadimento d’inchiostro e modulazione conica SOTA.',
  },
  's-pilot-parallel': {
    id: 'agent-sota-expansion',
    reason: 'Pilot Parallel 3.8 mm: lama parallela con fusione sottrattiva Kubelka-Munk a due inchiostri.',
  },
  's-ruling-pen': {
    id: 'agent-sota-expansion',
    reason: 'Ruling Pen ripiegata: stress-test calligrafico espressivo con schizzi cinetici ad alta velocità.',
  },
  's5-broad-nib': {
    id: 'agent-sota-expansion',
    reason: 'Pennino a punta tronca (Broad Nib): contorno analitico compatibile con font OpenType .otf e plotter.',
  },
  's5-pointed-flex': {
    id: 'agent-sota-expansion',
    reason: 'Pennino flessibile a punta fine (Pointed Flex): modulazione di pressione per corsivo italiano B1.',
  },
  's5-architect-nib': {
    id: 'agent-sota-expansion',
    reason: 'Pennino Architect: aste orizzontali spesse e verticali sottili per schizzi architettonici.',
  },
  's-dip-quill': {
    id: 'agent-sota-expansion',
    reason: 'Pennino Crowquill da china: tratti capillari finissimi e split ad alta pressione.',
  },
  's-bamboo-reed': {
    id: 'agent-sota-expansion',
    reason: 'Canna di bambù (Reed Pen): fessura centrale con doppio binario dry-ink su carta ruvida.',
  },
  's-graphite-pencil': {
    id: 'agent-sota-expansion',
    reason: 'Grafite 2B–4B su grana carta: complemento SOTA ai media secchi con lucentezza direzionale.',
  },
  's-charcoal-vine': {
    id: 'agent-sota-expansion',
    reason: 'Carboncino compresso (Vine Charcoal): nero opaco vellutato ad alto contrasto con polvere e sfumatura.',
  },
  's5-skeletal-brush': {
    id: 'agent-sota-expansion',
    reason: 'Skeletal Brush Template: deformazione vettoriale con teste e code ancorate in millimetri.',
  },
  's6-hybrid-grain': {
    id: 'agent-sota-expansion',
    reason: 'Hybrid Vector Grain (Marching Squares): vuoti di grana carta estratti in puro SVG con budget di nodi.',
  },

  // Creative bonus graphic experiments
  's-ink-hatch': {
    id: 'agent-experimental',
    reason: 'Esperimento grafico bonus: tratteggio parallelo procedurale lungo la normale della spina.',
  },
  's-stipple-pointillism': {
    id: 'agent-experimental',
    reason: 'Esperimento grafico bonus: puntinismo stocastico a densità modulata dalla pressione.',
  },
  's-engraving-burin': {
    id: 'agent-experimental',
    reason: 'Esperimento grafico bonus: bulino da incisione multi-solco con spessore variabile.',
  },
  's-sketchy-multipass': {
    id: 'agent-experimental',
    reason: 'Esperimento grafico bonus: sovrapposizione multi-passaggio tipo schizzo a mano libera.',
  },
  's-calligraphic-ribbon-3d': {
    id: 'agent-experimental',
    reason: 'Esperimento grafico bonus: nastro calligrafico 3D ritorto con fronte e retro ombreggiati.',
  },
};

export function getPenProvenance(penId: PenStrategyId): ProvenanceEntry {
  return (
    PEN_PROVENANCE_TABLE[penId] ?? {
      id: 'agent-sota-expansion',
      reason: 'Motore tratto parametrico incluso nell’atlante SOTA.',
    }
  );
}

const PROPOSAL_PROVENANCE_TABLE: Record<ProposalFamilyId, ProvenanceEntry> = {
  A: {
    id: 'agent-sota-expansion',
    reason: 'Proposal A (Vector Analitico Levien & Uguray 2024): ricerca SOTA per SVG/OTF/Plotter puliti.',
  },
  B: {
    id: 'needs-your-decision',
    reason: 'Proposal B (Physical Media Engine): raccomandata per iper-realismo — da decidere con te quanto spingere su raster vs vettoriale.',
  },
  C: {
    id: 'agent-sota-expansion',
    reason: 'Proposal C (Scan Exemplar & Quilting): ricerca SOTA pronta per i campioni fisici scansionati in Fase 0.',
  },
  D: {
    id: 'user-inherited',
    reason: 'Proposal D (Nucleo + Uscite): architettura ibrida concordata nei tuoi documenti Segno su Drive.',
  },
  E: {
    id: 'needs-your-decision',
    reason: 'Proposal E (WebGPU / Rhino 9 / libmypaint Bridge): opzione strategica Fase 2 aperta alla tua valutazione.',
  },
};

export function getProposalProvenance(id: ProposalFamilyId): ProvenanceEntry {
  return PROPOSAL_PROVENANCE_TABLE[id];
}

const PRESET_PROVENANCE_TABLE: Record<PresetSceneId | 'nested-chain', ProvenanceEntry> = {
  'abstract-bw-study': {
    id: 'user-explicit',
    reason: 'Richiesto da Gio: studio astratto connesso B&W su fondo bianco puro con pesi materici a contrasto.',
  },
  'gessi-on-slate': {
    id: 'user-explicit',
    reason: 'Richiesto da Gio: studio espressivo con Gessi opachi, Conté e Carboncino su ardesia scura.',
  },
  'calligraphy-flow': {
    id: 'user-inherited',
    reason: 'Recuperato dalle tue specifiche Segno B1: giunzioni .alta dopo b/o/v/w/r, rotazione calt a 4 slot e griglia B1.',
  },
  'cursive-grows-flower': {
    id: 'user-inherited',
    reason: 'Unifica i tuoi progetti Segno e Alberi: continuità G2 senza stacco penna dal corsivo "fiore" allo stelo.',
  },
  'meadow-composed': {
    id: 'user-inherited',
    reason: 'Recuperato dal sistema botanico Alberi: composizione di steli con solver anti-sovrapposizione delle corolle.',
  },
  'nested-chain': {
    id: 'user-inherited',
    reason: 'Composizione modulare annidata (Gambo_S → Gambo_S → Fiore) basata sulla tua grammatica a socket.',
  },
  'herbarium-plate': {
    id: 'agent-experimental',
    reason: 'Tavola Erbario dimostrativa bonus: unisce anatomia a china, lavature woody #1533A8 e didascalia B1.',
  },
  'tratto-matrix': {
    id: 'agent-sota-expansion',
    reason: 'Atlante 6×5 dei 30 motori creato dall’agente per confrontare tutte le strategie sulla stessa curva.',
  },
  'tratto-macro-sheet': {
    id: 'agent-math-infra',
    reason: 'Scheda macro diagnostica 4×3 per verificare fold clamping, globuli Bic, backrun K-M e diffusione Sumi.',
  },
  'continuity-stress': {
    id: 'agent-math-infra',
    reason: 'Laboratorio tecnico per verificare continuità G0/G1/C1/G2, pettine di curvatura e clamp anti-piega.',
  },
  'all-engines-showcase': {
    id: 'agent-experimental',
    reason: 'Campionario misto creativo per testare l’interazione tra motori vettoriali e raster fisici.',
  },
};

export function getPresetProvenance(
  id: PresetSceneId | 'nested-chain',
): ProvenanceEntry {
  return (
    PRESET_PROVENANCE_TABLE[id] ?? {
      id: 'agent-experimental',
      reason: 'Scena dimostrativa parametrica dello studio.',
    }
  );
}

const PAPER_TONE_PROVENANCE_TABLE: Record<PaperSheetTone, ProvenanceEntry> = {
  white: {
    id: 'user-explicit',
    reason: 'Fondo Bianco Puro (#FFFFFF): richiesto direttamente da Gio come default pulito per studi B&W.',
  },
  cotton: {
    id: 'agent-math-infra',
    reason: 'Carta Cotone 300g (#FAF7F0): tono caldo standard d’archivio per inchiostri e acquerelli K-M.',
  },
  bristol: {
    id: 'agent-math-infra',
    reason: 'Carta Bristol liscia (#F7F9FC): substrato tecnico calibrato per fineliner 308 e pennini.',
  },
  kraft: {
    id: 'agent-experimental',
    reason: 'Carta Kraft calda (#DFCFAF) con fibre cellulosa: esperimento bonus per contrasti sanguigna/gesso.',
  },
  slate: {
    id: 'user-explicit',
    reason: 'Ardesia scura (#1F242E): fondo scuro dedicato ai tuoi Gessi opachi e pastelli luminosi.',
  },
};

export function getPaperToneProvenance(tone: PaperSheetTone): ProvenanceEntry {
  return PAPER_TONE_PROVENANCE_TABLE[tone];
}

export const ENVELOPE_DOCK_PROVENANCE: ProvenanceEntry = {
  id: 'user-explicit',
  reason:
    'Richiesto da Gio: editor duale inviluppi parametrici 1D (larghezza, tilt, pressione, azimut, velocità, bagnatura) su grafico d’arco + overlay diretto sulla linea.',
};

export const ENVELOPE_SOLVER_PROVENANCE: ProvenanceEntry = {
  id: 'agent-math-infra',
  reason:
    'Motore matematico a continuità d’arco fisico (Fritsch-Carlson PCHIP + solver tridiagonale C2 in coordinate s in mm) per giunzioni senza spigoli tra tratti di lunghezza diversa.',
};

export const KNOT_CONTINUITY_PROVENANCE: ProvenanceEntry = {
  id: 'user-explicit',
  reason:
    'Richiesto da Gio sulle annotazioni del grafico: selezione esplicita della continuità tra punti (■ Step / ◆ C0 / ● C1 con maniglie tangenti / ◎ C2) e modo tratto (Auto / Linear / Smooth / Step).',
};

export const MACRO_ZOOM_PROVENANCE: ProvenanceEntry = {
  id: 'user-explicit',
  reason:
    'Richiesto da Gio: zoom microscopio 1×–12× ancorato al cursore con pan, barra scala millimetrica e ricalcolo raster ad alta risoluzione fino a 48 px/mm (~1200 DPI).',
};

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function provAttrs(
  id: FeatureProvenanceId,
  reason: string,
  inline = false,
): string {
  const badge = PROVENANCE_MAP[id].badge;
  return `data-prov="${id}" data-prov-badge="${badge}" data-prov-reason="${escapeAttr(reason)}"${inline ? ' data-prov-inline="true"' : ''}`;
}

export function applyProvAttrs(
  el: HTMLElement,
  id: FeatureProvenanceId,
  reason: string,
  inline = false,
): void {
  el.setAttribute('data-prov', id);
  el.setAttribute('data-prov-badge', PROVENANCE_MAP[id].badge);
  el.setAttribute('data-prov-reason', reason);
  if (inline) {
    el.setAttribute('data-prov-inline', 'true');
  } else {
    el.removeAttribute('data-prov-inline');
  }
}
