/**
 * Shared, JSON-serializable Quick Tools models, catalog definitions, and
 * pure validation helpers.
 *
 * Security note:
 * - Authoritative After Effects effect matchName allowlisting lives inside
 *   the ExtendScript host engine, NOT in the shared UI model.
 * - Free of browser-specific and ExtendScript-specific runtime APIs.
 */

export const QUICK_ALIGN_MODES = [
  "left",
  "centerH",
  "centerV",
  "right",
  "distributeH",
] as const;

export type QuickAlignMode = (typeof QUICK_ALIGN_MODES)[number];

export type QuickLayerKind =
  | "null"
  | "adjustment"
  | "solid"
  | "camera"
  | "shape";

export type QuickEffectId = "dropShadow" | "curves" | "fill" | "blur";

export type QuickToolId =
  | QuickLayerKind
  | "comp"
  | "mirror"
  | "freezeFrame"
  | QuickEffectId;

export type QuickToolCategory = "create" | "modify" | "effect";

export type QuickToolCommand =
  | "quickTools.createLayer"
  | "quickTools.createComp"
  | "quickTools.mirror"
  | "quickTools.freezeFrame"
  | "quickTools.applyEffect"
  | "quickTools.align";

export interface AlignLayersRequest {
  readonly mode: QuickAlignMode;
}

export interface QuickToolDefinition {
  readonly id: QuickToolId;
  readonly shortLabel: string;
  readonly title: string;
  readonly category: QuickToolCategory;
  readonly command: QuickToolCommand;
}

export interface CreateLayerRequest {
  readonly kind: QuickLayerKind;
}

export interface CreateCompRequest {
  readonly matchActiveComp?: boolean;
}

export interface ApplyEffectRequest {
  readonly effect: QuickEffectId;
}

export interface QuickToolTargetIssue {
  readonly layerIndex?: number;
  readonly layerName?: string;
  readonly reason: string;
}

export interface QuickToolResult {
  readonly appliedCount: number;
  readonly skippedCount: number;
  readonly failedCount: number;
  readonly skipped: ReadonlyArray<QuickToolTargetIssue>;
  readonly failed: ReadonlyArray<QuickToolTargetIssue>;
  readonly createdName?: string;
}

/**
 * Authoritative 4x3 Quick Tools catalog order:
 *   Row 1: NUL | ADJ | SOL | CMP
 *   Row 2: CAM | SHA | MIR | FRZ
 *   Row 3: DSH | CUR | FILL | BLUR
 */
export const QUICK_TOOL_CATALOG: ReadonlyArray<QuickToolDefinition> = [
  { id: "null", shortLabel: "NUL", title: "Null Layer", category: "create", command: "quickTools.createLayer" },
  { id: "adjustment", shortLabel: "ADJ", title: "Adjustment Layer", category: "create", command: "quickTools.createLayer" },
  { id: "solid", shortLabel: "SOL", title: "Solid Layer", category: "create", command: "quickTools.createLayer" },
  { id: "comp", shortLabel: "CMP", title: "Composition", category: "create", command: "quickTools.createComp" },
  { id: "camera", shortLabel: "CAM", title: "Camera", category: "create", command: "quickTools.createLayer" },
  { id: "shape", shortLabel: "SHA", title: "Shape Layer", category: "create", command: "quickTools.createLayer" },
  { id: "mirror", shortLabel: "MIR", title: "Mirror", category: "modify", command: "quickTools.mirror" },
  { id: "freezeFrame", shortLabel: "FRZ", title: "Freeze Frame", category: "modify", command: "quickTools.freezeFrame" },
  { id: "dropShadow", shortLabel: "DSH", title: "Drop Shadow", category: "effect", command: "quickTools.applyEffect" },
  { id: "curves", shortLabel: "CUR", title: "Curves", category: "effect", command: "quickTools.applyEffect" },
  { id: "fill", shortLabel: "FILL", title: "Fill", category: "effect", command: "quickTools.applyEffect" },
  { id: "blur", shortLabel: "BLUR", title: "Gaussian Blur", category: "effect", command: "quickTools.applyEffect" },
];

const VALID_LAYER_KINDS: ReadonlyArray<QuickLayerKind> = [
  "null",
  "adjustment",
  "solid",
  "camera",
  "shape",
];

const VALID_EFFECT_IDS: ReadonlyArray<QuickEffectId> = [
  "dropShadow",
  "curves",
  "fill",
  "blur",
];

const VALID_TOOL_IDS: ReadonlyArray<QuickToolId> = QUICK_TOOL_CATALOG.map(
  (t) => t.id,
);

export function isValidQuickLayerKind(value: unknown): value is QuickLayerKind {
  return (
    typeof value === "string" &&
    (VALID_LAYER_KINDS as ReadonlyArray<string>).includes(value)
  );
}

export function isValidQuickEffectId(value: unknown): value is QuickEffectId {
  return (
    typeof value === "string" &&
    (VALID_EFFECT_IDS as ReadonlyArray<string>).includes(value)
  );
}

export function isValidQuickToolId(value: unknown): value is QuickToolId {
  return (
    typeof value === "string" &&
    (VALID_TOOL_IDS as ReadonlyArray<string>).includes(value)
  );
}

export function isValidQuickAlignMode(value: unknown): value is QuickAlignMode {
  return (
    typeof value === "string" &&
    (QUICK_ALIGN_MODES as ReadonlyArray<string>).includes(value)
  );
}
