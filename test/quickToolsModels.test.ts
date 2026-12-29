import { describe, expect, it } from "vitest";
import {
  DEFAULT_STEP_VALUE,
  QUICK_TOOL_CATALOG,
  isValidQuickEffectId,
  isValidQuickLayerKind,
  isValidQuickToolId,
  isValidStepValue,
} from "../src/shared/models/quickTools";

describe("quickTools shared models and catalog", () => {
  it("defines exactly 12 tools in the approved 4x3 order and labels", () => {
    expect(QUICK_TOOL_CATALOG).toHaveLength(12);
    expect(QUICK_TOOL_CATALOG.map((t) => t.shortLabel)).toEqual([
      "NUL",
      "ADJ",
      "SOL",
      "CMP",
      "CAM",
      "SHA",
      "MIR",
      "FRZ",
      "DSH",
      "CUR",
      "FILL",
      "BLUR",
    ]);
  });

  it("has unique IDs, unique labels, and JSON-serializable entries", () => {
    const ids = new Set<string>();
    const labels = new Set<string>();

    for (const tool of QUICK_TOOL_CATALOG) {
      expect(ids.has(tool.id)).toBe(false);
      expect(labels.has(tool.shortLabel)).toBe(false);
      ids.add(tool.id);
      labels.add(tool.shortLabel);
      expect(JSON.parse(JSON.stringify(tool))).toEqual(tool);
      expect(isValidQuickToolId(tool.id)).toBe(true);
    }
  });

  it("does not leak authoritative After Effects matchNames into the shared catalog", () => {
    const serialized = JSON.stringify(QUICK_TOOL_CATALOG);
    expect(serialized).not.toContain("ADBE");
  });

  it("validates layer kinds, effect IDs, and tool IDs strictly", () => {
    expect(isValidQuickLayerKind("null")).toBe(true);
    expect(isValidQuickLayerKind("adjustment")).toBe(true);
    expect(isValidQuickLayerKind("solid")).toBe(true);
    expect(isValidQuickLayerKind("camera")).toBe(true);
    expect(isValidQuickLayerKind("shape")).toBe(true);
    expect(isValidQuickLayerKind("comp")).toBe(false);
    expect(isValidQuickLayerKind("ADBE Drop Shadow")).toBe(false);

    expect(isValidQuickEffectId("dropShadow")).toBe(true);
    expect(isValidQuickEffectId("curves")).toBe(true);
    expect(isValidQuickEffectId("fill")).toBe(true);
    expect(isValidQuickEffectId("blur")).toBe(true);
    expect(isValidQuickEffectId("ADBE Fill")).toBe(false);
    expect(isValidQuickEffectId("")).toBe(false);

    expect(isValidQuickToolId("mirror")).toBe(true);
    expect(isValidQuickToolId("freezeFrame")).toBe(true);
    expect(isValidQuickToolId("unknown")).toBe(false);
    expect(isValidQuickToolId(undefined)).toBe(false);
  });

  it("validates step values as positive integers with default 1", () => {
    expect(DEFAULT_STEP_VALUE).toBe(1);
    expect(isValidStepValue(1)).toBe(true);
    expect(isValidStepValue(5)).toBe(true);
    expect(isValidStepValue(24)).toBe(true);
    expect(isValidStepValue(0)).toBe(false);
    expect(isValidStepValue(-1)).toBe(false);
    expect(isValidStepValue(1.5)).toBe(false);
    expect(isValidStepValue(Number.NaN)).toBe(false);
    expect(isValidStepValue(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidStepValue("2")).toBe(false);
    expect(isValidStepValue(undefined)).toBe(false);
  });
});
