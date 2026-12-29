/**
 * JSON-serializable RPC contract types shared between the UI panel
 * and the ExtendScript host layer.
 *
 * Keep all types strictly JSON-serializable and free of browser-specific
 * or After Effects-specific runtime APIs.
 */

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | { readonly [key: string]: JsonValue }
  | ReadonlyArray<JsonValue>;

export type HostErrorCode =
  | "HOST_NOT_INITIALIZED"
  | "EVALSCRIPT_FAILURE"
  | "TIMEOUT"
  | "INVALID_JSON"
  | "UNKNOWN_COMMAND"
  | "NO_ACTIVE_COMP"
  | "NO_SELECTION"
  | "AE_API_ERROR"
  | "SIMULATED_ERROR"
  | "BRIDGE_UNAVAILABLE"
  | "INVALID_REQUEST"
  | "HOST_EXECUTION_ERROR"
  | "CANCELLED"
  | "UNKNOWN_ERROR";

export interface HostError {
  readonly code: HostErrorCode;
  readonly message: string;
  readonly details?: JsonValue;
  readonly line?: number;
  readonly source?: string;
}

export interface RpcRequest<TPayload extends JsonValue = JsonValue> {
  readonly id: string;
  readonly command: string;
  readonly payload?: TPayload;
}

export interface RpcSuccessResponse<TData extends JsonValue = JsonValue> {
  readonly id: string;
  readonly ok: true;
  readonly data: TData;
}

export interface RpcErrorResponse {
  readonly id: string;
  readonly ok: false;
  readonly error: HostError;
}

export type RpcResponse<TData extends JsonValue = JsonValue> =
  | RpcSuccessResponse<TData>
  | RpcErrorResponse;
