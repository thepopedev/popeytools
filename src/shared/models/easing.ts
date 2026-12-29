/**
 * Shared, JSON-serializable easing models and pure validation helpers.
 *
 * Normalized 2D Graph Coordinate System:
 * - X axis: 0 at the outgoing (first) keyframe, 1 at the incoming (second).
 * - Y axis: 0 at the first keyframe's value, 1 at the second keyframe's value.
 *   Handle Y coordinates may extend into [-0.5, 1.5] for anticipation/overshoot.
 * - Influence ratios are percentages divided by 100 (0.001..1.0).
 * - Outgoing handle slope factor = outY / (outInfluence / 100)
 * - Incoming handle slope factor = (1 - inY) / (inInfluence / 100)
 *
 * Zero-delta segment note:
 * - When neighboring keyframes have identical values (Δv === 0), average segment
 *   speed is 0, which does NOT necessarily represent an existing keyframe's
 *   tangent speed. The host engine must preserve existing speed (or report a
 *   limitation) for zero-delta segments rather than blindly overwriting with 0.
 *
 * Free of browser-specific and ExtendScript-specific runtime APIs.
 */

export const MIN_INFLUENCE = 0.1;
export const MAX_INFLUENCE = 100;
export const MIN_HANDLE_Y = -0.5;
export const MAX_HANDLE_Y = 1.5;

export type EasingMode = "in" | "out" | "inOut";

export type SpeedPolicy = "preserve" | "zero" | "curve";

export type InterpolationMode = "linear" | "bezier" | "hold" | "autoBezier";

export type PresetCategory = "basic" | "expressive" | "utility";

export interface EasingPreset {
  readonly id: string;
  readonly name: string;
  readonly category: PresetCategory;
  readonly inInfluence: number;
  readonly outInfluence: number;
  readonly mode: EasingMode;
  readonly speedPolicy: SpeedPolicy;
  readonly outY?: number;
  readonly inY?: number;
  readonly interpolation?: InterpolationMode;
}

export interface SelectedPropertySummary {
  readonly layerIndex: number;
  readonly layerName: string;
  readonly propertyName: string;
  readonly matchName?: string;
  readonly valueType?: string;
  readonly selectedKeyCount: number;
  readonly editable: boolean;
  readonly skipReason?: string;
}

export interface KeySelectionSummary {
  readonly compName: string | null;
  readonly selectedPropertyCount: number;
  readonly editablePropertyCount: number;
  readonly selectedKeyframeCount: number;
  readonly editableKeyframeCount: number;
  readonly truncated: boolean;
  readonly properties: ReadonlyArray<SelectedPropertySummary>;
}

export interface ApplyEasingRequest {
  readonly mode: EasingMode;
  readonly inInfluence: number;
  readonly outInfluence: number;
  readonly speedPolicy: SpeedPolicy;
  readonly outY?: number;
  readonly inY?: number;
}

export interface EasingTargetIssue {
  readonly layerIndex?: number;
  readonly layerName?: string;
  readonly propertyName?: string;
  readonly keyIndex?: number;
  readonly reason: string;
}

export interface ApplyEasingResult {
  readonly appliedCount: number;
  readonly skippedCount: number;
  readonly failedCount: number;
  readonly skipped: ReadonlyArray<EasingTargetIssue>;
  readonly failed: ReadonlyArray<EasingTargetIssue>;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ReadonlyArray<string>;
}

const VALID_EASING_MODES: ReadonlyArray<EasingMode> = ["in", "out", "inOut"];
const VALID_SPEED_POLICIES: ReadonlyArray<SpeedPolicy> = [
  "preserve",
  "zero",
  "curve",
];
const VALID_INTERPOLATION_MODES: ReadonlyArray<InterpolationMode> = [
  "linear",
  "bezier",
  "hold",
  "autoBezier",
];
const VALID_PRESET_CATEGORIES: ReadonlyArray<PresetCategory> = [
  "basic",
  "expressive",
  "utility",
];

export function isValidInfluence(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_INFLUENCE &&
    value <= MAX_INFLUENCE
  );
}

export function isValidHandleY(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_HANDLE_Y &&
    value <= MAX_HANDLE_Y
  );
}

/**
 * Converts a normalized 2D handle Y coordinate into a slope factor relative
 * to a keyframe segment's average speed (Δv / Δt).
 *
 *   out: slope = outY / (outInfluence / 100)
 *   in:  slope = (1 - inY) / (inInfluence / 100)
 */
