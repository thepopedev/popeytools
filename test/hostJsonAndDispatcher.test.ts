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
  "src/host/commands/system.js",
  "src/host/commands/diagnostics.js",
  "src/host/entry.js",
];

interface MockHostContext {
  $: {
    global: {
      MotionSuiteHost?: {
        JSON: { parse: (s: string) => unknown; stringify: (v: unknown) => string };
        response: {
          ok: (id: string, data: unknown) => unknown;
          fail: (id: string, code: string, message: string) => unknown;
          stringify: (resp: unknown) => string;
        };
        dispatcher: {
          register: (name: string, fn: () => unknown) => boolean;
          dispatch: (raw: string) => string;
        };
        commands: {
          diagnostics: { getInfo: () => unknown };
        };
      };
      MotionSuite_dispatch?: (raw: string) => string;
    };
    version: string;
    engineName: string;
  };
}

function loadHostSandbox(): MockHostContext {
  const sandbox = {
    $: { global: {}, version: "4.5.6", engineName: "main" },
    app: {
      appName: "Adobe After Effects",
      version: "27.0.1x1",
      isoLanguage: "en_US",
      project: { dirty: false, file: { name: "demo.aep" }, activeItem: null },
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
  return sandbox as unknown as MockHostContext;
}

describe("host json2.js and dispatcher recovery", () => {
  it("serializes ordinary strings", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    expect(host.JSON.stringify("probe-1")).toBe('"probe-1"');
    expect(host.JSON.stringify("Motion Suite v0.1.0")).toBe('"Motion Suite v0.1.0"');
  });

  it("escapes all JSON special characters", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    const input = '\b\f\n\r\t"\\';
    const out = host.JSON.stringify(input);
    expect(out).toBe('"\\b\\f\\n\\r\\t\\"\\\\"');
    expect(JSON.parse(out)).toBe(input);
  });

  it("escapes control characters U+0000 through U+001F", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    for (let code = 0; code <= 0x1f; code += 1) {
      const ch = String.fromCharCode(code);
      const out = host.JSON.stringify(ch);
      expect(JSON.parse(out)).toBe(ch);
    }
  });

  it("escapes U+2028 and U+2029", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    expect(host.JSON.stringify("\u2028")).toBe('"\\u2028"');
    expect(host.JSON.stringify("\u2029")).toBe('"\\u2029"');
  });

  it('serializes full response.ok("probe-1", diagnosticsData) envelope', () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    const data = host.commands.diagnostics.getInfo();
    const envelope = host.response.ok("probe-1", data);
    const json = host.response.stringify(envelope);
    const parsed = JSON.parse(json) as { id: string; ok: boolean; data: { initialized: boolean } };
    expect(parsed.id).toBe("probe-1");
    expect(parsed.ok).toBe(true);
    expect(parsed.data.initialized).toBe(true);
  });

  it("serializes error responses", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    const errEnv = host.response.fail("err-1", "AE_API_ERROR", 'Bad "input"\nline2');
    const parsed = JSON.parse(host.response.stringify(errEnv)) as {
      id: string;
      ok: boolean;
      error: { code: string; message: string };
    };
    expect(parsed.id).toBe("err-1");
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe("AE_API_ERROR");
    expect(parsed.error.message).toBe('Bad "input"\nline2');
  });

  it("rejects circular references", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    const cyclic: Record<string, unknown> = { name: "root" };
    cyclic.self = cyclic;
    expect(() => host.JSON.stringify(cyclic)).toThrow(/circular/i);
  });

  it("serializes repeated non-circular references", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    const shared = { x: 7 };
    expect(host.JSON.stringify({ a: shared, b: shared })).toBe('{"a":{"x":7},"b":{"x":7}}');
  });

  it('dispatcher returns successful response with id "probe-1"', () => {
    const ctx = loadHostSandbox();
    const raw = ctx.$.global.MotionSuite_dispatch!(
      '{"id":"probe-1","command":"diagnostics.getInfo"}',
    );
    const parsed = JSON.parse(raw) as { id: string; ok: boolean; data: { initialized: boolean } };
    expect(parsed.id).toBe("probe-1");
    expect(parsed.ok).toBe(true);
    expect(parsed.data.initialized).toBe(true);
  });

  it('preserves id "probe-1" on unexpected command exception', () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    host.dispatcher.register("test.boom", () => {
      throw new Error('Boom "here"\nnow');
    });
    const raw = ctx.$.global.MotionSuite_dispatch!(
      '{"id":"probe-1","command":"test.boom"}',
    );
    const parsed = JSON.parse(raw) as {
      id: string;
      ok: boolean;
      error: { code: string; message: string };
    };
    expect(parsed.id).toBe("probe-1");
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe("HOST_EXECUTION_ERROR");
    expect(parsed.error.message).toBe('Boom "here"\nnow');
  });

  it("uses safe fallback serializer and preserves id when primary serializer throws", () => {
    const ctx = loadHostSandbox();
    const host = ctx.$.global.MotionSuiteHost!;
    host.response.stringify = () => {
      throw new Error("primary serializer failed");
    };
    const raw = ctx.$.global.MotionSuite_dispatch!(
      '{"id":"probe-1","command":"diagnostics.getInfo"}',
    );
    const parsed = JSON.parse(raw) as {
      id: string;
      ok: boolean;
      error: { code: string; message: string };
    };
    expect(parsed.id).toBe("probe-1");
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe("HOST_EXECUTION_ERROR");
    expect(parsed.error.message).toContain("primary serializer failed");
  });
});
