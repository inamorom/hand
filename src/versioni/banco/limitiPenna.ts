/**
 * Copia dallo Studio (trattoLab.ts, non esportati): i limiti normali e "rompi la penna" di ogni parametro,
 * e quali parametri di materiale agiscono su ogni penna. Generato da script, non a mano.
 */
import type { PenParams, PenStrategyId } from "../../core/types";

export interface Limiti { min: number; max: number; step: number; rMin: number; rMax: number }

export const LIMITI: Partial<Record<string, Limiti>> = {
 "baseWidthMm": {
  "min": 0.15,
  "max": 11,
  "step": 0.05,
  "rMin": 0.04,
  "rMax": 24
 },
 "minWidthMm": {
  "min": 0.05,
  "max": 6.5,
  "step": 0.02,
  "rMin": 0.02,
  "rMax": 12
 },
 "maxWidthMm": {
  "min": 0.2,
  "max": 12.5,
  "step": 0.05,
  "rMin": 0.05,
  "rMax": 48
 },
 "pressureSensitivity": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 4
 },
 "speedThinning": {
  "min": 0,
  "max": 0.9,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "edgeRoughnessMm": {
  "min": 0,
  "max": 0.35,
  "step": 0.005,
  "rMin": 0,
  "rMax": 4
 },
 "dwellPoolFactor": {
  "min": 0,
  "max": 0.85,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3.5
 },
 "sampleStepMm": {
  "min": 0.12,
  "max": 1,
  "step": 0.02,
  "rMin": 0.08,
  "rMax": 4
 },
 "roughnessCorrMm": {
  "min": 0.15,
  "max": 2.5,
  "step": 0.05,
  "rMin": 0.05,
  "rMax": 12
 },
 "haloWidthMul": {
  "min": 1,
  "max": 2.8,
  "step": 0.05,
  "rMin": 1,
  "rMax": 6
 },
 "haloAlpha": {
  "min": 0,
  "max": 0.75,
  "step": 0.02,
  "rMin": 0,
  "rMax": 1.5
 },
 "bristleCount": {
  "min": 1,
  "max": 48,
  "step": 1,
  "rMin": 1,
  "rMax": 96
 },
 "bristleLagMm": {
  "min": 0,
  "max": 2.5,
  "step": 0.05,
  "rMin": 0,
  "rMax": 12
 },
 "dryBrushThreshold": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2.5
 },
 "inkDepletion": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "bristleSpreadFactor": {
  "min": 0,
  "max": 1.2,
  "step": 0.02,
  "rMin": 0,
  "rMax": 5
 },
 "paperScaleMm": {
  "min": 0.4,
  "max": 3.5,
  "step": 0.05,
  "rMin": 0.15,
  "rMax": 12
 },
 "grainContrast": {
  "min": 0,
  "max": 1.2,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3.5
 },
 "pressureFill": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2.5
 },
 "waxTiltRatio": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2.5
 },
 "waxSmearAmount": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 4
 },
 "wetWaterAmount": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "edgeDarkening": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "waxSoftness": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "waxCrispness": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2
 },
 "waxToothDetail": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "waxSolubility": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 1.5
 },
 "wetSpread": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2
 },
 "wetEdgeWobble": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2
 },
 "wetEdgeSoftness": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2
 },
 "wetMixing": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 4
 },
 "wetGranulation": {
  "min": 0,
  "max": 1.5,
  "step": 0.02,
  "rMin": 0,
  "rMax": 4
 },
 "wetStreaks": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 3
 },
 "wetTint": {
  "min": 0,
  "max": 5,
  "step": 0.05,
  "rMin": 0,
  "rMax": 10
 },
 "wetEdgeLineMm": {
  "min": 0,
  "max": 0.4,
  "step": 0.01,
  "rMin": 0,
  "rMax": 1.5
 },
 "wetDeepening": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 1
 },
 "quiltPatchMm": {
  "min": 3,
  "max": 20,
  "step": 0.5,
  "rMin": 1.5,
  "rMax": 40
 },
 "wickDistanceMm": {
  "min": 0.2,
  "max": 6,
  "step": 0.1,
  "rMin": 0.1,
  "rMax": 18
 },
 "fiberAnisotropy": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2.5
 },
 "globIntensity": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 5
 },
 "skipProbability": {
  "min": 0,
  "max": 0.8,
  "step": 0.02,
  "rMin": 0,
  "rMax": 2
 },
 "chalkOpacity": {
  "min": 0.15,
  "max": 1,
  "step": 0.02,
  "rMin": 0.05,
  "rMax": 2
 },
 "dustScatterMm": {
  "min": 0,
  "max": 3,
  "step": 0.05,
  "rMin": 0,
  "rMax": 10
 },
 "smudgeAmount": {
  "min": 0,
  "max": 1,
  "step": 0.02,
  "rMin": 0,
  "rMax": 4
 },
 "fudeBendDeg": {
  "min": 20,
  "max": 75,
  "step": 1,
  "rMin": 5,
  "rMax": 89
 },
 "nibAngleDeg": {
  "min": 0,
  "max": 85,
  "step": 1,
  "rMin": -90,
  "rMax": 180
 },
 "nibThicknessRatio": {
  "min": 0.05,
  "max": 0.45,
  "step": 0.01,
  "rMin": 0.01,
  "rMax": 1.2
 },
 "inkReservoirMm": {
  "min": 12,
  "max": 220,
  "step": 2,
  "rMin": 4,
  "rMax": 600
 },
 "flexSpread": {
  "min": 0,
  "max": 1.8,
  "step": 0.05,
  "rMin": 0,
  "rMax": 6
 },
 "railroadThreshold": {
  "min": 0.6,
  "max": 2.5,
  "step": 0.05,
  "rMin": 0.15,
  "rMax": 6
 },
 "splitSlitRatio": {
  "min": 0,
  "max": 0.35,
  "step": 0.01,
  "rMin": 0,
  "rMax": 0.85
 },
 "shadingIntensity": {
  "min": 0,
  "max": 1.5,
  "step": 0.05,
  "rMin": 0,
  "rMax": 4
 },
 "spatterDensity": {
  "min": 0,
  "max": 1.6,
  "step": 0.05,
  "rMin": 0,
  "rMax": 5
 },
 "spatterThreshold": {
  "min": 0.05,
  "max": 1,
  "step": 0.02,
  "rMin": 0.01,
  "rMax": 3
 },
 "headAnchorMm": {
  "min": 0.5,
  "max": 10,
  "step": 0.2,
  "rMin": 0.1,
  "rMax": 30
 },
 "tailAnchorMm": {
  "min": 0.5,
  "max": 12,
  "step": 0.2,
  "rMin": 0.1,
  "rMax": 30
 },
 "nodeBudget": {
  "min": 200,
  "max": 3000,
  "step": 50,
  "rMin": 60,
  "rMax": 8000
 },
 "hatchSpacingMm": {
  "min": 0.35,
  "max": 3.5,
  "step": 0.05,
  "rMin": 0.15,
  "rMax": 12
 },
 "hatchLengthMm": {
  "min": 0.5,
  "max": 6,
  "step": 0.1,
  "rMin": 0.2,
  "rMax": 24
 },
 "stippleDensity": {
  "min": 0.2,
  "max": 2.5,
  "step": 0.05,
  "rMin": 0.05,
  "rMax": 16
 },
 "burinLineCount": {
  "min": 2,
  "max": 10,
  "step": 1,
  "rMin": 1,
  "rMax": 24
 },
 "passCount": {
  "min": 1,
  "max": 8,
  "step": 1,
  "rMin": 1,
  "rMax": 16
 },
 "passJitterMm": {
  "min": 0,
  "max": 1.5,
  "step": 0.02,
  "rMin": 0,
  "rMax": 6
 },
 "twistRate": {
  "min": 0.5,
  "max": 6,
  "step": 0.1,
  "rMin": 0,
  "rMax": 12
 },
 "normalAmpMm": {
  "min": 0,
  "max": 1.5,
  "step": 0.02,
  "rMin": 0,
  "rMax": 8
 },
 "normalFreq": {
  "min": 0.05,
  "max": 5,
  "step": 0.05,
  "rMin": 0.01,
  "rMax": 16
 },
 "curvatureAmp": {
  "min": 0,
  "max": 0.4,
  "step": 0.01,
  "rMin": 0,
  "rMax": 4
 },
 "curvatureFreq": {
  "min": 0.05,
  "max": 4,
  "step": 0.05,
  "rMin": 0.01,
  "rMax": 12
 },
 "jagAmpMm": {
  "min": 0,
  "max": 0.4,
  "step": 0.01,
  "rMin": 0,
  "rMax": 6
 },
 "jagDensity": {
  "min": 0.1,
  "max": 6,
  "step": 0.1,
  "rMin": 0.02,
  "rMax": 24
 },
 "endpointWindowPower": {
  "min": 0.25,
  "max": 5,
  "step": 0.05,
  "rMin": 0.25,
  "rMax": 12
 }
};

