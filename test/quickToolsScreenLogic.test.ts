import { describe, expect, it } from "vitest";
import { QUICK_TOOL_CATALOG } from "../src/shared/models/quickTools";
import {
  buildQuickToolCall,
  formatQuickToolSummary,
  parsePositiveStepInput,
} from "../src/ui/screens/QuickToolsScreen";

describe("QuickToolsScreen helpers", () => {
  it("preserves exact 4x3 tool catalog order and labels", () => {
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

  it("maps all 12 tools to exact host commands and payloads", () => {
    const calls = QUICK_TOOL_CATALOG.map((t) => [t.shortLabel, buildQuickToolCall(t)]);
    expect(calls).toEqual([
      ["NUL", { command: "quickTools.createLayer", payload: { kind: "null" } }],
      ["ADJ", { command: "quickTools.createLayer", payload: { kind: "adjustment" } }],
      ["SOL", { command: "quickTools.createLayer", payload: { kind: "solid" } }],
      ["CMP", { command: "quickTools.createComp", payload: { matchActiveComp: true } }],
      ["CAM", { command: "quickTools.createLayer", payload: { kind: "camera" } }],
      ["SHA", { command: "quickTools.createLayer", payload: { kind: "shape" } }],
      ["MIR", { command: "quickTools.mirror" }],
      ["FRZ", { command: "quickTools.freezeFrame" }],
      ["DSH", { command: "quickTools.applyEffect", payload: { effect: "dropShadow" } }],
      ["CUR", { command: "quickTools.applyEffect", payload: { effect: "curves" } }],
      ["FILL", { command: "quickTools.applyEffect", payload: { effect: "fill" } }],
      ["BLUR", { command: "quickTools.applyEffect", payload: { effect: "blur" } }],
    ]);
  });

  it("parses positive integer step inputs strictly", () => {
    expect(parsePositiveStepInput("1", 3)).toBe(1);
    expect(parsePositiveStepInput("12", 1)).toBe(12);
    expect(parsePositiveStepInput(" 5 ", 1)).toBe(5);
    expect(parsePositiveStepInput("0", 4)).toBe(4);
    expect(parsePositiveStepInput("-2", 4)).toBe(4);
    expect(parsePositiveStepInput("1.5", 4)).toBe(4);
    expect(parsePositiveStepInput("abc", 4)).toBe(4);
    expect(parsePositiveStepInput("", 4)).toBe(4);
  });

  it("formats applied, skipped, failed, and createdName summaries honestly", () => {
    expect(
      formatQuickToolSummary("Null Layer", {
        appliedCount: 1,
        skippedCount: 0,
        failedCount: 0,
        skipped: [],
        failed: [],
        createdName: "Null 1",
      }),
    ).toBe("Null Layer (Null 1) — Applied: 1");

    expect(
      formatQuickToolSummary("Mirror", {
        appliedCount: 1,
        skippedCount: 2,
        failedCount: 1,
        skipped: [],
        failed: [],
      }),
    ).toBe("Mirror — Applied: 1 · Skipped: 2 · Failed: 1");
  });
});
