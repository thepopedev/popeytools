import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const PROJECT_ROOT = path.resolve(__dirname, "..");

const HOST_FILES = [
  "src/host/lib/json2.js",
  "src/host/core/polyfills.js",
  "src/host/core/response.js",
  "src/host/core/context.js",
  "src/host/core/dispatcher.js",
  "src/host/core/easing.js",
  "src/host/commands/system.js",
  "src/host/commands/diagnostics.js",
  "src/host/commands/context.js",
  "src/host/commands/easing.js",
  "src/host/entry.js",
];

const PropertyType = {
  PROPERTY: 6212,
  INDEXED_GROUP: 6213,
  NAMED_GROUP: 6214,
};

const PropertyValueType = {
  OneD: 6417,
  TwoD: 6416,
  TwoD_SPATIAL: 6415,
  ThreeD: 6414,
  ThreeD_SPATIAL: 6413,
  COLOR: 6418,
  TEXT_DOCUMENT: 6424,
};

const KeyframeInterpolationType = {
  LINEAR: 6612,
  BEZIER: 6613,
  HOLD: 6614,
};

interface EaseSummary {
  speed: number;
  influence: number;
}

interface InspectedKey {
  keyIndex: number;
  inInterpolation: string;
  outInterpolation: string;
  inEase: EaseSummary[];
  outEase: EaseSummary[];
}

interface InspectedProperty {
  layerIndex: number;
  layerName: string;
  propertyName: string;
  valueType?: string;
  selectedKeyCount: number;
  editable: boolean;
  skipReason?: string;
  dimension?: number;
  selectedKeys: InspectedKey[];
}

interface SelectionSummary {
  compName: string | null;
  selectedPropertyCount: number;
  editablePropertyCount: number;
  skippedPropertyCount: number;
  selectedKeyframeCount: number;
  editableKeyframeCount: number;
  truncated: boolean;
  properties: InspectedProperty[];
}

