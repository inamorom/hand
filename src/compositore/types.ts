import type {
  CustomObjectDefinition,
  RibbonFoldStyle,
  ScenePopulationSpec,
  SheetSpec,
  SolvedScenePopulation,
  SpawnZoneShape,
} from '../core/scenePopulation';
import type { Continuity, Vec2 } from '../core/types';

export type ComposerVersionId = 'direct' | 'rules' | 'flow' | 'compare';

export type ComposerToolId = 'select' | 'place-object' | 'draw-zone' | 'draw-ribbon' | 'pan';

export type StudioInspectorTab = 'properties' | 'objects' | 'layers';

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
  | { kind: 'zone'; zoneId: string; spinePointIndex?: number }
  | { kind: 'instance'; instanceId: string; partId?: string; spinePointIndex?: number };

export interface ComposerOverlayFlags {
  zones: boolean;        // Zone di partenza
  bounds: boolean;       // Bounding Box & Collisioni
  rigidity: boolean;     // Rigidezza (Rigido vs Morbido)
  displacement: boolean; // Vettori spostamento
  margins: boolean;      // Margini foglio
  fields: boolean;       // Campi spaziali
  anchors: boolean;      // Punti di ancoraggio
  ribbonSpines: boolean; // Guide spine nastri
}

export const DEFAULT_COMPOSER_OVERLAYS: ComposerOverlayFlags = {
  zones: false,
  bounds: false,
  rigidity: false,
  displacement: false,
  margins: true,
  fields: false,
  anchors: false,
  ribbonSpines: true,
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
  activeTool?: ComposerToolId;
  activeArchetypeId?: string;
  activeDrawZoneShape?: SpawnZoneShape;
  activeRibbonStyle?: RibbonFoldStyle;
  activeRibbonContinuity?: Continuity;
  /** Normalized [0..1] sheet coords while drawing a ribbon spine. */
  pendingRibbonPoints?: Vec2[];
  isBlankSheet?: boolean;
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
  onSetTool?: (tool: ComposerToolId) => void;
  onSetActiveArchetype?: (archetypeId: string) => void;
  onSetDrawZoneShape?: (shape: SpawnZoneShape) => void;
  onSetRibbonDrawOptions?: (opts: { style?: RibbonFoldStyle; continuity?: Continuity }) => void;
  onNewBlankSheet?: (sheet?: Partial<SheetSpec>) => void;
  onPlaceSingleObject?: (archetypeId: string, anchorNorm: Vec2, headNorm?: Vec2) => void;
  onDrawZoneComplete?: (shape: SpawnZoneShape, startNorm: Vec2, endNorm: Vec2) => void;
  onCreateRibbon?: (
    controlPointsNorm: Vec2[],
    opts?: { style?: RibbonFoldStyle; continuity?: Continuity },
  ) => void;
  onUpdateRibbonSpinePoint?: (
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    pointIndex: number,
    normPos: Vec2,
    phase: 'move' | 'commit',
  ) => void;
  onInsertRibbonSpinePoint?: (
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    insertAfterIndex: number,
    normPos: Vec2,
  ) => void;
  onUpsertCustomObject?: (def: CustomObjectDefinition) => void;
  onDeleteCustomObject?: (defId: string) => void;
  onDeleteZone?: (zoneId: string) => void;
}

export interface ComposerVersionHandle {
  readonly id: ComposerVersionId;
  update(ctx: ComposerViewContext): void;
  focusTarget?(hint: ComposerFocusHint): void;
  fitCanvas?(): void;
  destroy(): void;
}
