import type {
  ScenePopulationSpec,
  SolvedScenePopulation,
} from '../core/scenePopulation';

export type ComposerVersionId = 'direct' | 'rules' | 'flow' | 'compare';

export type ComposerFlowStageId =
  | 'zones'        // 1. Aree di partenza
  | 'distribution' // 2. Distribuzione & Seme
  | 'archetypes'   // 3. Mix Tipologie
  | 'fields'       // 4. Campi Spaziali (Rule-3)
  | 'rigidity'     // 5. Rigidezza & Steli Elastici
  | 'solver'       // 6. Risolutore Bounding Box
  | 'final';       // 7. Foglio Finale

export type ComposerSelection =
  | { kind: 'none' }
  | { kind: 'zone'; zoneId: string }
  | { kind: 'instance'; instanceId: string; partId?: string };

export interface ComposerOverlayFlags {
  zones: boolean;        // Zone di partenza
  bounds: boolean;       // Bounding Box & Collisioni
  rigidity: boolean;     // Rigidezza (Rigido vs Morbido)
  displacement: boolean; // Vettori spostamento
  margins: boolean;      // Margini foglio
  fields: boolean;       // Campi spaziali
  anchors: boolean;      // Punti di ancoraggio
}

export const DEFAULT_COMPOSER_OVERLAYS: ComposerOverlayFlags = {
  zones: false,
  bounds: false,
  rigidity: false,
  displacement: false,
  margins: true,
  fields: false,
  anchors: false,
};

export interface CanvasHighlightLayer {
  activeStage: ComposerFlowStageId | null;
  dimFinishedInk: boolean;       // true dims ink to ~0.18 during node spotlight
  focusZoneId?: string | null;
  focusInstanceId?: string | null;
  focusFieldId?: string | null;
  transientBounds?: boolean;     // active while dragging a rigid body
  transientRigidity?: boolean;
}

export interface ComposerViewContext {
  spec: ScenePopulationSpec;
  solved: SolvedScenePopulation;
  selection: ComposerSelection;
  overlays: ComposerOverlayFlags;
  highlight: CanvasHighlightLayer | null;
  activePresetKey: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  isDragging: boolean;
}

export interface ComposerFocusHint {
  zoneId?: string;
  instanceId?: string;
  accordion?: 1 | 2 | 3 | 4 | 5;
  flowStage?: ComposerFlowStageId;
}

export interface ComposerViewCallbacks {
  onSpecChange(
    updater: (prev: ScenePopulationSpec) => ScenePopulationSpec,
    opts?: { historyLabel?: string; recordHistory?: boolean; coalesceKey?: string },
  ): void;
  onBeginDrag(label: string): void;
  onEndDrag(): void;
  onSelect(next: ComposerSelection): void;
  onSelectPreset(presetKey: string): void;
  onRollSeed(): void;
  onUpdateOverlays(patch: Partial<ComposerOverlayFlags>): void;
  onSetHighlight(next: CanvasHighlightLayer | null): void;
  onSwitchVersion(version: ComposerVersionId, hint?: ComposerFocusHint): void;
  onResetInstanceOverride(instanceId: string): void;
  onToggleInstanceLock(instanceId: string): void;
  onUndo(): void;
  onRedo(): void;
  onExportSvg(): void;
  onCopyJson(): void;
}

export interface ComposerVersionHandle {
  readonly id: ComposerVersionId;
  update(ctx: ComposerViewContext): void;
  focusTarget?(hint: ComposerFocusHint): void;
  fitCanvas?(): void;
  destroy(): void;
}