export const RELEVANT_MATERIAL_KEYS: Record<PenStrategyId, ReadonlyArray<keyof PenParams>> = {
  's1-fineliner-308': ['roughnessCorrMm', 'capStyle', 'blendMode'],
  's1-lumocolor-halo': ['haloWidthMul', 'haloAlpha', 'roughnessCorrMm', 'capStyle', 'blendMode'],
  's2-pocket-brush': [
    'bristleCount',
    'bristleLagMm',
    'dryBrushThreshold',
    'inkDepletion',
    'bristleSpreadFactor',
    'paperKind',
    'paperScaleMm',
    'roughnessCorrMm',
    'capStyle',
    'blendMode',
  ],
  's-pentel-hyperreal': [
    'bristleCount',
    'bristleLagMm',
    'dryBrushThreshold',
    'inkDepletion',
    'bristleSpreadFactor',
    'grainContrast',
    'paperKind',
    'paperScaleMm',
    'capStyle',
    'blendMode',
  ],
  's3-woody-dry': [
    'waxTiltRatio',
    'waxSmearAmount',
    'waxSoftness',
    'waxCrispness',
    'waxToothDetail',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's3-woody-dry-side': [
    'waxTiltRatio',
    'waxSmearAmount',
    'waxSoftness',
    'waxCrispness',
    'waxToothDetail',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's3-woody-wet': [
    'wetWaterAmount',
    'waxSolubility',
    'wetSpread',
    'wetEdgeWobble',
    'edgeDarkening',
    'wetEdgeSoftness',
    'wetMixing',
    'wetGranulation',
    'wetStreaks',
    'wetTint',
    'wetEdgeLineMm',
    'wetDeepening',
    'waxSoftness',
    'waxCrispness',
    'waxToothDetail',
    'waxSmearAmount',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's-bic-ballpoint': [
    'globIntensity',
    'skipProbability',
    'grainContrast',
    'paperKind',
    'paperScaleMm',
    'blendMode',
  ],
  's-gesso-pastel': [
    'chalkOpacity',
    'dustScatterMm',
    'smudgeAmount',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's-gesso-conte': [
    'chalkOpacity',
    'dustScatterMm',
    'smudgeAmount',
    'nibAngleDeg',
    'nibThicknessRatio',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's4-quilted-exemplar': [
    'quiltPatchMm',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
    'capStyle',
  ],
  's-sumi-wick': [
    'wickDistanceMm',
    'fiberAnisotropy',
    'wetWaterAmount',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
    'capStyle',
  ],
  's-sailor-fude': [
    'fudeBendDeg',
    'nibAngleDeg',
    'shadingIntensity',
    'roughnessCorrMm',
    'capStyle',
    'blendMode',
  ],
  's-kakimori-brass': [
    'inkReservoirMm',
    'grainContrast',
    'paperKind',
    'paperScaleMm',
    'roughnessCorrMm',
    'blendMode',
  ],
  's-pilot-parallel': [
    'nibAngleDeg',
    'nibThicknessRatio',
    'grainContrast',
    'paperKind',
    'paperScaleMm',
    'blendMode',
  ],
  's-ruling-pen': [
    'nibAngleDeg',
    'spatterDensity',
    'spatterThreshold',
    'roughnessCorrMm',
    'capStyle',
    'blendMode',
  ],
  's5-broad-nib': ['nibAngleDeg', 'nibThicknessRatio', 'roughnessCorrMm', 'capStyle', 'blendMode'],
  's5-pointed-flex': [
    'flexSpread',
    'railroadThreshold',
    'roughnessCorrMm',
    'capStyle',
    'blendMode',
  ],
  's5-architect-nib': [
    'nibAngleDeg',
    'nibThicknessRatio',
    'shadingIntensity',
    'roughnessCorrMm',
    'blendMode',
  ],
  's-dip-quill': [
    'flexSpread',
    'railroadThreshold',
    'skipProbability',
    'roughnessCorrMm',
    'capStyle',
    'blendMode',
  ],
  's-bamboo-reed': [
    'nibAngleDeg',
    'nibThicknessRatio',
    'splitSlitRatio',
    'roughnessCorrMm',
    'blendMode',
  ],
  's-graphite-pencil': [
    'grainContrast',
    'pressureFill',
    'smudgeAmount',
    'paperKind',
    'paperScaleMm',
  ],
  's-charcoal-vine': [
    'dustScatterMm',
    'smudgeAmount',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
  ],
  's5-skeletal-brush': [
    'skeletalTemplate',
    'headAnchorMm',
    'tailAnchorMm',
    'capStyle',
    'blendMode',
  ],
  's6-hybrid-grain': [
    'nodeBudget',
    'grainContrast',
    'pressureFill',
    'paperKind',
    'paperScaleMm',
    'roughnessCorrMm',
    'blendMode',
  ],
  's-ink-hatch': ['hatchSpacingMm', 'hatchLengthMm', 'blendMode'],
  's-stipple-pointillism': ['stippleDensity', 'blendMode'],
  's-engraving-burin': ['burinLineCount', 'blendMode'],
  's-sketchy-multipass': ['passCount', 'passJitterMm', 'capStyle'],
  's-calligraphic-ribbon-3d': ['twistRate', 'blendMode'],
};
