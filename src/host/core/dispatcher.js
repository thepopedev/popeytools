/**
 * Motion Suite — Command registry and RPC dispatcher.
 *
 * Parses JSON requests safely, validates structure, dispatches registered
 * commands only, and catches runtime errors into standardized responses.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  // Preserve existing registrations if dispatcher.js is evaluated more than once.
  if (!host._commands || typeof host._commands !== "object") {
    host._commands = {};
  }
  var commands = host._commands;

  function registerCommand(name, handler) {
    if (typeof name !== "string" || name.length === 0) {
      return false;
    }
    if (typeof handler !== "function") {
      return false;
    }
    commands[name] = handler;
    return true;
  }

  function hasCommand(name) {
    if (!host.utils || typeof host.utils.hasOwn !== "function") {
      return Object.prototype.hasOwnProperty.call(commands, name);
    }
    return host.utils.hasOwn(commands, name);
  }

  function escapeFallbackString(input) {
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

  function safeFallbackError(id, code, message) {
    var safeId = escapeFallbackString(typeof id === "string" ? id : "");
    var safeCode = escapeFallbackString(code || "HOST_EXECUTION_ERROR");
    var safeMsg = escapeFallbackString(message || "Unknown host error");
    return "{\"id\":\"" + safeId + "\",\"ok\":false,\"error\":{\"code\":\"" + safeCode + "\",\"message\":\"" + safeMsg + "\"}}";
  }

  function safeStringifyError(resp, id, code, message, extra) {
    try {
      return resp.stringify(resp.fail(id, code, message, extra));
    } catch (serializeErr) {
      var primaryMsg = host.utils ? host.utils.getErrorMessage(serializeErr) : String(serializeErr);
      var combined = message ? (message + " (response serialization also failed: " + primaryMsg + ")") : primaryMsg;
      return safeFallbackError(id, code, combined);
    }
  }

  function dispatch(rawRequest) {
    var resp = host.response;
    var codes = host.ERROR_CODES;
    var utils = host.utils;
    var request;
    var requestId = "";
    var commandName;
    var payload;
    var handler;
    var result;
    var errMsg;

    if (!resp || !codes || !host.JSON || typeof host.JSON.parse !== "function") {
      return safeFallbackError("", "HOST_NOT_INITIALIZED", "Host engine modules are not initialized.");
    }

    if (typeof rawRequest !== "string" || (utils ? utils.trim(rawRequest).length === 0 : rawRequest.length === 0)) {
      return safeStringifyError(resp, "", codes.INVALID_REQUEST, "Request payload must be a non-empty JSON string.");
    }

    try {
      request = host.JSON.parse(rawRequest);
    } catch (parseErr) {
      errMsg = utils ? utils.getErrorMessage(parseErr) : String(parseErr);
      return safeStringifyError(resp, "", codes.INVALID_JSON, errMsg);
    }

    if (!request || typeof request !== "object" || (utils && !utils.isPlainObject(request))) {
      return safeStringifyError(resp, "", codes.INVALID_REQUEST, "RPC request must be a JSON object.");
    }

    if (typeof request.id === "string") {
      requestId = request.id;
    }

    if (typeof request.command !== "string" || request.command.length === 0) {
      return safeStringifyError(resp, requestId, codes.INVALID_REQUEST, "RPC request must include a non-empty command string.");
    }

    commandName = request.command;
    payload = typeof request.payload === "undefined" ? null : request.payload;

    if (!hasCommand(commandName)) {
      return safeStringifyError(resp, requestId, codes.UNKNOWN_COMMAND, "Unknown host command: " + commandName);
    }

    handler = commands[commandName];

    try {
      result = handler(payload, {
        id: requestId,
        command: commandName,
        host: host
      });
      return resp.stringify(resp.ok(requestId, result));
    } catch (execErr) {
      errMsg = utils ? utils.getErrorMessage(execErr) : String(execErr);
      var extra = {};
      if (execErr && typeof execErr.line === "number") {
        extra.line = execErr.line;
      }
      if (execErr && typeof execErr.fileName === "string") {
        extra.source = execErr.fileName;
      }
      return safeStringifyError(resp, requestId, codes.HOST_EXECUTION_ERROR, errMsg, extra);
    }
  }

  host.dispatcher = {
    register: registerCommand,
    hasCommand: hasCommand,
    dispatch: dispatch
  };
})($.global);
