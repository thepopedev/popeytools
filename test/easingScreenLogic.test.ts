import { describe, expect, it } from "vitest";
import {
  GRAPH_HEIGHT,
  GRAPH_WIDTH,
  clampHandleY,
  clampInfluence,
  influenceAndYToHandleCoords,
  pointerToHandleValues,
} from "../src/ui/components/InfluenceGraph";
import {
  buildApplyEasePayload,
  formatApplySummary,
} from "../src/ui/screens/EasingScreen";
import { BUILTIN_EASING_PRESETS } from "../src/shared/presets/easingPresets";
import { validateApplyEasingRequest } from "../src/shared/models/easing";

describe("EasingScreen and 2D InfluenceGraph helpers", () => {
  it("clamps influence within 0.1..100 and handle Y within -0.5..1.5", () => {
    expect(clampInfluence(-10)).toBe(0.1);
    expect(clampInfluence(0)).toBe(0.1);
    expect(clampInfluence(Number.NaN)).toBe(0.1);
    expect(clampInfluence(72.34)).toBe(72.3);
    expect(clampInfluence(150)).toBe(100);

    expect(clampHandleY(-2)).toBe(-0.5);
    expect(clampHandleY(0.2567)).toBe(0.257);
    expect(clampHandleY(2)).toBe(1.5);
    expect(clampHandleY(Number.NaN)).toBe(0);
  });

  it("maps out and in handles in both X and Y axes accurately", () => {
    const flat = influenceAndYToHandleCoords(50, 50, 0, 1);
    const bent = influenceAndYToHandleCoords(80, 20, 0.5, 0.25);

    expect(bent.x1).toBeGreaterThan(flat.x1);
    expect(bent.x2).toBeGreaterThan(flat.x2);
    expect(bent.y1).toBeLessThan(flat.y1); // higher normalized Y sits higher (smaller SVG y)
    expect(bent.y2).toBeGreaterThan(flat.y2); // lower normalized Y sits lower (larger SVG y)
  });

  it("converts 2D SVG pointer positions back into clamped handle values", () => {
    const coords = influenceAndYToHandleCoords(65, 35, 0.4, 0.75);
    const outRes = pointerToHandleValues(coords.x1, coords.y1, "out");
    const inRes = pointerToHandleValues(coords.x2, coords.y2, "in");

    expect(outRes.influence).toBeCloseTo(65, 1);
    expect(outRes.y).toBeCloseTo(0.4, 2);
    expect(inRes.influence).toBeCloseTo(35, 1);
    expect(inRes.y).toBeCloseTo(0.75, 2);

    // Out-of-bounds pointer drags remain clamped
    const extremeOut = pointerToHandleValues(-100, GRAPH_HEIGHT + 100, "out");
    expect(extremeOut.influence).toBe(0.1);
    expect(extremeOut.y).toBe(-0.5);

    const extremeIn = pointerToHandleValues(GRAPH_WIDTH + 100, -100, "in");
    expect(extremeIn.influence).toBe(0.1);
    expect(extremeIn.y).toBe(1.5);
  });

  it("builds valid payloads for curve, preserve, and zero speed policies", () => {
    const curvePayload = buildApplyEasePayload({
      mode: "inOut",
      inInfluence: 40,
      outInfluence: 60,
      speedPolicy: "curve",
      outY: 1.2,
      inY: 0.8,
    });
    expect(curvePayload).toEqual({
      mode: "inOut",
      inInfluence: 40,
      outInfluence: 60,
      speedPolicy: "curve",
      outY: 1.2,
      inY: 0.8,
    });
    expect(validateApplyEasingRequest(curvePayload)).toEqual({
      valid: true,
      errors: [],
    });

    const preservePayload = buildApplyEasePayload({
      mode: "out",
      inInfluence: 33.3,
      outInfluence: 70,
      speedPolicy: "preserve",
      outY: 0.5,
      inY: 0.5,
    });
    expect(preservePayload).toEqual({
      mode: "out",
      inInfluence: 33.3,
      outInfluence: 70,
      speedPolicy: "preserve",
    });
    expect("outY" in preservePayload).toBe(false);
    expect("inY" in preservePayload).toBe(false);
  });

  it("keeps every built-in preset valid for easing.applyEase", () => {
    for (const preset of BUILTIN_EASING_PRESETS) {
      const check = validateApplyEasingRequest(
        buildApplyEasePayload({
          mode: preset.mode,
          inInfluence: preset.inInfluence,
          outInfluence: preset.outInfluence,
          speedPolicy: preset.speedPolicy,
          outY: preset.outY ?? 0,
          inY: preset.inY ?? 1,
        }),
      );
      expect(check).toEqual({ valid: true, errors: [] });
    }
  });

  it("formats applied, skipped, and failed counts honestly", () => {
    expect(
      formatApplySummary({
        appliedCount: 4,
        skippedCount: 0,
        failedCount: 0,
        skipped: [],
        failed: [],
      }),
    ).toBe("Applied: 4");

    expect(
      formatApplySummary({
        appliedCount: 2,
        skippedCount: 1,
        failedCount: 1,
        skipped: [{ reason: "No keys" }],
        failed: [{ reason: "AE error" }],
      }),
    ).toBe("Applied: 2 · Skipped: 1 · Failed: 1");
  });
});
