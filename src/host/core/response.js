/**
 * Motion Suite — Standardized RPC response helpers.
 *
 * Mirrors the shared contract in src/shared/bridge/rpcTypes.ts:
 * - Success: { id: string, ok: true, data: JsonValue }
 * - Error:   { id: string, ok: false, error: { code, message, details?, line?, source? } }
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  var ERROR_CODES = {
    HOST_NOT_INITIALIZED: "HOST_NOT_INITIALIZED",
    EVALSCRIPT_FAILURE: "EVALSCRIPT_FAILURE",
    TIMEOUT: "TIMEOUT",
    INVALID_JSON: "INVALID_JSON",
    UNKNOWN_COMMAND: "UNKNOWN_COMMAND",
    NO_ACTIVE_COMP: "NO_ACTIVE_COMP",
    NO_SELECTION: "NO_SELECTION",
    AE_API_ERROR: "AE_API_ERROR",
    SIMULATED_ERROR: "SIMULATED_ERROR",
    BRIDGE_UNAVAILABLE: "BRIDGE_UNAVAILABLE",
    INVALID_REQUEST: "INVALID_REQUEST",
    HOST_EXECUTION_ERROR: "HOST_EXECUTION_ERROR",
    CANCELLED: "CANCELLED",
    UNKNOWN_ERROR: "UNKNOWN_ERROR"
  };

  function normalizeId(id) {
    if (typeof id === "string" && id.length > 0) {
      return id;
    }
    return "";
  }

  function ok(id, data) {
    return {
      id: normalizeId(id),
      ok: true,
      data: typeof data === "undefined" ? null : data
    };
  }

  function fail(id, code, message, extra) {
    var errorObj = {
      code: code || ERROR_CODES.UNKNOWN_ERROR,
      message: typeof message === "string" && message.length > 0 ? message : "Unknown host error"
    };

    if (extra && typeof extra === "object") {
      if (typeof extra.details !== "undefined") {
        errorObj.details = extra.details;
      }
      if (typeof extra.line === "number") {
        errorObj.line = extra.line;
      }
      if (typeof extra.source === "string") {
        errorObj.source = extra.source;
      }
    }

    return {
      id: normalizeId(id),
      ok: false,
      error: errorObj
    };
  }

  function stringifyResponse(resp) {
    if (host.JSON && typeof host.JSON.stringify === "function") {
      return host.JSON.stringify(resp);
    }
    return "{\"id\":\"\",\"ok\":false,\"error\":{\"code\":\"HOST_NOT_INITIALIZED\",\"message\":\"Host JSON serializer is not available.\"}}";
  }

  host.ERROR_CODES = ERROR_CODES;
  host.response = {
    ok: ok,
    fail: fail,
    stringify: stringifyResponse
  };
})($.global);