function createSandbox(comp: unknown, undoLog: string[] = []) {
  class CompItem {}
  class KeyframeEase {
    public speed: number;
    public influence: number;
    constructor(speed: number, influence: number) {
      this.speed = speed;
      this.influence = influence;
    }
  }
  const activeItem = comp ? Object.assign(new CompItem(), comp) : null;
  const sandbox: Record<string, unknown> = {
    $: { global: {}, version: "4.5.6", engineName: "main" },
    CompItem,
    KeyframeEase,
    PropertyType,
    PropertyValueType,
    KeyframeInterpolationType,
    app: {
      appName: "Adobe After Effects",
      version: "27.0.1x1",
      project: { activeItem },
      beginUndoGroup: (name: string) => undoLog.push(`begin:${name}`),
      endUndoGroup: () => undoLog.push("end"),
    },
    Number,
    String,
    Boolean,
    Object,
    Array,
    Error,
    RegExp,
    isFinite,
    parseInt,
  };
  vm.createContext(sandbox);
  for (const rel of HOST_FILES) {
    const code = fs.readFileSync(path.resolve(PROJECT_ROOT, rel), "utf8");
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox as {
    $: {
      global: {
        MotionSuite_dispatch: (raw: string) => string;
      };
    };
  };
}

function getSelection(comp: unknown): { id: string; ok: boolean; data: SelectionSummary } {
  const ctx = createSandbox(comp);
  const raw = ctx.$.global.MotionSuite_dispatch(
    JSON.stringify({ id: "ease-1", command: "easing.getSelection" }),
  );
  return JSON.parse(raw) as { id: string; ok: boolean; data: SelectionSummary };
}

function makeLayer(index: number, name: string) {
  return { index, name, containingComp: {} };
}

function makeProperty(overrides: Record<string, unknown> = {}) {
  const layer = makeLayer(1, "Layer 1");
  return {
    propertyType: PropertyType.PROPERTY,
    name: "Opacity",
    matchName: "ADBE Opacity",
    propertyValueType: PropertyValueType.OneD,
    canVaryOverTime: true,
    isTimeVarying: true,
    numKeys: 2,
    selectedKeys: [1, 2],
    parentProperty: layer,
    keyInInterpolationType: () => KeyframeInterpolationType.BEZIER,
    keyOutInterpolationType: () => KeyframeInterpolationType.BEZIER,
    keyInTemporalEase: () => [{ speed: 0, influence: 33.33 }],
    keyOutTemporalEase: () => [{ speed: 0, influence: 33.33 }],
    keyTemporalAutoBezier: () => false,
    keyTemporalContinuous: () => true,
    ...overrides,
  };
}

describe("host easing.getSelection", () => {
  it("handles no active composition", () => {
    const res = getSelection(null);
    expect(res.ok).toBe(true);
    expect(res.id).toBe("ease-1");
    expect(res.data.compName).toBeNull();
    expect(res.data.selectedPropertyCount).toBe(0);
    expect(res.data.properties).toEqual([]);
  });

  it("handles no selected properties", () => {
    const res = getSelection({ name: "Main Comp", selectedProperties: [] });
    expect(res.ok).toBe(true);
    expect(res.data.compName).toBe("Main Comp");
    expect(res.data.selectedPropertyCount).toBe(0);
  });

  it("excludes PropertyGroup containers cleanly", () => {
    const group = {
      propertyType: PropertyType.NAMED_GROUP,
      name: "Transform",
      matchName: "ADBE Transform Group",
    };
    const res = getSelection({ name: "Comp", selectedProperties: [group] });
    expect(res.data.editablePropertyCount).toBe(0);
    expect(res.data.skippedPropertyCount).toBe(1);
    expect(res.data.properties[0].skipReason).toContain("PropertyGroup");
  });

  it("inspects eligible 1D, 3D multidimensional, and spatial properties", () => {
    const opacity = makeProperty();
    const scale = makeProperty({
      name: "Scale",
      matchName: "ADBE Scale",
      propertyValueType: PropertyValueType.ThreeD,
      selectedKeys: [1],
      keyInTemporalEase: () => [
        { speed: 10, influence: 50 },
        { speed: 20, influence: 60 },
        { speed: 0, influence: 33.33 },
      ],
      keyOutTemporalEase: () => [
        { speed: 15, influence: 55 },
        { speed: 25, influence: 65 },
        { speed: 0, influence: 33.33 },
      ],
    });
    const position = makeProperty({
      name: "Position",
      matchName: "ADBE Position",
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      selectedKeys: [2],
      keyInTemporalEase: () => [{ speed: 120, influence: 70 }],
      keyOutTemporalEase: () => [{ speed: 0, influence: 33.33 }],
    });

    const res = getSelection({
      name: "Comp",
      selectedProperties: [opacity, scale, position],
    });

    expect(res.ok).toBe(true);
    expect(res.data.editablePropertyCount).toBe(3);
    expect(res.data.editableKeyframeCount).toBe(4);
    expect(res.data.properties[0].dimension).toBe(1);
    expect(res.data.properties[1].dimension).toBe(3);
    expect(res.data.properties[1].valueType).toBe("ThreeD");
    expect(res.data.properties[2].dimension).toBe(1);
    expect(res.data.properties[2].valueType).toBe("TwoD_SPATIAL");
    expect(res.data.properties[2].selectedKeys[0].inEase[0].speed).toBe(120);
  });

  it("skips unsupported properties or unreadable ease arrays without breaking others", () => {
    const noEase = makeProperty({
      name: "Source Text",
      propertyValueType: PropertyValueType.TEXT_DOCUMENT,
      keyInTemporalEase: () => {
        throw new Error("Temporal ease unavailable");
      },
    });
    const throwingProp = makeProperty({ name: "Broken" });
    Object.defineProperty(throwingProp, "canVaryOverTime", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    const valid = makeProperty({ name: "Rotation", selectedKeys: [1] });

    const res = getSelection({
      name: "Comp",
      selectedProperties: [noEase, throwingProp, valid],
    });

    expect(res.ok).toBe(true);
    expect(res.data.selectedPropertyCount).toBe(3);
    expect(res.data.editablePropertyCount).toBe(1);
    expect(res.data.skippedPropertyCount).toBe(2);
    expect(res.data.properties[0].editable).toBe(false);
    expect(res.data.properties[0].skipReason).toContain("missing or unreadable");
    expect(res.data.properties[1].editable).toBe(false);
    expect(res.data.properties[2].editable).toBe(true);
    expect(res.data.properties[2].propertyName).toBe("Rotation");
  });
});

interface ApplyResult {
  appliedCount: number;
  skippedCount: number;
  failedCount: number;
  skipped: Array<{ propertyName?: string; keyIndex?: number; reason: string }>;
  failed: Array<{ propertyName?: string; keyIndex?: number; reason: string }>;
}

function invokeCommand<T>(
  comp: unknown,
  command: string,
  payload: unknown,
  undoLog: string[] = [],
): { id: string; ok: boolean; data?: T; error?: { code: string; message: string } } {
  const ctx = createSandbox(comp, undoLog);
  const raw = ctx.$.global.MotionSuite_dispatch(
    JSON.stringify({ id: "mut-1", command, payload }),
  );
  return JSON.parse(raw) as {
    id: string;
    ok: boolean;
    data?: T;
    error?: { code: string; message: string };
  };
}

describe("host easing.applyEase and easing.applyInterpolation", () => {
  it("preserves per-dimension speed and disables Auto Bezier on 3D Scale", () => {
    const calls: string[] = [];
    const undoLog: string[] = [];
    let appliedIn: EaseSummary[] = [];
    let appliedOut: EaseSummary[] = [];

    const scale = makeProperty({
      name: "Scale",
      propertyValueType: PropertyValueType.ThreeD,
      selectedKeys: [1],
      keyInTemporalEase: () => [
        { speed: 11, influence: 33.33 },
        { speed: 22, influence: 33.33 },
        { speed: 33, influence: 33.33 },
      ],
      keyOutTemporalEase: () => [
        { speed: 44, influence: 33.33 },
        { speed: 55, influence: 33.33 },
        { speed: 66, influence: 33.33 },
      ],
      setTemporalAutoBezierAtKey: (_k: number, flag: boolean) => calls.push(`auto:${flag}`),
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[], outE: EaseSummary[]) => {
        calls.push("ease");
        appliedIn = inE;
        appliedOut = outE;
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [scale] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 75, outInfluence: 65, speedPolicy: "preserve" },
      undoLog,
    );

    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(1);
    expect(calls).toEqual(["auto:false", "ease"]);
    expect(undoLog).toEqual(["begin:Motion Suite: Apply Easing", "end"]);
    expect(appliedIn.map((e) => e.speed)).toEqual([11, 22, 33]);
    expect(appliedIn.map((e) => e.influence)).toEqual([75, 75, 75]);
    expect(appliedOut.map((e) => e.speed)).toEqual([44, 55, 66]);
    expect(appliedOut.map((e) => e.influence)).toEqual([65, 65, 65]);
  });

  it("zeroes speed only when speedPolicy is explicitly 'zero'", () => {
    let appliedIn: EaseSummary[] = [];
    let appliedOut: EaseSummary[] = [];
    const pos = makeProperty({
      name: "Position",
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      selectedKeys: [2],
      keyInTemporalEase: () => [{ speed: 250, influence: 33.33 }],
      keyOutTemporalEase: () => [{ speed: 120, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedIn = inE;
        appliedOut = outE;
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [pos] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 80, outInfluence: 80, speedPolicy: "zero" },
    );

    expect(res.ok).toBe(true);
    expect(appliedIn).toEqual([{ speed: 0, influence: 80 }]);
    expect(appliedOut).toEqual([{ speed: 0, influence: 80 }]);
  });

  it("applies linear, bezier, hold, and autoBezier interpolation correctly", () => {
    const ops: Array<{ inT: number; outT: number; auto?: boolean }> = [];
    const prop = makeProperty({
      selectedKeys: [1],
      setInterpolationTypeAtKey: (_k: number, inT: number, outT: number) => {
        ops.push({ inT, outT });
      },
      setTemporalAutoBezierAtKey: (_k: number, flag: boolean) => {
        ops[ops.length - 1].auto = flag;
      },
    });

    for (const mode of ["linear", "bezier", "hold", "autoBezier"]) {
      const res = invokeCommand<ApplyResult>(
        { name: "Comp", selectedProperties: [prop] },
        "easing.applyInterpolation",
        { interpolation: mode },
      );
      expect(res.ok).toBe(true);
    }

    expect(ops).toEqual([
      { inT: KeyframeInterpolationType.LINEAR, outT: KeyframeInterpolationType.LINEAR, auto: false },
      { inT: KeyframeInterpolationType.BEZIER, outT: KeyframeInterpolationType.BEZIER, auto: false },
      { inT: KeyframeInterpolationType.HOLD, outT: KeyframeInterpolationType.HOLD, auto: false },
      { inT: KeyframeInterpolationType.BEZIER, outT: KeyframeInterpolationType.BEZIER, auto: true },
    ]);
  });

  it("does not open an undo group when no targets are eligible", () => {
    const undoLog: string[] = [];
    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 70, outInfluence: 70, speedPolicy: "preserve" },
      undoLog,
    );
    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(0);
    expect(res.data?.skippedCount).toBe(1);
    expect(undoLog).toEqual([]);
  });

  it("records partial failures and always closes the undo group", () => {
    const undoLog: string[] = [];
    const failing = makeProperty({
      name: "BadProp",
      selectedKeys: [1],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: () => {
        throw new Error("AE rejected ease");
      },
    });
    const succeeding = makeProperty({
      name: "GoodProp",
      selectedKeys: [1],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: () => undefined,
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [failing, succeeding] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 60, outInfluence: 60, speedPolicy: "preserve" },
      undoLog,
    );

    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(1);
    expect(res.data?.failedCount).toBe(1);
    expect(res.data?.failed[0].propertyName).toBe("BadProp");
    expect(res.data?.failed[0].reason).toContain("AE rejected ease");
    expect(undoLog).toEqual(["begin:Motion Suite: Apply Easing", "end"]);
  });

  it("rejects invalid payloads", () => {
    const res = invokeCommand(
      { name: "Comp", selectedProperties: [] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 200, outInfluence: 50, speedPolicy: "preserve" },
    );
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe("HOST_EXECUTION_ERROR");
  });

  it("preserves per-dimension incoming speed and influence when mode is 'out'", () => {
    let appliedIn: EaseSummary[] = [];
    let appliedOut: EaseSummary[] = [];
    const twoD = makeProperty({
      name: "Size",
      propertyValueType: PropertyValueType.TwoD,
      selectedKeys: [1],
      keyInTemporalEase: () => [
        { speed: 5, influence: 20 },
        { speed: 15, influence: 40 },
      ],
      keyOutTemporalEase: () => [
        { speed: 25, influence: 30 },
        { speed: 35, influence: 50 },
      ],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedIn = inE;
        appliedOut = outE;
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [twoD] },
      "easing.applyEase",
      { mode: "out", inInfluence: 90, outInfluence: 75, speedPolicy: "preserve" },
    );

    expect(res.ok).toBe(true);
    expect(appliedIn).toEqual([
      { speed: 5, influence: 20 },
      { speed: 15, influence: 40 },
    ]);
    expect(appliedOut).toEqual([
      { speed: 25, influence: 75 },
      { speed: 35, influence: 75 },
    ]);
    expect(appliedIn[0]).not.toBe(appliedIn[1]);
    expect(appliedOut[0]).not.toBe(appliedOut[1]);
  });

  it("does not touch spatial tangents or temporal continuity", () => {
    let continuityCalled = false;
    let spatialCalled = false;
    const pos = makeProperty({
      name: "Position",
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      selectedKeys: [1],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: () => undefined,
      setTemporalContinuousAtKey: () => {
        continuityCalled = true;
      },
      setSpatialTangentsAtKey: () => {
        spatialCalled = true;
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [pos] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 65, outInfluence: 65, speedPolicy: "preserve" },
    );

    expect(res.ok).toBe(true);
    expect(continuityCalled).toBe(false);
    expect(spatialCalled).toBe(false);
  });

  it("skips out-of-range selected key indices and unreadable outgoing ease without opening undo", () => {
    const undoLog: string[] = [];
    const badIdx = makeProperty({ name: "BadIdx", numKeys: 2, selectedKeys: [0, 3] });
    const badOut = makeProperty({
      name: "BadOut",
      selectedKeys: [1],
      keyOutTemporalEase: () => {
        throw new Error("out ease unreadable");
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [badIdx, badOut] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 50, outInfluence: 50, speedPolicy: "preserve" },
      undoLog,
    );

    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(0);
    expect(res.data?.skippedCount).toBe(3);
    expect(undoLog).toEqual([]);
  });

  it("rejects applyEase when KeyframeEase constructor is missing", () => {
    class CompItem {}
    const sandbox: Record<string, unknown> = {
      $: { global: {}, version: "4.5.6", engineName: "main" },
      CompItem,
      PropertyType,
      PropertyValueType,
      KeyframeInterpolationType,
      app: { appName: "Adobe After Effects", version: "27.0.1x1", project: { activeItem: new CompItem() } },
      Number,
      String,
      Boolean,
      Object,
      Array,
      Error,
      RegExp,
      isFinite,
      parseInt,
    };
    vm.createContext(sandbox);
    for (const rel of HOST_FILES) {
      vm.runInContext(fs.readFileSync(path.resolve(PROJECT_ROOT, rel), "utf8"), sandbox, { filename: rel });
    }
    const raw = (sandbox as { $: { global: { MotionSuite_dispatch: (s: string) => string } } }).$.global.MotionSuite_dispatch(
      JSON.stringify({
        id: "no-ctor",
        command: "easing.applyEase",
        payload: { mode: "inOut", inInfluence: 50, outInfluence: 50, speedPolicy: "preserve" },
      }),
    );
    const parsed = JSON.parse(raw) as { ok: boolean; error?: { message: string } };
    expect(parsed.ok).toBe(false);
    expect(parsed.error?.message).toContain("KeyframeEase");
  });

  it("rejects applyInterpolation when KeyframeInterpolationType enum is missing", () => {
    class CompItem {}
    const sandbox: Record<string, unknown> = {
      $: { global: {}, version: "4.5.6", engineName: "main" },
      CompItem,
      PropertyType,
      PropertyValueType,
      app: { appName: "Adobe After Effects", version: "27.0.1x1", project: { activeItem: new CompItem() } },
      Number,
      String,
      Boolean,
      Object,
      Array,
      Error,
      RegExp,
      isFinite,
      parseInt,
    };
    vm.createContext(sandbox);
    for (const rel of HOST_FILES) {
      vm.runInContext(fs.readFileSync(path.resolve(PROJECT_ROOT, rel), "utf8"), sandbox, { filename: rel });
    }
    const raw = (sandbox as { $: { global: { MotionSuite_dispatch: (s: string) => string } } }).$.global.MotionSuite_dispatch(
      JSON.stringify({
        id: "no-enum",
        command: "easing.applyInterpolation",
        payload: { interpolation: "linear" },
      }),
    );
    const parsed = JSON.parse(raw) as { ok: boolean; error?: { message: string } };
    expect(parsed.ok).toBe(false);
    expect(parsed.error?.message).toContain("KeyframeInterpolationType");
  });

  it("rejects missing or invalid payload fields cleanly", () => {
    expect(invokeCommand({ name: "Comp", selectedProperties: [] }, "easing.applyEase", null).ok).toBe(false);
    expect(invokeCommand({ name: "Comp", selectedProperties: [] }, "easing.applyEase", { mode: "bad", inInfluence: 50, outInfluence: 50, speedPolicy: "preserve" }).ok).toBe(false);
    expect(invokeCommand({ name: "Comp", selectedProperties: [] }, "easing.applyEase", { mode: "inOut", inInfluence: 50, outInfluence: 50, speedPolicy: "bad" }).ok).toBe(false);
    expect(invokeCommand({ name: "Comp", selectedProperties: [] }, "easing.applyInterpolation", { interpolation: "AUTO_BEZIER" }).ok).toBe(false);
  });

  it("records failure when second target throws after first succeeds and closes undo once", () => {
    const undoLog: string[] = [];
    const okProp = makeProperty({
      name: "FirstOk",
      selectedKeys: [1],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: () => undefined,
    });
    const failProp = makeProperty({
      name: "SecondFail",
      selectedKeys: [1],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: () => {
        throw new Error("second failed");
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [okProp, failProp] },
      "easing.applyEase",
      { mode: "inOut", inInfluence: 50, outInfluence: 50, speedPolicy: "preserve" },
      undoLog,
    );

    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(1);
    expect(res.data?.failedCount).toBe(1);
    expect(res.data?.skippedCount).toBe(0);
    expect(undoLog).toEqual(["begin:Motion Suite: Apply Easing", "end"]);
  });
});

describe("host easing.applyEase curve speed policy", () => {
  it("computes real segment speeds for 1D Opacity and Rotation", () => {
    let appliedIn: EaseSummary[] = [];
    let appliedOut: EaseSummary[] = [];
    const opacity = makeProperty({
      name: "Opacity",
      propertyValueType: PropertyValueType.OneD,
      numKeys: 3,
      selectedKeys: [2],
      keyTime: (k: number) => [0, 0, 2, 4][k],
      keyValue: (k: number) => [0, 0, 100, 0][k],
      keyInTemporalEase: () => [{ speed: 99, influence: 33.33 }],
      keyOutTemporalEase: () => [{ speed: -99, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedIn = inE;
        appliedOut = outE;
      },
    });

    // Linear diagonal: outSlope = 0.5 / 0.5 = 1, inSlope = (1 - 0.5) / 0.5 = 1
    // in segment: (100 - 0) / (2 - 0) = +50
    // out segment: (0 - 100) / (4 - 2) = -50
    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [opacity] },
      "easing.applyEase",
      {
        mode: "inOut",
        inInfluence: 50,
        outInfluence: 50,
        speedPolicy: "curve",
        outY: 0.5,
        inY: 0.5,
      },
    );

    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(1);
    expect(res.data?.skippedCount).toBe(0);
    expect(appliedIn[0].speed).toBeCloseTo(50, 6);
    expect(appliedOut[0].speed).toBeCloseTo(-50, 6);
  });

  it("computes independent dimension speeds for 2D and 3D Scale and preserves zero-delta axis", () => {
    let appliedIn: EaseSummary[] = [];
    let appliedOut: EaseSummary[] = [];
    const scale = makeProperty({
      name: "Scale",
      propertyValueType: PropertyValueType.ThreeD,
      numKeys: 3,
      selectedKeys: [2],
      keyTime: (k: number) => [0, 0, 2, 4][k],
      keyValue: (k: number) =>
        [
          [0, 0, 0],
          [100, 100, 100],
          [200, 150, 100], // delta in: [+100, +50, 0] over 2s -> [+50, +25, preserve]
          [100, 150, 140], // delta out: [-100, 0, +40] over 2s -> [-50, preserve, +20]
        ][k],
      keyInTemporalEase: () => [
        { speed: 1, influence: 33.33 },
        { speed: 2, influence: 33.33 },
        { speed: 77, influence: 33.33 },
      ],
      keyOutTemporalEase: () => [
        { speed: 3, influence: 33.33 },
        { speed: 88, influence: 33.33 },
        { speed: 4, influence: 33.33 },
      ],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedIn = inE;
        appliedOut = outE;
      },
    });

    // Asymmetric slopes:
    // inSlope = (1 - 0.8) / 0.4 = 0.5
    // outSlope = 1.2 / 0.6 = 2.0
    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [scale] },
      "easing.applyEase",
      {
        mode: "inOut",
        inInfluence: 40,
        outInfluence: 60,
        speedPolicy: "curve",
        inY: 0.8,
        outY: 1.2,
      },
    );

    expect(res.ok).toBe(true);
    expect(appliedIn[0].speed).toBeCloseTo(25, 6);
    expect(appliedIn[1].speed).toBeCloseTo(12.5, 6);
    expect(appliedIn[2].speed).toBe(77);
    expect(appliedOut[0].speed).toBeCloseTo(-100, 6);
    expect(appliedOut[1].speed).toBe(88);
    expect(appliedOut[2].speed).toBe(40);
    expect(res.data?.skippedCount).toBe(2);
    expect(appliedIn[0]).not.toBe(appliedIn[1]);
  });

  it("uses Euclidean chord-length approximation for spatial Position without touching tangents", () => {
    let appliedOut: EaseSummary[] = [];
    let spatialTouched = false;
    const pos = makeProperty({
      name: "Position",
      propertyValueType: PropertyValueType.TwoD_SPATIAL,
      numKeys: 2,
      selectedKeys: [1],
      keyTime: (k: number) => [0, 0, 2][k],
      keyValue: (k: number) => [[0, 0], [0, 0], [300, 400]][k], // chord = 500 over 2s -> avg = 250
      keyInTemporalEase: () => [{ speed: 12, influence: 33.33 }],
      keyOutTemporalEase: () => [{ speed: 34, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setSpatialTangentsAtKey: () => {
        spatialTouched = true;
      },
      setTemporalEaseAtKey: (_k: number, _inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedOut = outE;
      },
    });

    // outSlope = 0.25 / 0.5 = 0.5 -> 250 * 0.5 = 125
    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [pos] },
      "easing.applyEase",
      {
        mode: "out",
        inInfluence: 50,
        outInfluence: 50,
        speedPolicy: "curve",
        outY: 0.25,
        inY: 1,
      },
    );

    expect(res.ok).toBe(true);
    expect(appliedOut[0].speed).toBeCloseTo(125, 6);
    expect(appliedOut[0].influence).toBe(50);
    expect(spatialTouched).toBe(false);
  });

  it("preserves existing speed on missing neighbor, zero-delta, and unreadable keyValue", () => {
    let boundaryIn: EaseSummary[] = [];
    let zeroOut: EaseSummary[] = [];
    let badOut: EaseSummary[] = [];

    const firstKey = makeProperty({
      name: "Boundary",
      numKeys: 2,
      selectedKeys: [1],
      keyTime: (k: number) => [0, 0, 1][k],
      keyValue: (k: number) => [0, 0, 100][k],
      keyInTemporalEase: () => [{ speed: 77, influence: 33.33 }],
      keyOutTemporalEase: () => [{ speed: 88, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, inE: EaseSummary[]) => {
        boundaryIn = inE;
      },
    });

    const zeroDelta = makeProperty({
      name: "ZeroDelta",
      numKeys: 2,
      selectedKeys: [1],
      keyTime: (k: number) => [0, 0, 1][k],
      keyValue: (k: number) => [0, 50, 50][k],
      keyOutTemporalEase: () => [{ speed: 66, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, _inE: EaseSummary[], outE: EaseSummary[]) => {
        zeroOut = outE;
      },
    });

    const unreadable = makeProperty({
      name: "Unreadable",
      numKeys: 2,
      selectedKeys: [1],
      keyTime: () => 0,
      keyValue: () => {
        throw new Error("cannot read value");
      },
      keyOutTemporalEase: () => [{ speed: 55, influence: 33.33 }],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, _inE: EaseSummary[], outE: EaseSummary[]) => {
        badOut = outE;
      },
    });

    const res = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [firstKey, zeroDelta, unreadable] },
      "easing.applyEase",
      {
        mode: "inOut",
        inInfluence: 60,
        outInfluence: 60,
        speedPolicy: "curve",
        outY: 0,
        inY: 1,
      },
    );

    expect(res.ok).toBe(true);
    expect(boundaryIn[0].speed).toBe(77);
    expect(zeroOut[0].speed).toBe(66);
    expect(badOut[0].speed).toBe(55);
    expect(res.data?.skippedCount).toBeGreaterThanOrEqual(3);
  });

  it("handles negative slopes and rejects out-of-range handle Y strictly", () => {
    let appliedOut: EaseSummary[] = [];
    const prop = makeProperty({
      name: "Opacity",
      numKeys: 2,
      selectedKeys: [1],
      keyTime: (k: number) => [0, 0, 1][k],
      keyValue: (k: number) => [0, 0, 100][k],
      setTemporalAutoBezierAtKey: () => undefined,
      setTemporalEaseAtKey: (_k: number, _inE: EaseSummary[], outE: EaseSummary[]) => {
        appliedOut = outE;
      },
    });

    // outSlope = -0.5 / 0.5 = -1.0 -> avg 100 * -1 = -100
    const okRes = invokeCommand<ApplyResult>(
      { name: "Comp", selectedProperties: [prop] },
      "easing.applyEase",
      {
        mode: "out",
        inInfluence: 50,
        outInfluence: 50,
        speedPolicy: "curve",
        outY: -0.5,
        inY: 1,
      },
    );
    expect(okRes.ok).toBe(true);
    expect(appliedOut[0].speed).toBeCloseTo(-100, 6);

    const badRes1 = invokeCommand(
      { name: "Comp", selectedProperties: [prop] },
      "easing.applyEase",
      {
        mode: "out",
        inInfluence: 50,
        outInfluence: 50,
        speedPolicy: "curve",
        outY: -0.51,
        inY: 1,
      },
    );
    expect(badRes1.ok).toBe(false);

    const badRes2 = invokeCommand(
      { name: "Comp", selectedProperties: [prop] },
      "easing.applyEase",
      {
        mode: "out",
        inInfluence: 50,
        outInfluence: 50,
        speedPolicy: "curve",
        outY: 1.51,
        inY: 1,
      },
    );
    expect(badRes2.ok).toBe(false);
  });
});
