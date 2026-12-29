import type {
  IHostBridge,
  ThemeChangeListener,
  UnsubscribeFn,
} from "../../shared/bridge/HostBridge";
import type {
  HostErrorCode,
  JsonValue,
  RpcRequest,
  RpcResponse,
} from "../../shared/bridge/rpcTypes";
import type {
  HostEnvironment,
  HostThemeInfo,
} from "../../shared/models/hostContext";

export const DEFAULT_BRIDGE_TIMEOUT_MS = 10000;
export const THEME_COLOR_CHANGED_EVENT =
  "com.adobe.csxs.events.ThemeColorChanged";
const EVALSCRIPT_ERROR_SENTINEL = "EvalScript error.";

interface CepColor {
  readonly red?: number;
  readonly green?: number;
  readonly blue?: number;
}

interface CepColorWrapper {
  readonly color?: CepColor;
}

interface CepAppSkinInfo {
  readonly baseFontFamily?: string;
  readonly baseFontSize?: number;
  readonly panelBackgroundColor?: CepColorWrapper;
  readonly panelBackgroundColorSRGB?: CepColorWrapper;
  readonly systemHighlightColor?: CepColorWrapper;
}

interface CepHostEnvironmentRaw {
  readonly appId?: string;
  readonly appName?: string;
  readonly appVersion?: string;
  readonly appLocale?: string;
  readonly appUILocale?: string;
  readonly isAppOnline?: boolean;
  readonly appSkinInfo?: CepAppSkinInfo;
}

export interface CepCSInterfaceLike {
  evalScript(script: string, callback?: (result: string) => void): void;
  getHostEnvironment(): CepHostEnvironmentRaw | string | null | undefined;
  addEventListener(
    type: string,
    listener: (event?: unknown) => void,
    obj?: unknown,
  ): void;
  removeEventListener(
    type: string,
    listener: (event?: unknown) => void,
    obj?: unknown,
  ): void;
}

interface CepWindow {
  CSInterface?: new () => CepCSInterfaceLike;
  __adobe_cep__?: unknown;
}

