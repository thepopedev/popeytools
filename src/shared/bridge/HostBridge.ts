import type { HostEnvironment, HostThemeInfo } from "../models/hostContext";
import type { JsonValue, RpcResponse } from "./rpcTypes";

export type BridgeRuntime = "cep" | "uxp" | "mock";

export type ThemeChangeListener = (theme: HostThemeInfo) => void;

export type UnsubscribeFn = () => void;

/**
 * Abstract host bridge contract decoupling the UI from any specific
 * Adobe extensibility runtime (CEP, UXP, or local mock).
 */
export interface IHostBridge {
  readonly runtime: BridgeRuntime;
  isReady(): boolean;
  invoke<
    TData extends JsonValue = JsonValue,
    TPayload extends JsonValue = JsonValue,
  >(
    command: string,
    payload?: TPayload,
  ): Promise<RpcResponse<TData>>;
  getHostEnvironment(): HostEnvironment | null;
  onThemeChanged(listener: ThemeChangeListener): UnsubscribeFn;
}
