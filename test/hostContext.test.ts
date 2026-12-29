import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import type { HostContextSnapshot } from "../src/shared/models/hostContext";

const PROJECT_ROOT = path.resolve(__dirname, "..");

const HOST_FILES = [
  "src/host/lib/json2.js",
  "src/host/core/polyfills.js",
  "src/host/core/response.js",
  "src/host/core/context.js",
  "src/host/core/dispatcher.js",
  "src/host/commands/system.js",
  "src/host/commands/diagnostics.js",
  "src/host/commands/context.js",
  "src/host/entry.js",
];

interface MockHostContext {
  $: {
    global: {
      MotionSuiteHost?: {
        JSON: { parse: (s: string) => unknown; stringify: (v: unknown) => string };
        _commands: Record<string, unknown>;
        context: { collectSnapshot: () => HostContextSnapshot };
        dispatcher: { hasCommand: (name: string) => boolean };
      };
      MotionSuite_dispatch?: (raw: string) => string;
    };
    version: string;
    engineName: string;
  };
}

function createHostSandbox(extraGlobals: Record<string, unknown> = {}): {
  ctx: MockHostContext;
  reload: () => void;
} {
  const sandbox: Record<string, unknown> = {
    $: { global: {}, version: "4.5.6", engineName: "main" },
    Number,
    String,
    Boolean,
    Object,
    Array,
    Error,
    RegExp,
    isFinite,
    parseInt,
    ...extraGlobals,
  };
  vm.createContext(sandbox);

  const loadAll = () => {
    for (const rel of HOST_FILES) {
      const code = fs.readFileSync(path.resolve(PROJECT_ROOT, rel), "utf8");
      vm.runInContext(code, sandbox, { filename: rel });
    }
  };
  loadAll();

  return {
    ctx: sandbox as unknown as MockHostContext,
    reload: loadAll,
  };
}

function invokeDispatch(
  ctx: MockHostContext,
  id: string,
  command: string,
): { id: string; ok: boolean; data?: HostContextSnapshot; error?: { code: string; message: string } } {
  const raw = ctx.$.global.MotionSuite_dispatch!(JSON.stringify({ id, command }));
  return JSON.parse(raw) as {
    id: string;
    ok: boolean;
    data?: HostContextSnapshot;
    error?: { code: string; message: string };
  };
}

