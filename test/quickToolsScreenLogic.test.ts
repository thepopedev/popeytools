import { describe, expect, it } from "vitest";
import { QUICK_TOOL_CATALOG } from "../src/shared/models/quickTools";
import {
  buildQuickAlignCall,
  buildQuickToolCall,
  formatQuickToolSummary,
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

  it("maps all five alignment modes to quickTools.align payloads", () => {
    expect(buildQuickAlignCall("left")).toEqual({
      command: "quickTools.align",
      payload: { mode: "left" },
    });
    expect(buildQuickAlignCall("centerH")).toEqual({
      command: "quickTools.align",
      payload: { mode: "centerH" },
    });
    expect(buildQuickAlignCall("centerV")).toEqual({
      command: "quickTools.align",
      payload: { mode: "centerV" },
    });
    expect(buildQuickAlignCall("right")).toEqual({
      command: "quickTools.align",
      payload: { mode: "right" },
    });
    expect(buildQuickAlignCall("distributeH")).toEqual({
      command: "quickTools.align",
      payload: { mode: "distributeH" },
    });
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
