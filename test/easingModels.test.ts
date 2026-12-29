import { describe, expect, it } from "vitest";
import {
  MAX_HANDLE_Y,
  MAX_INFLUENCE,
  MIN_HANDLE_Y,
  MIN_INFLUENCE,
  handleYToSlopeFactor,
  isValidEasingMode,
  isValidHandleY,
  isValidInfluence,
  isValidInterpolationMode,
  isValidSpeedPolicy,
  slopeFactorToHandleY,
  validateApplyEasingRequest,
  validateEasingPreset,
} from "../src/shared/models/easing";
import { BUILTIN_EASING_PRESETS } from "../src/shared/presets/easingPresets";

describe("easing models and validation helpers", () => {
  it("accepts valid influence values within 0.1..100", () => {
    expect(isValidInfluence(MIN_INFLUENCE)).toBe(true);
    expect(isValidInfluence(33.33)).toBe(true);
    expect(isValidInfluence(75)).toBe(true);
    expect(isValidInfluence(MAX_INFLUENCE)).toBe(true);
  });

  it("rejects out-of-range, non-finite, and non-numeric influence values", () => {
    expect(isValidInfluence(0)).toBe(false);
    expect(isValidInfluence(0.09)).toBe(false);
    expect(isValidInfluence(100.01)).toBe(false);
    expect(isValidInfluence(-20)).toBe(false);
    expect(isValidInfluence(Number.NaN)).toBe(false);
    expect(isValidInfluence(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidInfluence(Number.NEGATIVE_INFINITY)).toBe(false);
    expect(isValidInfluence(undefined)).toBe(false);
    expect(isValidInfluence(null)).toBe(false);
    expect(isValidInfluence("50")).toBe(false);
  });

  it("validates easing modes, speed policies, and interpolation modes strictly", () => {
    expect(isValidEasingMode("in")).toBe(true);
    expect(isValidEasingMode("out")).toBe(true);
    expect(isValidEasingMode("inOut")).toBe(true);
    expect(isValidEasingMode("both")).toBe(false);
    expect(isValidEasingMode(undefined)).toBe(false);

    expect(isValidSpeedPolicy("preserve")).toBe(true);
    expect(isValidSpeedPolicy("zero")).toBe(true);
    expect(isValidSpeedPolicy("curve")).toBe(true);
    expect(isValidSpeedPolicy("auto")).toBe(false);

    expect(isValidInterpolationMode("linear")).toBe(true);
    expect(isValidInterpolationMode("bezier")).toBe(true);
    expect(isValidInterpolationMode("hold")).toBe(true);
    expect(isValidInterpolationMode("autoBezier")).toBe(true);
    expect(isValidInterpolationMode("AUTO_BEZIER")).toBe(false);
  });

  it("ensures all built-in presets are valid, complete, unique, and JSON-serializable", () => {
    const ids = new Set<string>();
    expect(BUILTIN_EASING_PRESETS.length).toBeGreaterThanOrEqual(8);

    for (const preset of BUILTIN_EASING_PRESETS) {
      expect(validateEasingPreset(preset)).toEqual({ valid: true, errors: [] });
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);

      const roundTripped = JSON.parse(JSON.stringify(preset)) as unknown;
      expect(validateEasingPreset(roundTripped).valid).toBe(true);
    }

    expect(ids.has("linear")).toBe(true);
    expect(ids.has("ease-in")).toBe(true);
    expect(ids.has("ease-out")).toBe(true);
    expect(ids.has("ease-in-out")).toBe(true);
    expect(ids.has("smooth")).toBe(true);
    expect(ids.has("snappy")).toBe(true);
    expect(ids.has("strong")).toBe(true);
    expect(ids.has("gentle")).toBe(true);
  });

  it("uses explicit speedPolicy values across built-in presets", () => {
    const byId = new Map(BUILTIN_EASING_PRESETS.map((p) => [p.id, p]));
    expect(byId.get("linear")?.interpolation).toBe("linear");
    expect(byId.get("linear")?.speedPolicy).toBe("preserve");
    expect(byId.get("smooth")?.speedPolicy).toBe("preserve");
    expect(byId.get("gentle")?.speedPolicy).toBe("preserve");
    expect(byId.get("ease-in")?.speedPolicy).toBe("zero");
    expect(byId.get("ease-out")?.speedPolicy).toBe("zero");
    expect(byId.get("ease-in-out")?.speedPolicy).toBe("zero");
    expect(byId.get("snappy")?.speedPolicy).toBe("zero");
    expect(byId.get("strong")?.speedPolicy).toBe("zero");
  });

  it("rejects invalid preset and request definitions", () => {
    expect(validateEasingPreset(null).valid).toBe(false);
    expect(validateEasingPreset([]).valid).toBe(false);
    expect(
      validateEasingPreset({
        id: "",
        name: "",
        category: "unknown",
        inInfluence: 0,
        outInfluence: Number.NaN,
        mode: "invalid",
        speedPolicy: "bad",
        interpolation: "AUTO_BEZIER",
      }).errors.length,
    ).toBe(8);

    expect(
      validateApplyEasingRequest({
        mode: "inOut",
        inInfluence: 70,
        outInfluence: 70,
        speedPolicy: "preserve",
      }),
    ).toEqual({ valid: true, errors: [] });

    expect(
      validateApplyEasingRequest({
        mode: "inOut",
        inInfluence: 120,
        outInfluence: 0,
        speedPolicy: "zero",
      }).valid,
    ).toBe(false);
  });

  it("validates 2D handle Y coordinates and requires them for curve policy", () => {
    expect(isValidHandleY(MIN_HANDLE_Y)).toBe(true);
    expect(isValidHandleY(0)).toBe(true);
    expect(isValidHandleY(1)).toBe(true);
    expect(isValidHandleY(MAX_HANDLE_Y)).toBe(true);
    expect(isValidHandleY(-0.51)).toBe(false);
    expect(isValidHandleY(1.51)).toBe(false);
    expect(isValidHandleY(Number.NaN)).toBe(false);
    expect(isValidHandleY(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidHandleY(undefined)).toBe(false);

    expect(
      validateApplyEasingRequest({
        mode: "inOut",
        inInfluence: 70,
        outInfluence: 70,
        speedPolicy: "curve",
      }).valid,
    ).toBe(false);

    expect(
      validateApplyEasingRequest({
        mode: "inOut",
        inInfluence: 70,
        outInfluence: 70,
        speedPolicy: "curve",
        outY: 0.2,
        inY: 0.85,
      }),
    ).toEqual({ valid: true, errors: [] });
  });

  it("converts between normalized handle Y and slope factor reversibly", () => {
    // Linear diagonal produces slope factor 1 for both sides
    expect(handleYToSlopeFactor(0.4, 40, "out")).toBeCloseTo(1, 10);
    expect(handleYToSlopeFactor(0.6, 40, "in")).toBeCloseTo(1, 10);

    // Flat outgoing/incoming handles produce slope factor 0
    expect(handleYToSlopeFactor(0, 70, "out")).toBeCloseTo(0, 10);
    expect(handleYToSlopeFactor(1, 70, "in")).toBeCloseTo(0, 10);

    // Negative and overshooting slopes
    expect(handleYToSlopeFactor(-0.25, 50, "out")).toBeCloseTo(-0.5, 10);
    expect(handleYToSlopeFactor(1.25, 50, "in")).toBeCloseTo(-0.5, 10);
    expect(handleYToSlopeFactor(1.2, 40, "out")).toBeCloseTo(3, 10);
    expect(handleYToSlopeFactor(-0.2, 40, "in")).toBeCloseTo(3, 10);

    // Minimum influence (0.1%)
    expect(handleYToSlopeFactor(0.001, MIN_INFLUENCE, "out")).toBeCloseTo(1, 10);
    expect(handleYToSlopeFactor(0.999, MIN_INFLUENCE, "in")).toBeCloseTo(1, 10);

    // Reversibility across both sides
    for (const [y, inf, side] of [
      [0.2, 65, "out"],
      [0.82, 55, "in"],
      [-0.3, 40, "out"],
      [1.3, 40, "in"],
      [0, MIN_INFLUENCE, "out"],
      [1, MIN_INFLUENCE, "in"],
    ] as const) {
      const slope = handleYToSlopeFactor(y, inf, side);
      expect(slopeFactorToHandleY(slope, inf, side)).toBeCloseTo(y, 10);
    }

    // Invalid and non-finite inputs throw
    expect(() => handleYToSlopeFactor(Number.NaN, 50, "out")).toThrow();
    expect(() => handleYToSlopeFactor(2, 50, "out")).toThrow();
    expect(() => handleYToSlopeFactor(0.5, 0, "out")).toThrow();
    expect(() => slopeFactorToHandleY(Number.POSITIVE_INFINITY, 50, "in")).toThrow();
    expect(() => slopeFactorToHandleY(1, -5, "in")).toThrow();
  });
});
