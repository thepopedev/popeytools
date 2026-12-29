/**
 * Motion Suite — Host initialization entry point.
 *
 * Expected build concatenation order (enforced by scripts/build-host.mjs in a later stage):
 *   1. src/host/lib/json2.js
 *   2. src/host/core/polyfills.js
 *   3. src/host/core/response.js
 *   4. src/host/core/context.js
 *   5. src/host/core/dispatcher.js
 *   6. src/host/core/easing.js
 *   7. src/host/core/quickTools.js
 *   8. src/host/commands/system.js
 *   9. src/host/commands/diagnostics.js
 *  10. src/host/commands/context.js
 *  11. src/host/commands/easing.js
 *  12. src/host/commands/quickTools.js
 *  13. src/host/entry.js
 *
 * Exposes a single global entry function for CEP CSInterface.evalScript:
 *   MotionSuite_dispatch(requestJsonString) -> responseJsonString
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  function escapeJsonString(input) {
    var str = String(input);
    var out = "";
    var i;
    var ch;
    var code;
    var hex;

    for (i = 0; i < str.length; i++) {
      ch = str.charAt(i);
      if (ch === "\\") {
        out += "\\\\";
      } else if (ch === "\"") {
        out += "\\\"";
      } else if (ch === "\b") {
        out += "\\b";
      } else if (ch === "\f") {
        out += "\\f";
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        code = str.charCodeAt(i);
        if (code < 0x20 || code === 0x2028 || code === 0x2029) {
          hex = code.toString(16);
          while (hex.length < 4) {
            hex = "0" + hex;
          }
          out += "\\u" + hex;
        } else {
          out += ch;
        }
      }
    }

    return out;
  }

  function fallbackError(code, message, id) {
    var safeId = escapeJsonString(typeof id === "string" ? id : "");
    var safeCode = escapeJsonString(code || "UNKNOWN_ERROR");
    var safeMsg = escapeJsonString(message || "Host initialization error");
    return "{\"id\":\"" + safeId + "\",\"ok\":false,\"error\":{\"code\":\"" + safeCode + "\",\"message\":\"" + safeMsg + "\"}}";
  }

  function isReady() {
    return Boolean(
      host &&
      host.JSON &&
      typeof host.JSON.parse === "function" &&
      typeof host.JSON.stringify === "function" &&
      host.utils &&
      host.response &&
      host.ERROR_CODES &&
      host.context &&
      host.dispatcher &&
      typeof host.dispatcher.dispatch === "function"
    );
  }

  function dispatchEntry(requestJson) {
    try {
      if (!isReady()) {
        return fallbackError("HOST_NOT_INITIALIZED", "Motion Suite host engine is not fully initialized.", "");
      }
      return host.dispatcher.dispatch(requestJson);
    } catch (err) {
      var msg = host.utils && typeof host.utils.getErrorMessage === "function"
        ? host.utils.getErrorMessage(err)
        : String(err);
      return fallbackError("HOST_EXECUTION_ERROR", msg, "");
    }
  }

  function registerLoadedCommands() {
    if (!host.commands || !host.dispatcher || typeof host.dispatcher.register !== "function") {
      return;
    }
    if (host.commands.system && typeof host.commands.system.register === "function") {
      host.commands.system.register();
    }
    if (host.commands.diagnostics && typeof host.commands.diagnostics.register === "function") {
      host.commands.diagnostics.register();
    }
    if (host.commands.context && typeof host.commands.context.register === "function") {
      host.commands.context.register();
    }
    if (host.commands.easing && typeof host.commands.easing.register === "function") {
      host.commands.easing.register();
    }
    if (host.commands.quickTools && typeof host.commands.quickTools.register === "function") {
      host.commands.quickTools.register();
    }
  }

  registerLoadedCommands();

  host.isInitialized = isReady;
  host.dispatch = dispatchEntry;

  // Single global entry function called by CEP CSInterface.evalScript
  root.MotionSuite_dispatch = dispatchEntry;
})($.global);
