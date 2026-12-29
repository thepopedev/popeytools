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
  "src/host/core/quickTools.js",
  "src/host/commands/system.js",
  "src/host/commands/diagnostics.js",
  "src/host/commands/context.js",
  "src/host/commands/easing.js",
  "src/host/commands/quickTools.js",
  "src/host/entry.js",
];

const KeyframeInterpolationType = {
  LINEAR: 6612,
  BEZIER: 6613,
  HOLD: 6614,
};

interface QTResult {
  appliedCount: number;
  skippedCount: number;
  failedCount: number;
  skipped: Array<{ layerIndex?: number; layerName?: string; reason: string }>;
  failed: Array<{ layerIndex?: number; layerName?: string; reason: string }>;
  createdName?: string;
}

function createSandbox(project: unknown, undoLog: string[] = []) {
  class CompItem {}
  const activeItem =
    project && typeof project === "object" && "activeItem" in project && (project as { activeItem: unknown }).activeItem
      ? Object.assign(new CompItem(), (project as { activeItem: unknown }).activeItem)
      : null;

  const finalProject = project ? { ...(project as Record<string, unknown>), activeItem } : null;

  const sandbox: Record<string, unknown> = {
    $: { global: {}, version: "4.5.6", engineName: "main" },
    CompItem,
    KeyframeInterpolationType,
    app: {
      appName: "Adobe After Effects",
      version: "27.0.1x1",
      project: finalProject,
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
        MotionSuiteHost: { _commands: Record<string, unknown> };
        MotionSuite_dispatch: (raw: string) => string;
      };
    };
  };
}

function dispatch<T = QTResult>(
  ctx: ReturnType<typeof createSandbox>,
  command: string,
  payload?: unknown,
): { id: string; ok: boolean; data?: T; error?: { code: string; message: string } } {
  const raw = ctx.$.global.MotionSuite_dispatch(
    JSON.stringify({ id: "qt-1", command, payload }),
  );
  return JSON.parse(raw) as {
    id: string;
    ok: boolean;
    data?: T;
    error?: { code: string; message: string };
  };
}