export interface CepHostBridgeOptions {
  readonly csInterface?: CepCSInterfaceLike | null;
  readonly timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clampChannel(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  if (value < 0 || value > 255) {
    return null;
  }
  return Math.round(value);
}

function rgbToHex(rgb: readonly [number, number, number]): string {
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

function readRgb(wrapper: CepColorWrapper | undefined): [number, number, number] | null {
  const color = wrapper?.color;
  if (!color) {
    return null;
  }
  const r = clampChannel(color.red);
  const g = clampChannel(color.green);
  const b = clampChannel(color.blue);
  if (r === null || g === null || b === null) {
    return null;
  }
  return [r, g, b];
}

function extractThemeInfo(skin: CepAppSkinInfo | undefined): HostThemeInfo | null {
  if (!skin || typeof skin !== "object") {
    return null;
  }

  const bgRgb =
    readRgb(skin.panelBackgroundColorSRGB) ?? readRgb(skin.panelBackgroundColor);
  const highlightRgb = readRgb(skin.systemHighlightColor);
  const theme: {
    isDark?: boolean;
    panelBackgroundHex?: string;
    panelBackgroundRgb?: readonly [number, number, number];
    baseFontFamily?: string;
    baseFontSize?: number;
    highlightColorHex?: string;
  } = {};

  if (bgRgb) {
    theme.panelBackgroundRgb = bgRgb;
    theme.panelBackgroundHex = rgbToHex(bgRgb);
    const luminance = (0.299 * bgRgb[0] + 0.587 * bgRgb[1] + 0.114 * bgRgb[2]) / 255;
    theme.isDark = luminance < 0.5;
  }

  if (highlightRgb) {
    theme.highlightColorHex = rgbToHex(highlightRgb);
  }

  if (typeof skin.baseFontFamily === "string" && skin.baseFontFamily.length > 0) {
    theme.baseFontFamily = skin.baseFontFamily;
  }

  if (typeof skin.baseFontSize === "number" && Number.isFinite(skin.baseFontSize)) {
    theme.baseFontSize = skin.baseFontSize;
  }

  return Object.keys(theme).length > 0 ? theme : null;
}

function detectCSInterface(): CepCSInterfaceLike | null {
  if (typeof window === "undefined") {
    return null;
  }
  const cepWin = window as unknown as CepWindow;
  if (typeof cepWin.CSInterface !== "function" || !cepWin.__adobe_cep__) {
    return null;
  }
  try {
    return new cepWin.CSInterface();
  } catch {
    return null;
  }
}

function createErrorResponse<TData extends JsonValue>(
  id: string,
  code: HostErrorCode,
  message: string,
  details?: JsonValue,
): RpcResponse<TData> {
  return {
    id,
    ok: false,
    error: details !== undefined ? { code, message, details } : { code, message },
  };
}

let requestCounter = 0;

function generateRequestId(): string {
  requestCounter += 1;
  return `ms-${Date.now().toString(36)}-${requestCounter.toString(36)}`;
}

/**
 * CEP 12 implementation of IHostBridge communicating with
 * $.global.MotionSuite_dispatch(requestJsonString) via CSInterface.evalScript().
 */
export class CepHostBridge implements IHostBridge {
  public readonly runtime = "cep" as const;

  private readonly csInterface: CepCSInterfaceLike | null;
  private readonly timeoutMs: number;
  private hostInitialized = false;

  constructor(options: CepHostBridgeOptions = {}) {
    this.csInterface =
      options.csInterface !== undefined
        ? options.csInterface
        : detectCSInterface();
    this.timeoutMs =
      typeof options.timeoutMs === "number" && options.timeoutMs > 0
        ? options.timeoutMs
        : DEFAULT_BRIDGE_TIMEOUT_MS;
  }

  public isCepAvailable(): boolean {
    return this.csInterface !== null;
  }

  public isHostInitialized(): boolean {
    return this.hostInitialized;
  }

  /**
   * Returns true only when CEP is available AND a host diagnostics check
   * has confirmed that the ExtendScript host engine is initialized.
   */
  public isReady(): boolean {
    return this.csInterface !== null && this.hostInitialized;
  }

  /**
   * Probes the host engine via diagnostics.getInfo and updates readiness.
   */
  public async checkHostReadiness(): Promise<boolean> {
    if (!this.csInterface) {
      this.hostInitialized = false;
      return false;
    }

    const res = await this.invoke("diagnostics.getInfo");
    const ready =
      res.ok === true &&
      isRecord(res.data) &&
      res.data.initialized === true;

    this.hostInitialized = ready;
    return ready;
  }

  public invoke<
    TData extends JsonValue = JsonValue,
    TPayload extends JsonValue = JsonValue,
  >(
    command: string,
    payload?: TPayload,
  ): Promise<RpcResponse<TData>> {
    const requestId = generateRequestId();

    if (!this.csInterface) {
      return Promise.resolve(
        createErrorResponse<TData>(
          requestId,
          "BRIDGE_UNAVAILABLE",
          "CEP CSInterface runtime is not available in this environment.",
        ),
      );
    }

    if (typeof command !== "string" || command.length === 0) {
      return Promise.resolve(
        createErrorResponse<TData>(
          requestId,
          "INVALID_REQUEST",
          "RPC command name must be a non-empty string.",
        ),
      );
    }

    const request: RpcRequest<TPayload> =
      payload !== undefined
        ? { id: requestId, command, payload }
        : { id: requestId, command };

    let requestJson: string;
    try {
      requestJson = JSON.stringify(request);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return Promise.resolve(
        createErrorResponse<TData>(
          requestId,
          "INVALID_REQUEST",
          `Failed to serialize RPC request: ${msg}`,
        ),
      );
    }

    // Double-encode as a safe JS string literal so untrusted payload characters
    // can never break out of the ExtendScript call.
    const script = `$.global.MotionSuite_dispatch(${JSON.stringify(requestJson)})`;
    const cs = this.csInterface;

    return new Promise<RpcResponse<TData>>((resolve) => {
      let settled = false;

      const timerId = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        resolve(
          createErrorResponse<TData>(
            requestId,
            "TIMEOUT",
            `Host command "${command}" timed out after ${this.timeoutMs}ms (host execution may still be running and was not cancelled).`,
          ),
        );
      }, this.timeoutMs);

      const finish = (response: RpcResponse<TData>) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timerId);
        resolve(response);
      };

      try {
        cs.evalScript(script, (rawResult: string) => {
          if (settled) {
            return;
          }

          if (rawResult === EVALSCRIPT_ERROR_SENTINEL) {
            finish(
              createErrorResponse<TData>(
                requestId,
                "EVALSCRIPT_FAILURE",
                "ExtendScript evaluation failed (\"EvalScript error.\").",
              ),
            );
            return;
          }

          if (typeof rawResult !== "string" || rawResult.length === 0) {
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_JSON",
                "Host returned an empty or non-string response.",
              ),
            );
            return;
          }

          let parsed: unknown;
          try {
            parsed = JSON.parse(rawResult);
          } catch (parseErr) {
            const msg =
              parseErr instanceof Error ? parseErr.message : String(parseErr);
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_JSON",
                `Host returned malformed JSON: ${msg}`,
              ),
            );
            return;
          }

