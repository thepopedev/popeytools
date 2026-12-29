import { describe, expect, it, vi } from "vitest";
import {
  CepHostBridge,
  THEME_COLOR_CHANGED_EVENT,
  type CepCSInterfaceLike,
} from "../src/ui/bridge/CepHostBridge";

function extractRequestId(script: string): string {
  const prefix = "$.global.MotionSuite_dispatch(";
  const suffix = ")";
  const encoded = script.slice(prefix.length, script.length - suffix.length);
  const reqJson = JSON.parse(encoded) as string;
  const req = JSON.parse(reqJson) as { id: string };
  return req.id;
}

function createMockCSInterface(
  evalImpl?: (script: string, cb?: (result: string) => void) => void,
): CepCSInterfaceLike & {
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  evalScript: ReturnType<typeof vi.fn>;
  getHostEnvironment: ReturnType<typeof vi.fn>;
} {
  return {
    evalScript: vi.fn(evalImpl ?? (() => undefined)),
    getHostEnvironment: vi.fn(() => ({
      appId: "AEFT",
      appName: "After Effects",
      appVersion: "27.0.1",
      appSkinInfo: {
        baseFontFamily: "Segoe UI",
        baseFontSize: 12,
        panelBackgroundColorSRGB: {
          color: { red: 30, green: 30, blue: 32 },
        },
        systemHighlightColor: {
          color: { red: 143, green: 132, blue: 232 },
        },
      },
    })),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

describe("CepHostBridge", () => {
  it("reports unavailable safely when CEP is missing", async () => {
    const bridge = new CepHostBridge({ csInterface: null });
    expect(bridge.isCepAvailable()).toBe(false);
    expect(bridge.isReady()).toBe(false);
    expect(bridge.getHostEnvironment()).toBeNull();

    const res = await bridge.invoke("system.getInfo");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("BRIDGE_UNAVAILABLE");
    }

    const unsubscribe = bridge.onThemeChanged(() => undefined);
    expect(typeof unsubscribe).toBe("function");
    unsubscribe();
  });

  it("handles a successful host response and encodes the request safely", async () => {
    const mockCs = createMockCSInterface((script, cb) => {
      expect(script.startsWith("$.global.MotionSuite_dispatch(")).toBe(true);
      const id = extractRequestId(script);
      cb?.(JSON.stringify({ id, ok: true, data: { appName: "After Effects" } }));
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke<{ appName: string }>("system.getInfo", {
      note: 'quote " and \\ slash\nnewline',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ appName: "After Effects" });
    }
  });

  it("propagates a host error response", async () => {
    const mockCs = createMockCSInterface((script, cb) => {
      const id = extractRequestId(script);
      cb?.(
        JSON.stringify({
          id,
          ok: false,
          error: { code: "UNKNOWN_COMMAND", message: "Unknown host command" },
        }),
      );
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("nope.cmd");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNKNOWN_COMMAND");
      expect(res.error.message).toBe("Unknown host command");
    }
  });

  it("returns INVALID_JSON on malformed JSON response", async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.("{not-valid-json");
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_JSON");
    }
  });

  it('returns EVALSCRIPT_FAILURE on "EvalScript error."', async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.("EvalScript error.");
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("EVALSCRIPT_FAILURE");
    }
  });

  it("rejects mismatched response request IDs", async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.(JSON.stringify({ id: "wrong-id", ok: true, data: {} }));
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_REQUEST");
      expect(res.error.message).toContain("mismatch");
    }
  });

  it("times out once and ignores late callbacks", async () => {
    vi.useFakeTimers();
    try {
      let lateCallback: ((result: string) => void) | undefined;
      const mockCs = createMockCSInterface((_script, cb) => {
        lateCallback = cb;
      });

      const bridge = new CepHostBridge({ csInterface: mockCs, timeoutMs: 50 });
      const promise = bridge.invoke("system.getInfo");

      vi.advanceTimersByTime(60);
      const res = await promise;

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe("TIMEOUT");
        expect(res.error.message).toContain("not cancelled");
      }

      // Calling the late callback must not throw or alter the resolved result.
      expect(() =>
        lateCallback?.(JSON.stringify({ id: "late", ok: true, data: {} })),
      ).not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it("registers and cleans up the CEP theme change listener", () => {
    const mockCs = createMockCSInterface();
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const listener = vi.fn();

    const unsubscribe = bridge.onThemeChanged(listener);
    expect(mockCs.addEventListener).toHaveBeenCalledTimes(1);
    expect(mockCs.addEventListener.mock.calls[0][0]).toBe(
      THEME_COLOR_CHANGED_EVENT,
    );

    const registeredHandler = mockCs.addEventListener.mock.calls[0][1] as () => void;
    registeredHandler();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      isDark: true,
      panelBackgroundRgb: [30, 30, 32],
      panelBackgroundHex: "#1e1e20",
      highlightColorHex: "#8f84e8",
      baseFontFamily: "Segoe UI",
      baseFontSize: 12,
    });

    unsubscribe();
    unsubscribe();
    expect(mockCs.removeEventListener).toHaveBeenCalledTimes(1);
    expect(mockCs.removeEventListener).toHaveBeenCalledWith(
      THEME_COLOR_CHANGED_EVENT,
      registeredHandler,
    );
  });

  it("updates readiness only after a successful diagnostics.getInfo check", async () => {
    let initialized = false;
    const mockCs = createMockCSInterface((script, cb) => {
      const id = extractRequestId(script);
      cb?.(JSON.stringify({ id, ok: true, data: { initialized } }));
    });

    const bridge = new CepHostBridge({ csInterface: mockCs });
    expect(bridge.isCepAvailable()).toBe(true);
    expect(bridge.isReady()).toBe(false);

    expect(await bridge.checkHostReadiness()).toBe(false);
    expect(bridge.isReady()).toBe(false);

    initialized = true;
    expect(await bridge.checkHostReadiness()).toBe(true);
    expect(bridge.isReady()).toBe(true);
  });

  it("returns INVALID_JSON when response ID is missing", async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.(JSON.stringify({ ok: true, data: {} }));
    });
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_JSON");
    }
  });

  it("returns INVALID_JSON when response ID is empty", async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.(JSON.stringify({ id: "", ok: true, data: {} }));
    });
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_JSON");
    }
  });

  it("returns INVALID_JSON when response ID is not a string", async () => {
    const mockCs = createMockCSInterface((_script, cb) => {
      cb?.(JSON.stringify({ id: 123, ok: true, data: {} }));
    });
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const res = await bridge.invoke("system.getInfo");

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_JSON");
    }
  });

  it("parses valid string-encoded CEP theme event data", () => {
    const mockCs = createMockCSInterface();
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const listener = vi.fn();

    bridge.onThemeChanged(listener);
    const handler = mockCs.addEventListener.mock.calls[0][1] as (e?: unknown) => void;

    handler({
      data: JSON.stringify({
        appSkinInfo: {
          baseFontFamily: "Arial",
          baseFontSize: 11,
          panelBackgroundColorSRGB: { color: { red: 240, green: 240, blue: 240 } },
        },
      }),
    });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      isDark: false,
      panelBackgroundRgb: [240, 240, 240],
      panelBackgroundHex: "#f0f0f0",
      baseFontFamily: "Arial",
      baseFontSize: 11,
    });
  });

  it("falls back to getHostEnvironment() when event data is malformed or unrelated valid JSON", () => {
    const mockCs = createMockCSInterface();
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const listener = vi.fn();

    bridge.onThemeChanged(listener);
    const handler = mockCs.addEventListener.mock.calls[0][1] as (e?: unknown) => void;

    handler({ data: "{not-json" });
    handler({ data: JSON.stringify({ unrelated: true }) });
    handler({ data: { panelBackgroundColorSRGB: { color: { red: 999, green: 0, blue: 0 } } } });

    expect(listener).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenLastCalledWith({
      isDark: true,
      panelBackgroundRgb: [30, 30, 32],
      panelBackgroundHex: "#1e1e20",
      highlightColorHex: "#8f84e8",
      baseFontFamily: "Segoe UI",
      baseFontSize: 12,
    });
  });

  it("does not notify listener when event is invalid and host environment is unavailable", () => {
    const mockCs = createMockCSInterface();
    mockCs.getHostEnvironment.mockReturnValue(null);
    const bridge = new CepHostBridge({ csInterface: mockCs });
    const listener = vi.fn();

    const unsubscribe = bridge.onThemeChanged(listener);
    const handler = mockCs.addEventListener.mock.calls[0][1] as (e?: unknown) => void;

    handler({ data: "{not-json" });
    handler({});
    handler(undefined);
    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
    expect(mockCs.removeEventListener).toHaveBeenCalledTimes(1);
  });
});