describe("host Quick Tools engine and commands", () => {
  it("registers all six RPC commands", () => {
    const ctx = createSandbox(null);
    const cmds = Object.keys(ctx.$.global.MotionSuiteHost._commands);
    expect(cmds).toContain("quickTools.createLayer");
    expect(cmds).toContain("quickTools.createComp");
    expect(cmds).toContain("quickTools.mirror");
    expect(cmds).toContain("quickTools.freezeFrame");
    expect(cmds).toContain("quickTools.applyEffect");
    expect(cmds).toContain("quickTools.align");
  });

  it("creates all five layer kinds above selection with single undo group", () => {
    for (const kind of ["null", "adjustment", "solid", "shape"] as const) {
      const undoLog: string[] = [];
      const existing = { index: 2, name: "Selected", selected: true };
      const ops: string[] = [];
      const createdLayer: Record<string, unknown> = {
        name: `new-${kind}`,
        selected: false,
        moveBefore: (target: { name: string }) => ops.push(`moveBefore:${target.name}`),
      };
      const comp = {
        width: 1920,
        height: 1080,
        pixelAspect: 1,
        duration: 10,
        selectedLayers: [existing],
        layers: {
          addNull: () => {
            ops.push("addNull");
            return createdLayer;
          },
          addSolid: (color: number[], name: string) => {
            ops.push(`addSolid:${name}:${color.join(",")}`);
            return createdLayer;
          },
          addCamera: (name: string, pt: number[]) => {
            ops.push(`addCamera:${name}:${pt.join(",")}`);
            return createdLayer;
          },
          addShape: () => {
            ops.push("addShape");
            return createdLayer;
          },
        },
      };

      const ctx = createSandbox({ activeItem: comp }, undoLog);
      const res = dispatch(ctx, "quickTools.createLayer", { kind });

      expect(res.ok).toBe(true);
      expect(res.data?.appliedCount).toBe(1);
      expect(existing.selected).toBe(false);
      expect(createdLayer.selected).toBe(true);
      expect(ops).toContain("moveBefore:Selected");
      expect(undoLog).toHaveLength(2);
      expect(undoLog[1]).toBe("end");
      if (kind === "adjustment") {
        expect(createdLayer.adjustmentLayer).toBe(true);
      }
      if (kind === "solid") {
        expect(ops[0]).toBe("addSolid:Solid:0.5,0.5,0.5");
      }
    }
  });

  it("creates Camera parented to 3D Camera_CTRL Null without jump and selects Camera_CTRL", () => {
    const undoLog: string[] = [];
    const existing = { index: 3, name: "Bottom", selected: true };
    const ops: string[] = [];
    let ctrlPos: number[] | null = null;

    const ctrlLayer: Record<string, unknown> = {
      name: "",
      threeDLayer: false,
      selected: false,
      property: () => ({
        property: () => ({
          setValue: (v: number[]) => {
            ctrlPos = v;
            ops.push(`ctrlPos:${v.join(",")}`);
          },
        }),
      }),
      moveBefore: (target: { name: string }) => ops.push(`ctrlMoveBefore:${target.name}`),
      remove: () => ops.push("ctrlRemoved"),
    };

    const camLayer: Record<string, unknown> = {
      name: "",
      selected: false,
      parent: null,
      moveBefore: (target: { name: string }) => ops.push(`camMoveBefore:${target.name}`),
      remove: () => ops.push("camRemoved"),
    };

    const comp = {
      width: 1920,
      height: 1080,
      pixelAspect: 1,
      duration: 10,
      selectedLayers: [existing],
      layers: {
        addNull: () => {
          ops.push("addNull");
          return ctrlLayer;
        },
        addCamera: (name: string, pt: number[]) => {
          camLayer.name = name;
          ops.push(`addCamera:${name}:${pt.join(",")}`);
          return camLayer;
        },
      },
    };

    const ctx = createSandbox({ activeItem: comp }, undoLog);
    const res = dispatch(ctx, "quickTools.createLayer", { kind: "camera" });

    expect(res.ok).toBe(true);
    expect(res.data?.createdName).toBe("Camera_CTRL");
    expect(ctrlLayer.name).toBe("Camera_CTRL");
    expect(ctrlLayer.threeDLayer).toBe(true);
    expect(ctrlPos).toEqual([960, 540, 0]);
    expect(camLayer.parent).toBe(ctrlLayer);
    expect(ctrlLayer.selected).toBe(true);
    expect(existing.selected).toBe(false);
    expect(ops).toContain("camMoveBefore:Bottom");
    expect(ops).toContain("ctrlMoveBefore:Camera");
    expect(undoLog).toEqual(["begin:Motion Suite: New Camera", "end"]);
  });

  it("cleans up Camera_CTRL orphan if camera creation fails", () => {
    const undoLog: string[] = [];
    const ops: string[] = [];
    const ctrlLayer = {
      name: "",
      threeDLayer: false,
      property: () => ({ property: () => ({ setValue: () => undefined }) }),
      remove: () => ops.push("ctrlRemoved"),
    };
    const comp = {
      width: 1920,
      height: 1080,
      pixelAspect: 1,
      duration: 10,
      selectedLayers: [],
      layers: {
        addNull: () => ctrlLayer,
        addCamera: () => {
          throw new Error("addCamera failed");
        },
      },
    };

    const ctx = createSandbox({ activeItem: comp }, undoLog);
    const res = dispatch(ctx, "quickTools.createLayer", { kind: "camera" });
    expect(res.ok).toBe(false);
    expect(res.error?.message).toContain("addCamera failed");
    expect(ops).toEqual(["ctrlRemoved"]);
    expect(undoLog).toEqual(["begin:Motion Suite: New Camera", "end"]);
  });

  it("rejects createLayer without active comp and createComp without open project", () => {
    const noCompCtx = createSandbox({ activeItem: null });
    const r1 = dispatch(noCompCtx, "quickTools.createLayer", { kind: "null" });
    expect(r1.ok).toBe(false);
    expect(r1.error?.message).toContain("NO_ACTIVE_COMP");

    const noProjCtx = createSandbox(null);
    const r2 = dispatch(noProjCtx, "quickTools.createComp", { matchActiveComp: true });
    expect(r2.ok).toBe(false);
    expect(r2.error?.message).toContain("No open project");
  });

  it("creates a comp matching active comp or defaults", () => {
    let addedArgs: unknown[] = [];
    let opened = false;
    const undoLog: string[] = [];
    const ctx = createSandbox(
      {
        activeItem: { width: 1080, height: 1920, pixelAspect: 1, duration: 6, frameRate: 24 },
        items: {
          addComp: (...args: unknown[]) => {
            addedArgs = args;
            return { name: "Comp 1", openInViewer: () => { opened = true; } };
          },
        },
      },
      undoLog,
    );

    const res = dispatch(ctx, "quickTools.createComp", { matchActiveComp: true });
    expect(res.ok).toBe(true);
    expect(addedArgs).toEqual(["Comp 1", 1080, 1920, 1, 6, 24]);
    expect(opened).toBe(true);
    expect(undoLog).toEqual(["begin:Motion Suite: New Composition", "end"]);
  });

  it("mirrors static and keyframed Scale while preserving Y/Z, interpolation, and skipping locked/expression layers", () => {
    const undoLog: string[] = [];
    const staticScale = {
      value: [100, 80, 50],
      numKeys: 0,
      expressionEnabled: false,
      setValue(v: number[]) {
        this.value = v;
      },
    };
    const keyValues: Record<number, number[]> = { 1: [100, 90, 100], 2: [-50, 120, 100] };
    const restoredInterps: string[] = [];
    const restoredEases: string[] = [];
    const keyScale = {
      numKeys: 2,
      expressionEnabled: false,
      keyValue: (k: number) => keyValues[k],
      keyInInterpolationType: () => KeyframeInterpolationType.BEZIER,
      keyOutInterpolationType: () => KeyframeInterpolationType.BEZIER,
      keyInTemporalEase: () => [{ speed: 1, influence: 60 }],
      keyOutTemporalEase: () => [{ speed: 2, influence: 70 }],
      setValueAtKey: (k: number, v: number[]) => {
        keyValues[k] = v;
      },
      setInterpolationTypeAtKey: (k: number) => restoredInterps.push(`interp:${k}`),
      setTemporalEaseAtKey: (k: number) => restoredEases.push(`ease:${k}`),
    };
    const lockedLayer = { index: 1, name: "Locked", locked: true };
    const exprLayer = {
      index: 2,
      name: "Expr",
      locked: false,
      property: () => ({ property: () => ({ expressionEnabled: true }) }),
    };
    const staticLayer = {
      index: 3,
      name: "Static",
      locked: false,
      property: () => ({ property: () => staticScale }),
    };
    const keyLayer = {
      index: 4,
      name: "Keyed",
      locked: false,
      property: () => ({ property: () => keyScale }),
    };

    const ctx = createSandbox(
      { activeItem: { selectedLayers: [lockedLayer, exprLayer, staticLayer, keyLayer] } },
      undoLog,
    );
    const res = dispatch(ctx, "quickTools.mirror");
    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(2);
    expect(res.data?.skippedCount).toBe(2);
    expect(staticScale.value).toEqual([-100, 80, 50]);
    expect(keyValues[1]).toEqual([-100, 90, 100]);
    expect(keyValues[2]).toEqual([50, 120, 100]);
    expect(restoredInterps).toEqual(["interp:1", "interp:2"]);
    expect(restoredEases).toEqual(["ease:1", "ease:2"]);
    expect(undoLog).toEqual(["begin:Motion Suite: Mirror Layers", "end"]);
  });

  it("freezes eligible layer at full duration with HOLD and skips existing Time Remap", () => {
    const undoLog: string[] = [];
    const keys: Array<{ t: number; v: number; interp?: number }> = [];
    const tr = {
      get numKeys() {
        return keys.length;
      },
      valueAtTime: (t: number) => t - 1, // simulates startTime = 1
      setValueAtTime: (t: number, v: number) => {
        const existing = keys.find((k) => k.t === t);
        if (existing) {
          existing.v = v;
        } else {
          keys.push({ t, v });
        }
      },
      nearestKeyIndex: (t: number) => keys.findIndex((k) => k.t === t) + 1,
      removeKey: (k: number) => {
        keys.splice(k - 1, 1);
      },
      setInterpolationTypeAtKey: (k: number, inT: number) => {
        keys[k - 1].interp = inT;
      },
    };
    const eligible = {
      index: 1,
      name: "Clip",
      locked: false,
      canSetTimeRemapEnabled: true,
      _tr: false,
      get timeRemapEnabled() {
        return this._tr;
      },
      set timeRemapEnabled(v: boolean) {
        this._tr = v;
        keys.push({ t: 1, v: 0 }, { t: 5, v: 4 });
      },
      inPoint: 1,
      property: (name: string) => (name === "ADBE Time Remapping" ? tr : null),
    };
    const existingTr = {
      index: 2,
      name: "AlreadyRemapped",
      locked: false,
      canSetTimeRemapEnabled: true,
      timeRemapEnabled: true,
    };

    const ctx = createSandbox(
      { activeItem: { time: 3, selectedLayers: [eligible, existingTr] } },
      undoLog,
    );
    const res = dispatch(ctx, "quickTools.freezeFrame");
    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(1);
    expect(res.data?.skippedCount).toBe(1);
    expect(keys).toEqual([{ t: 1, v: 2, interp: KeyframeInterpolationType.HOLD }]);
    expect(undoLog).toEqual(["begin:Motion Suite: Freeze Frame", "end"]);
  });

  it("enforces effect allowlist, skips unsupported layers, and closes undo on partial failure", () => {
    const undoLog: string[] = [];
    const added: string[] = [];
    const cam = { index: 1, name: "Camera", locked: false, property: () => null };
    const failLayer = {
      index: 2,
      name: "FailLayer",
      locked: false,
      property: () => ({
        canAddProperty: () => true,
        addProperty: () => {
          throw new Error("Effect failed");
        },
      }),
    };
    const okLayer = {
      index: 3,
      name: "OkLayer",
      locked: false,
      property: () => ({
        canAddProperty: () => true,
        addProperty: (m: string) => added.push(m),
      }),
    };

    const ctx = createSandbox(
      { activeItem: { selectedLayers: [cam, failLayer, okLayer] } },
      undoLog,
    );

    const bad = dispatch(ctx, "quickTools.applyEffect", { effect: "ADBE Glow" });
    expect(bad.ok).toBe(false);
    expect(undoLog).toEqual([]);

    const ok = dispatch(ctx, "quickTools.applyEffect", { effect: "blur" });
    expect(ok.ok).toBe(true);
    expect(ok.data?.appliedCount).toBe(1);
    expect(ok.data?.skippedCount).toBe(1);
    expect(ok.data?.failedCount).toBe(1);
    expect(added).toEqual(["ADBE Gaussian Blur 2"]);
    expect(undoLog).toEqual(["begin:Motion Suite: Apply Gaussian Blur", "end"]);
  });

  it("does not open an undo group when preflight rejects all targets", () => {
    const undoLog: string[] = [];
    const ctx = createSandbox({ activeItem: { selectedLayers: [] } }, undoLog);
    const res = dispatch(ctx, "quickTools.mirror");
    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(0);
    expect(res.data?.skippedCount).toBe(1);
    expect(undoLog).toEqual([]);
  });

  function makeAlignLayer(opts: {
    index: number;
    name: string;
    pos: number[];
    rect: { left: number; top: number; width: number; height: number };
    anchor?: number[];
    scale?: number[];
    rotation?: number;
    locked?: boolean;
    parent?: unknown;
    threeDLayer?: boolean;
    nullLayer?: boolean;
    posKeys?: number;
    posExpr?: boolean;
    separated?: boolean;
  }) {
    const posState = { value: [...opts.pos] };
    const anchor = opts.anchor ?? [0, 0];
    const scale = opts.scale ?? [100, 100];
    const rotation = opts.rotation ?? 0;
    const transform = {
      property: (m: string) => {
        if (m === "ADBE Position") {
          return {
            get value() { return posState.value; },
            setValue: (v: number[]) => { posState.value = v; },
            numKeys: opts.posKeys ?? 0,
            expressionEnabled: opts.posExpr ?? false,
            dimensionsSeparated: opts.separated ?? false,
          };
        }
        if (m === "ADBE Anchor Point") {
          return { value: anchor };
        }
        if (m === "ADBE Scale") {
          return { value: scale };
        }
        if (m === "ADBE Rotate Z") {
          return { value: rotation };
        }
        return null;
      },
    };
    return {
      index: opts.index,
      name: opts.name,
      locked: opts.locked ?? false,
      parent: opts.parent ?? null,
      threeDLayer: opts.threeDLayer ?? false,
      nullLayer: opts.nullLayer ?? false,
      sourceRectAtTime: () => opts.rect,
      property: (m: string) => (m === "ADBE Transform Group" ? transform : null),
      getPos: () => posState.value,
    };
  }

  it("aligns a single selected layer to composition left, center, and right", () => {
    const layer = makeAlignLayer({
      index: 1,
      name: "Box",
      pos: [500, 300],
      anchor: [50, 25],
      rect: { left: 0, top: 0, width: 100, height: 50 },
    });
    const ctx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [layer] } });

    expect(dispatch(ctx, "quickTools.align", { mode: "left" }).ok).toBe(true);
    expect(layer.getPos()).toEqual([50, 300]); // left edge at x=0 -> pos.x = 50

    expect(dispatch(ctx, "quickTools.align", { mode: "centerH" }).ok).toBe(true);
    expect(layer.getPos()).toEqual([500, 300]); // center at x=500 -> pos.x = 500

    expect(dispatch(ctx, "quickTools.align", { mode: "right" }).ok).toBe(true);
    expect(layer.getPos()).toEqual([950, 300]); // right edge at x=1000 -> pos.x = 950

    expect(dispatch(ctx, "quickTools.align", { mode: "centerV" }).ok).toBe(true);
    expect(layer.getPos()).toEqual([950, 300]); // comp center Y is 300 -> pos.y = 300

    layer.getPos()[1] = 100;
    expect(dispatch(ctx, "quickTools.align", { mode: "centerV" }).ok).toBe(true);
    expect(layer.getPos()).toEqual([950, 300]);
  });

  it("centers multiple layers vertically to outer selection bounds", () => {
    const a = makeAlignLayer({
      index: 1,
      name: "Top",
      pos: [200, 100],
      rect: { left: 0, top: 0, width: 80, height: 60 }, // top=100, bottom=160, centerY=130
    });
    const b = makeAlignLayer({
      index: 2,
      name: "Bottom",
      pos: [400, 400],
      rect: { left: 0, top: 0, width: 80, height: 100 }, // top=400, bottom=500, centerY=450
    });
    const ctx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [a, b] } });

    // Outer Y bounds: 100..500 -> centerY=300
    expect(dispatch(ctx, "quickTools.align", { mode: "centerV" }).ok).toBe(true);
    expect(a.getPos()).toEqual([200, 270]); // 270 + 30 = 300
    expect(b.getPos()).toEqual([400, 250]); // 250 + 50 = 300
  });

  it("aligns multiple layers of different widths and negative X scale using outer bounds", () => {
    // A: left=100, right=200 (width 100)
    const a = makeAlignLayer({
      index: 1,
      name: "A",
      pos: [100, 100],
      rect: { left: 0, top: 0, width: 100, height: 40 },
    });
    // B: mirrored scale [-200, 100], rect width 100 -> scaled width 200 extending LEFT of pos
    // pos=600, xA=600, xB=400 -> left=400, right=600, centerX=500
    const b = makeAlignLayer({
      index: 2,
      name: "B",
      pos: [600, 200],
      scale: [-200, 100],
      rect: { left: 0, top: 0, width: 100, height: 40 },
    });

    const ctx = createSandbox({ activeItem: { width: 1920, height: 1080, time: 0, selectedLayers: [a, b] } });

    // Outer bounds: minLeft=100, maxRight=600, center=350
    expect(dispatch(ctx, "quickTools.align", { mode: "centerH" }).ok).toBe(true);
    // A center was 150 -> dx=+200 -> pos.x=300 (center=350)
    // B center was 500 -> dx=-150 -> pos.x=450 (center=350)
    expect(a.getPos()).toEqual([300, 100]);
    expect(b.getPos()).toEqual([450, 200]);

    expect(dispatch(ctx, "quickTools.align", { mode: "left" }).ok).toBe(true);
    // Both left edges move to 250
    expect(a.getPos()[0]).toBeCloseTo(250, 6);
    expect(b.getPos()[0]).toBeCloseTo(450, 6);
  });

  it("computes accurate horizontal bounds for rotated 2D layers", () => {
    // 100x100 square centered at anchor [50,50], rotated 45 deg -> half-width = 50*sqrt(2) ≈ 70.7107
    const r = makeAlignLayer({
      index: 1,
      name: "Rot",
      pos: [500, 300],
      anchor: [50, 50],
      rotation: 45,
      rect: { left: 0, top: 0, width: 100, height: 100 },
    });
    const ctx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [r] } });
    expect(dispatch(ctx, "quickTools.align", { mode: "left" }).ok).toBe(true);
    expect(r.getPos()[0]).toBeCloseTo(50 * Math.SQRT2, 4);
    expect(r.getPos()[1]).toBe(300);
  });

  it("distributes 3+ layers with equal gaps and skips fewer than 3 without opening undo", () => {
    const undoLog: string[] = [];
    const l1 = makeAlignLayer({ index: 1, name: "L1", pos: [0, 0], rect: { left: 0, top: 0, width: 100, height: 20 } });
    const l2 = makeAlignLayer({ index: 2, name: "L2", pos: [120, 0], rect: { left: 0, top: 0, width: 100, height: 20 } });
    const l3 = makeAlignLayer({ index: 3, name: "L3", pos: [500, 0], rect: { left: 0, top: 0, width: 100, height: 20 } });

    const twoCtx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [l1, l2] } }, undoLog);
    const twoRes = dispatch(twoCtx, "quickTools.align", { mode: "distributeH" });
    expect(twoRes.ok).toBe(true);
    expect(twoRes.data?.appliedCount).toBe(0);
    expect(undoLog).toEqual([]);

    // Outer span: 0..600 (600), total width: 300, gaps: (600-300)/2 = 150 -> L2 starts at 100 + 150 = 250
    const threeCtx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [l1, l2, l3] } }, undoLog);
    const threeRes = dispatch(threeCtx, "quickTools.align", { mode: "distributeH" });
    expect(threeRes.ok).toBe(true);
    expect(threeRes.data?.appliedCount).toBe(3);
    expect(l1.getPos()[0]).toBeCloseTo(0, 6);
    expect(l2.getPos()[0]).toBeCloseTo(250, 6);
    expect(l3.getPos()[0]).toBeCloseTo(500, 6);
    expect(undoLog).toEqual(["begin:Motion Suite: Distribute Horizontally", "end"]);
  });

  it("skips locked, parented, 3D, Null, keyframed, expression, and separated-dimension layers", () => {
    const undoLog: string[] = [];
    const unsupported = [
      makeAlignLayer({ index: 1, name: "Locked", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, locked: true }),
      makeAlignLayer({ index: 2, name: "Parented", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, parent: {} }),
      makeAlignLayer({ index: 3, name: "3D", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, threeDLayer: true }),
      makeAlignLayer({ index: 4, name: "Null", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, nullLayer: true }),
      makeAlignLayer({ index: 5, name: "Keyed", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, posKeys: 2 }),
      makeAlignLayer({ index: 6, name: "Expr", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, posExpr: true }),
      makeAlignLayer({ index: 7, name: "Sep", pos: [0, 0], rect: { left: 0, top: 0, width: 10, height: 10 }, separated: true }),
    ];

    const ctx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: unsupported } }, undoLog);
    const res = dispatch(ctx, "quickTools.align", { mode: "left" });
    expect(res.ok).toBe(true);
    expect(res.data?.appliedCount).toBe(0);
    expect(res.data?.skippedCount).toBe(7);
    expect(undoLog).toEqual([]);
  });

  it("rejects invalid alignment mode", () => {
    const ctx = createSandbox({ activeItem: { width: 1000, height: 600, time: 0, selectedLayers: [] } });
    const res = dispatch(ctx, "quickTools.align", { mode: "invalid" });
    expect(res.ok).toBe(false);
  });
});