          if (!isRecord(parsed) || typeof parsed.ok !== "boolean") {
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_JSON",
                "Host response did not match the expected RPC envelope.",
              ),
            );
            return;
          }

          if (typeof parsed.id !== "string" || parsed.id.length === 0) {
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_JSON",
                "Host response must include a non-empty string id.",
              ),
            );
            return;
          }

          if (parsed.id !== requestId) {
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_REQUEST",
                `Response request ID mismatch: expected "${requestId}", received "${parsed.id}".`,
              ),
            );
            return;
          }

          if (parsed.ok === true) {
            if (!("data" in parsed)) {
              finish(
                createErrorResponse<TData>(
                  requestId,
                  "INVALID_JSON",
                  "Successful host response is missing the data field.",
                ),
              );
              return;
            }
            finish({
              id: parsed.id,
              ok: true,
              data: parsed.data as TData,
            });
            return;
          }

          const errObj = parsed.error;
          if (
            !isRecord(errObj) ||
            typeof errObj.code !== "string" ||
            typeof errObj.message !== "string"
          ) {
            finish(
              createErrorResponse<TData>(
                requestId,
                "INVALID_JSON",
                "Failed host response is missing a valid error object.",
              ),
            );
            return;
          }

          finish({
            id: parsed.id,
            ok: false,
            error: {
              code: errObj.code as HostErrorCode,
              message: errObj.message,
              ...(errObj.details !== undefined
                ? { details: errObj.details as JsonValue }
                : {}),
              ...(typeof errObj.line === "number" ? { line: errObj.line } : {}),
              ...(typeof errObj.source === "string"
                ? { source: errObj.source }
                : {}),
            },
          });
        });
      } catch (callErr) {
        const msg = callErr instanceof Error ? callErr.message : String(callErr);
        finish(
          createErrorResponse<TData>(
            requestId,
            "EVALSCRIPT_FAILURE",
            `CSInterface.evalScript threw an error: ${msg}`,
          ),
        );
      }
    });
  }

  public getHostEnvironment(): HostEnvironment | null {
    if (!this.csInterface) {
      return null;
    }

    let raw: CepHostEnvironmentRaw | string | null | undefined;
    try {
      raw = this.csInterface.getHostEnvironment();
    } catch {
      return null;
    }

    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw) as CepHostEnvironmentRaw;
      } catch {
        return null;
      }
    }

    if (!raw || typeof raw !== "object") {
      return null;
    }

    const theme = extractThemeInfo(raw.appSkinInfo);
    return {
      ...(typeof raw.appId === "string" ? { appId: raw.appId } : {}),
      ...(typeof raw.appName === "string" ? { appName: raw.appName } : {}),
      ...(typeof raw.appVersion === "string"
        ? { appVersion: raw.appVersion }
        : {}),
      ...(typeof raw.appLocale === "string" ? { appLocale: raw.appLocale } : {}),
      ...(typeof raw.appUILocale === "string"
        ? { appUILocale: raw.appUILocale }
        : {}),
      ...(typeof raw.isAppOnline === "boolean"
        ? { isAppOnline: raw.isAppOnline }
        : {}),
      ...(theme ? { theme } : {}),
    };
  }

  public onThemeChanged(listener: ThemeChangeListener): UnsubscribeFn {
    const cs = this.csInterface;
    if (!cs) {
      return () => undefined;
    }

    const handler = (event?: unknown) => {
      let theme: HostThemeInfo | null = null;

      if (isRecord(event) && "data" in event && event.data !== undefined && event.data !== null) {
        let dataValue: unknown = event.data;
        if (typeof dataValue === "string") {
          try {
            dataValue = JSON.parse(dataValue);
          } catch {
            dataValue = null;
          }
        }
        if (isRecord(dataValue)) {
          const skinCandidate = isRecord(dataValue.appSkinInfo)
            ? (dataValue.appSkinInfo as CepAppSkinInfo)
            : (dataValue as CepAppSkinInfo);
          theme = extractThemeInfo(skinCandidate);
        }
      }

      if (!theme) {
        // Per CSInterface.js v12 docs, ThemeColorChanged may not carry usable
        // skin data; fall back to reading HostEnvironment.appSkinInfo.
        const env = this.getHostEnvironment();
        theme = env?.theme ?? null;
      }

      if (theme) {
        listener(theme);
      }
    };

    cs.addEventListener(THEME_COLOR_CHANGED_EVENT, handler);

    let removed = false;
    return () => {
      if (removed) {
        return;
      }
      removed = true;
      cs.removeEventListener(THEME_COLOR_CHANGED_EVENT, handler);
    };
  }
}