export function handleYToSlopeFactor(
  handleY: number,
  influence: number,
  side: "in" | "out",
): number {
  if (!isValidHandleY(handleY)) {
    throw new RangeError(
      `Handle Y must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y}.`,
    );
  }
  if (!isValidInfluence(influence)) {
    throw new RangeError(
      `Influence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  const ratio = influence / 100;
  return side === "out" ? handleY / ratio : (1 - handleY) / ratio;
}

/**
 * Inverse of handleYToSlopeFactor. Converts a segment-relative slope factor
 * back into a normalized 2D handle Y coordinate.
 *
 *   out: outY = slopeFactor * (outInfluence / 100)
 *   in:  inY  = 1 - slopeFactor * (inInfluence / 100)
 */
export function slopeFactorToHandleY(
  slopeFactor: number,
  influence: number,
  side: "in" | "out",
): number {
  if (typeof slopeFactor !== "number" || !Number.isFinite(slopeFactor)) {
    throw new RangeError("Slope factor must be a finite number.");
  }
  if (!isValidInfluence(influence)) {
    throw new RangeError(
      `Influence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  const ratio = influence / 100;
  return side === "out" ? slopeFactor * ratio : 1 - slopeFactor * ratio;
}

export function isValidEasingMode(value: unknown): value is EasingMode {
  return (
    typeof value === "string" &&
    (VALID_EASING_MODES as ReadonlyArray<string>).includes(value)
  );
}

export function isValidSpeedPolicy(value: unknown): value is SpeedPolicy {
  return (
    typeof value === "string" &&
    (VALID_SPEED_POLICIES as ReadonlyArray<string>).includes(value)
  );
}

export function isValidInterpolationMode(
  value: unknown,
): value is InterpolationMode {
  return (
    typeof value === "string" &&
    (VALID_INTERPOLATION_MODES as ReadonlyArray<string>).includes(value)
  );
}

export function isValidPresetCategory(value: unknown): value is PresetCategory {
  return (
    typeof value === "string" &&
    (VALID_PRESET_CATEGORIES as ReadonlyArray<string>).includes(value)
  );
}

export function validateEasingPreset(candidate: unknown): ValidationResult {
  const errors: string[] = [];

  if (
    candidate === null ||
    typeof candidate !== "object" ||
    Array.isArray(candidate)
  ) {
    return { valid: false, errors: ["Preset must be a plain object."] };
  }

  const p = candidate as Record<string, unknown>;

  if (typeof p.id !== "string" || p.id.trim().length === 0) {
    errors.push("Preset id must be a non-empty string.");
  }
  if (typeof p.name !== "string" || p.name.trim().length === 0) {
    errors.push("Preset name must be a non-empty string.");
  }
  if (!isValidPresetCategory(p.category)) {
    errors.push("Preset category must be one of: basic, expressive, utility.");
  }
  if (!isValidInfluence(p.inInfluence)) {
    errors.push(
      `Preset inInfluence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  if (!isValidInfluence(p.outInfluence)) {
    errors.push(
      `Preset outInfluence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  if (!isValidEasingMode(p.mode)) {
    errors.push("Preset mode must be one of: in, out, inOut.");
  }
  if (!isValidSpeedPolicy(p.speedPolicy)) {
    errors.push("Preset speedPolicy must be one of: preserve, zero, curve.");
  }
  if (p.speedPolicy === "curve") {
    if (!isValidHandleY(p.outY)) {
      errors.push(
        `Preset outY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y} when speedPolicy is "curve".`,
      );
    }
    if (!isValidHandleY(p.inY)) {
      errors.push(
        `Preset inY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y} when speedPolicy is "curve".`,
      );
    }
  } else {
    if (p.outY !== undefined && !isValidHandleY(p.outY)) {
      errors.push(
        `Preset outY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y}.`,
      );
    }
    if (p.inY !== undefined && !isValidHandleY(p.inY)) {
      errors.push(
        `Preset inY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y}.`,
      );
    }
  }
  if (
    p.interpolation !== undefined &&
    !isValidInterpolationMode(p.interpolation)
  ) {
    errors.push(
      "Preset interpolation must be one of: linear, bezier, hold, autoBezier.",
    );
  }

  return { valid: errors.length === 0, errors };
}

export function validateApplyEasingRequest(
  candidate: unknown,
): ValidationResult {
  const errors: string[] = [];

  if (
    candidate === null ||
    typeof candidate !== "object" ||
    Array.isArray(candidate)
  ) {
    return { valid: false, errors: ["ApplyEasingRequest must be an object."] };
  }

  const req = candidate as Record<string, unknown>;

  if (!isValidEasingMode(req.mode)) {
    errors.push("mode must be one of: in, out, inOut.");
  }
  if (!isValidInfluence(req.inInfluence)) {
    errors.push(
      `inInfluence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  if (!isValidInfluence(req.outInfluence)) {
    errors.push(
      `outInfluence must be a finite number between ${MIN_INFLUENCE} and ${MAX_INFLUENCE}.`,
    );
  }
  if (!isValidSpeedPolicy(req.speedPolicy)) {
    errors.push("speedPolicy must be one of: preserve, zero, curve.");
  }
  if (req.speedPolicy === "curve") {
    if (!isValidHandleY(req.outY)) {
      errors.push(
        `outY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y} when speedPolicy is "curve".`,
      );
    }
    if (!isValidHandleY(req.inY)) {
      errors.push(
        `inY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y} when speedPolicy is "curve".`,
      );
    }
  } else {
    if (req.outY !== undefined && !isValidHandleY(req.outY)) {
      errors.push(
        `outY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y}.`,
      );
    }
    if (req.inY !== undefined && !isValidHandleY(req.inY)) {
      errors.push(
        `inY must be a finite number between ${MIN_HANDLE_Y} and ${MAX_HANDLE_Y}.`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}
