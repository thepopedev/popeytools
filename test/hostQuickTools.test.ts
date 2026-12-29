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
  it("registers all five RPC commands", () => {
    const ctx = createSandbox(null);
    const cmds = Object.keys(ctx.$.global.MotionSuiteHost._commands);
    expect(cmds).toContain("quickTools.createLayer");
    expect(cmds).toContain("quickTools.createComp");
    expect(cmds).toContain("quickTools.mirror");
    expect(cmds).toContain("quickTools.freezeFrame");
    expect(cmds).toContain("quickTools.applyEffect");
  });

  it("creates all five layer kinds above selection with single undo group", () => {
    for (const kind of ["null", "adjustment", "solid", "camera", "shape"] as const) {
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
});
