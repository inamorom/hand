/**
 * I numeri della penna (PenParams) con un nome che si legge, raggruppati per
 * quello che fanno al segno. Il nome del codice resta nel suggerimento. Un
 * numero che qui manca finisce in "altro" col suo nome di codice: nessun
 * numero si nasconde (CLAUDE.md regola 8).
 */
export const GRUPPI_PENNA: Array<{ gruppo: string; numeri: Record<string, string> }> = [
  {
    gruppo: 'spessore',
    numeri: {
      baseWidthMm: 'spessore (mm)',
      minWidthMm: 'il più sottile (mm)',
      maxWidthMm: 'il più largo (mm)',
      pressureSensitivity: 'quanto sente la pressione',
      speedThinning: 'si assottiglia veloce',
      pressureFill: 'riempie premendo',
    },
  },
  {
    gruppo: 'bordo',
    numeri: {
      edgeRoughnessMm: 'bordo ruvido (mm)',
      roughnessCorrMm: 'grana del bordo (mm)',
      edgeDarkening: 'bordo più scuro',
      haloWidthMul: 'alone, larghezza',
      haloAlpha: 'alone, intensità',
      dwellPoolFactor: 'macchia dove si ferma',
    },
  },
  {
    gruppo: 'inchiostro',
    numeri: {
      inkDepletion: 'si scarica',
      inkReservoirMm: 'serbatoio (mm)',
      dryBrushThreshold: 'pennello secco',
      skipProbability: 'salta',
      globIntensity: 'grumi',
    },
  },
  {
    gruppo: 'setole',
    numeri: {
      bristleCount: 'quante setole',
      bristleSpreadFactor: 'setole aperte',
      bristleLagMm: 'setole in ritardo (mm)',
      splitSlitRatio: 'punta divisa',
      fudeBendDeg: 'punta piegata (°)',
      flexSpread: 'si apre flettendo',
    },
  },
  {
    gruppo: 'carta',
    numeri: {
      paperScaleMm: 'grana della carta (mm)',
      grainContrast: 'si vede la grana',
      fiberAnisotropy: 'fibre in una direzione',
      wickDistanceMm: 'l\'inchiostro corre (mm)',
    },
  },
  {
    gruppo: 'acqua',
    numeri: {
      wetWaterAmount: 'acqua',
      wetSpread: 'si allarga',
      wetEdgeSoftness: 'bordo bagnato morbido',
      wetEdgeWobble: 'bordo bagnato mosso',
      wetGranulation: 'granuli',
      wetStreaks: 'striature',
      wetTint: 'quanto colora',
      wetMixing: 'si mescola',
      wetDeepening: 'si scurisce',
      wetEdgeLineMm: 'riga del bordo (mm)',
    },
  },
  {
    gruppo: 'cera e gesso',
    numeri: {
      waxSmearAmount: 'sbava',
      waxTiltRatio: 'di piatto',
      waxSoftness: 'morbido',
      waxCrispness: 'netto',
      waxToothDetail: 'prende i denti della carta',
      waxSolubility: 'si scioglie nell\'acqua',
      chalkOpacity: 'copre',
      dustScatterMm: 'polvere (mm)',
      smudgeAmount: 'sfumato col dito',
    },
  },
  {
    gruppo: 'pennino',
    numeri: {
      nibAngleDeg: 'angolo del pennino (°)',
      nibThicknessRatio: 'pennino sottile/largo',
      twistRate: 'si gira',
      railroadThreshold: 'doppia riga',
      headAnchorMm: 'attacco (mm)',
      tailAnchorMm: 'uscita (mm)',
    },
  },
  {
    gruppo: 'tratteggio e punti',
    numeri: {
      hatchSpacingMm: 'righe, distanza (mm)',
      hatchLengthMm: 'righe, lunghezza (mm)',
      shadingIntensity: 'ombra',
      stippleDensity: 'puntini',
      spatterDensity: 'schizzi',
      burinLineCount: 'righe del bulino',
      passCount: 'passate',
      passJitterMm: 'passate sfasate (mm)',
    },
  },
  {
    gruppo: 'calcolo',
    numeri: {
      sampleStepMm: 'passo del calcolo (mm)',
      nodeBudget: 'punti massimi',
      quiltPatchMm: 'tasselli della scansione (mm)',
    },
  },
];