describe("host context collector and context.getSnapshot", () => {
  it("handles no open project (app.project === null)", () => {
    const { ctx } = createHostSandbox({
      app: { appName: "Adobe After Effects", version: "27.0.1x1", project: null },
    });

    const res = invokeDispatch(ctx, "ctx-1", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.id).toBe("ctx-1");
    expect(res.data?.hasProject).toBe(false);
    expect(res.data?.activeComp).toBeNull();
    expect(res.data?.selectedLayers).toEqual([]);
  });

  it("handles open project with no active composition", () => {
    const { ctx } = createHostSandbox({
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: true, file: { name: "scene.aep", fsName: "C:\\secret\\scene.aep" }, activeItem: null },
      },
    });

    const res = invokeDispatch(ctx, "ctx-2", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.hasProject).toBe(true);
    expect(res.data?.projectName).toBe("scene.aep");
    expect(res.data?.hasUnsavedChanges).toBe(true);
    expect(res.data?.activeComp).toBeNull();
    expect(res.data?.selectedLayers).toEqual([]);
    // Must never leak local filesystem path
    expect(JSON.stringify(res)).not.toContain("secret");
  });

  it("collects active composition metadata accurately", () => {
    class CompItem {}
    const comp = Object.assign(new CompItem(), {
      id: 42,
      name: "Main Comp",
      width: 1920,
      height: 1080,
      pixelAspect: 1,
      frameRate: 29.97,
      duration: 12.5,
      time: 3.25,
      numLayers: 5,
      workAreaStart: 1,
      workAreaDuration: 8,
      selectedLayers: [],
    });

    const { ctx } = createHostSandbox({
      CompItem,
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: { name: "demo.aep" }, activeItem: comp },
      },
    });

    const res = invokeDispatch(ctx, "ctx-3", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.activeComp).toEqual({
      id: 42,
      name: "Main Comp",
      width: 1920,
      height: 1080,
      pixelAspect: 1,
      frameRate: 29.97,
      duration: 12.5,
      currentTime: 3.25,
      numLayers: 5,
      workAreaStart: 1,
      workAreaDuration: 8,
    });
    expect(res.data?.selectedLayers).toEqual([]);
  });

  it("collects one selected layer with all standard fields", () => {
    class CompItem {}
    class AVLayer {}
    class TextLayer extends AVLayer {}

    const layer = Object.assign(new TextLayer(), {
      index: 1,
      name: "Title",
      matchName: "ADBE Text Layer",
      enabled: true,
      selected: true,
      locked: false,
      shy: false,
      inPoint: 0,
      outPoint: 5,
      startTime: 0,
    });
    const comp = Object.assign(new CompItem(), { name: "Comp 1", selectedLayers: [layer] });

    const { ctx } = createHostSandbox({
      CompItem,
      AVLayer,
      TextLayer,
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: null, activeItem: comp },
      },
    });

    const res = invokeDispatch(ctx, "ctx-4", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.selectedLayers).toEqual([
      {
        index: 1,
        name: "Title",
        matchName: "ADBE Text Layer",
        type: "TextLayer",
        enabled: true,
        selected: true,
        locked: false,
        shy: false,
        inPoint: 0,
        outPoint: 5,
        startTime: 0,
      },
    ]);
  });

  it("collects multiple selected layers exactly once each", () => {
    class CompItem {}
    class AVLayer {}
    class ShapeLayer extends AVLayer {}
    class CameraLayer {}
    class LightLayer {}

    const layers = [
      Object.assign(new ShapeLayer(), { index: 1, name: "Badge" }),
      Object.assign(new CameraLayer(), { index: 2, name: "Cam" }),
      Object.assign(new LightLayer(), { index: 3, name: "Key Light" }),
      Object.assign(new AVLayer(), { index: 4, name: "Footage" }),
    ];
    const comp = Object.assign(new CompItem(), { name: "Comp Multi", selectedLayers: layers });

    const { ctx } = createHostSandbox({
      CompItem,
      AVLayer,
      ShapeLayer,
      CameraLayer,
      LightLayer,
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: null, activeItem: comp },
      },
    });

    const res = invokeDispatch(ctx, "ctx-5", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.selectedLayers).toHaveLength(4);
    expect(res.data?.selectedLayers?.map((l) => l.type)).toEqual([
      "ShapeLayer",
      "CameraLayer",
      "LightLayer",
      "AVLayer",
    ]);
  });

  it("handles missing layer constructors and throwing instanceof checks safely", () => {
    class CompItem {}
    const layer = { index: 1, name: "Mystery" };
    const comp = Object.assign(new CompItem(), { name: "Comp", selectedLayers: [layer] });

    // Non-callable TextLayer forces instanceof to throw in JS
    const { ctx } = createHostSandbox({
      CompItem,
      TextLayer: {},
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: null, activeItem: comp },
      },
    });

    const res = invokeDispatch(ctx, "ctx-6", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.selectedLayers?.[0].name).toBe("Mystery");
    expect(res.data?.selectedLayers?.[0].type).toBeUndefined();
  });

  it("handles missing, null, undefined, and throwing AE getters safely", () => {
    class CompItem {}
    const badLayer: Record<string, unknown> = { index: 2, name: "Bad Layer" };
    Object.defineProperty(badLayer, "matchName", {
      enumerable: true,
      get() {
        throw new Error("AE API getter failed");
      },
    });
    Object.defineProperty(badLayer, "inPoint", {
      enumerable: true,
      get() {
        return undefined;
      },
    });
    Object.defineProperty(badLayer, "outPoint", {
      enumerable: true,
      get() {
        return null;
      },
    });

    const comp = Object.assign(new CompItem(), { name: "Safe Comp", selectedLayers: [badLayer] });
    const { ctx } = createHostSandbox({
      CompItem,
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: null, activeItem: comp },
      },
    });

    const res = invokeDispatch(ctx, "ctx-7", "context.getSnapshot");
    expect(res.ok).toBe(true);
    expect(res.data?.selectedLayers?.[0].index).toBe(2);
    expect(res.data?.selectedLayers?.[0].name).toBe("Bad Layer");
    expect(res.data?.selectedLayers?.[0].matchName).toBeUndefined();
    expect(res.data?.selectedLayers?.[0].inPoint).toBeUndefined();
    expect(res.data?.selectedLayers?.[0].outPoint).toBeUndefined();
  });

  it("round-trips through host JSON without leaking AE host objects or functions", () => {
    class CompItem {}
    const layer = {
      index: 1,
      name: "Clean",
      internalMethod: () => "should not leak",
    };
    const comp = Object.assign(new CompItem(), {
      name: "Comp",
      selectedLayers: [layer],
      aeMethod: () => "should not leak",
    });

    const { ctx } = createHostSandbox({
      CompItem,
      app: {
        appName: "Adobe After Effects",
        version: "27.0.1x1",
        project: { dirty: false, file: { name: "clean.aep" }, activeItem: comp },
      },
    });

    const host = ctx.$.global.MotionSuiteHost!;
    const snapshot = host.context.collectSnapshot();
    const serialized = host.JSON.stringify(snapshot);
    const parsed = host.JSON.parse(serialized) as Record<string, unknown>;

    expect(serialized).not.toContain("should not leak");
    expect(serialized).not.toContain("internalMethod");
    expect(serialized).not.toContain("aeMethod");
    expect(parsed.hasProject).toBe(true);
    expect(parsed.projectName).toBe("clean.aep");
  });

  it("keeps all three commands registered and idempotent across reloads", () => {
    const { ctx, reload } = createHostSandbox({
      app: { appName: "Adobe After Effects", version: "27.0.1x1", project: null },
    });

    reload();
    reload();

    const host = ctx.$.global.MotionSuiteHost!;
    expect(Object.keys(host._commands).sort()).toEqual([
      "context.getSnapshot",
      "diagnostics.getInfo",
      "system.getInfo",
    ]);
    expect(host.dispatcher.hasCommand("system.getInfo")).toBe(true);
    expect(host.dispatcher.hasCommand("diagnostics.getInfo")).toBe(true);
    expect(host.dispatcher.hasCommand("context.getSnapshot")).toBe(true);

    expect(invokeDispatch(ctx, "reg-1", "system.getInfo").ok).toBe(true);
    expect(invokeDispatch(ctx, "reg-2", "diagnostics.getInfo").ok).toBe(true);
    expect(invokeDispatch(ctx, "reg-3", "context.getSnapshot").ok).toBe(true);
  });
});
