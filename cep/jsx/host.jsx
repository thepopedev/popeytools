/* Motion Suite — Bundled ExtendScript Host (ES3) */
/* Generated deterministically by scripts/build-host.mjs. Do not edit directly. */

/* ===== BEGIN: src/host/lib/json2.js ===== */
/**
 * Motion Suite — ES3-safe JSON parser and stringifier.
 *
 * Inspired by Douglas Crockford's public-domain json2.js design, implemented
 * with a recursive-descent parser (no eval) and without mutating built-in
 * prototypes (Object, Array, String, Number, Boolean, Date).
 *
 * Attached to: $.global.MotionSuiteHost.JSON
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  function isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function padHex4(code) {
    var hex = code.toString(16);
    while (hex.length < 4) {
      hex = "0" + hex;
    }
    return "\\u" + hex;
  }

  function quoteString(str) {
    var out = "\"";
    var i;
    var ch;
    var code;

    for (i = 0; i < str.length; i++) {
      ch = str.charAt(i);
      if (ch === "\b") {
        out += "\\b";
      } else if (ch === "\f") {
        out += "\\f";
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else if (ch === "\"") {
        out += "\\\"";
      } else if (ch === "\\") {
        out += "\\\\";
      } else {
        code = str.charCodeAt(i);
        if (code < 0x20 || code === 0x2028 || code === 0x2029) {
          out += padHex4(code);
        } else {
          out += ch;
        }
      }
    }

    return out + "\"";
  }

  function stringifyValue(value, ancestors) {
    var type = typeof value;
    var i;
    var key;
    var parts;
    var item;
    var seen = ancestors || [];

    if (value === null || type === "undefined") {
      return "null";
    }

    if (type === "boolean") {
      return value ? "true" : "false";
    }

    if (type === "number") {
      return isFinite(value) ? String(value) : "null";
    }

    if (type === "string") {
      return quoteString(value);
    }

    if (type === "object") {
      for (i = 0; i < seen.length; i++) {
        if (seen[i] === value) {
          throw new Error("Cannot stringify circular structure.");
        }
      }

      if (typeof value.toJSON === "function") {
        seen.push(value);
        try {
          return stringifyValue(value.toJSON(), seen);
        } finally {
          seen.pop();
        }
      }

      seen.push(value);
      try {
        if (isArray(value)) {
          parts = [];
          for (i = 0; i < value.length; i++) {
            item = value[i];
            if (typeof item === "undefined" || typeof item === "function") {
              parts.push("null");
            } else {
              parts.push(stringifyValue(item, seen));
            }
          }
          return "[" + parts.join(",") + "]";
        }

        parts = [];
        for (key in value) {
          if (hasOwn(value, key)) {
            item = value[key];
            if (typeof item !== "undefined" && typeof item !== "function") {
              parts.push(quoteString(String(key)) + ":" + stringifyValue(item, seen));
            }
          }
        }
        return "{" + parts.join(",") + "}";
      } finally {
        seen.pop();
      }
    }

    return "null";
  }

  // Maximum allowed container nesting depth for parseJson() to prevent stack overflows.
  var MAX_PARSE_DEPTH = 64;

  function parseJson(source) {
    if (typeof source !== "string") {
      throw new Error("JSON input must be a string.");
    }

    var text = source;
    var at = 0;
    var ch = text.charAt(0);
    var depth = 0;

    function fail(msg) {
      throw new Error("Invalid JSON at position " + at + ": " + msg);
    }

    function next(expected) {
      if (expected && ch !== expected) {
        fail("expected '" + expected + "'");
      }
      at += 1;
      ch = at < text.length ? text.charAt(at) : "";
      return ch;
    }

    function skipWhitespace() {
      while (ch && (ch === " " || ch === "\t" || ch === "\n" || ch === "\r")) {
        next();
      }
    }

    function parseString() {
      var result = "";
      var hex;
      var i;
      var code;

      next("\"");
      while (ch) {
        if (ch === "\"") {
          next();
          return result;
        }
        if (ch === "\\") {
          next();
          if (ch === "\"") {
            result += "\"";
          } else if (ch === "\\") {
            result += "\\";
          } else if (ch === "/") {
            result += "/";
          } else if (ch === "b") {
            result += "\b";
          } else if (ch === "f") {
            result += "\f";
          } else if (ch === "n") {
            result += "\n";
          } else if (ch === "r") {
            result += "\r";
          } else if (ch === "t") {
            result += "\t";
          } else if (ch === "u") {
            hex = "";
            for (i = 0; i < 4; i++) {
              next();
              if (!ch) {
                fail("incomplete unicode escape");
              }
              hex += ch;
            }
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail("invalid unicode escape");
            }
            code = parseInt(hex, 16);
            result += String.fromCharCode(code);
          } else {
            fail("invalid escape character");
          }
          next();
        } else {
          if (ch.charCodeAt(0) < 0x20) {
            fail("unescaped control character in string");
          }
          result += ch;
          next();
        }
      }

      fail("unterminated string");
      return result;
    }

    function parseNumber() {
      var numStr = "";

      if (ch === "-") {
        numStr = "-";
        next();
      }

      if (ch === "0") {
        numStr += ch;
        next();
      } else if (ch >= "1" && ch <= "9") {
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      } else {
        fail("invalid number");
      }

      if (ch === ".") {
        numStr += ".";
        next();
        if (!(ch >= "0" && ch <= "9")) {
          fail("invalid fractional number");
        }
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      }

      if (ch === "e" || ch === "E") {
        numStr += ch;
        next();
        if (ch === "+" || ch === "-") {
          numStr += ch;
          next();
        }
        if (!(ch >= "0" && ch <= "9")) {
          fail("invalid exponent");
        }
        while (ch >= "0" && ch <= "9") {
          numStr += ch;
          next();
        }
      }

      var value = Number(numStr);
      if (!isFinite(value)) {
        fail("number out of range");
      }
      return value;
    }

    function parseWord() {
      if (ch === "t") {
        next("t");
        next("r");
        next("u");
        next("e");
        return true;
      }
      if (ch === "f") {
        next("f");
        next("a");
        next("l");
        next("s");
        next("e");
        return false;
      }
      if (ch === "n") {
        next("n");
        next("u");
        next("l");
        next("l");
        return null;
      }
      fail("unexpected token");
      return null;
    }

    var parseValue;

    function enterContainer() {
      depth += 1;
      if (depth > MAX_PARSE_DEPTH) {
        fail("maximum nesting depth (" + MAX_PARSE_DEPTH + ") exceeded");
      }
    }

    function leaveContainer() {
      depth -= 1;
    }

    function parseArray() {
      var arr = [];
      enterContainer();
      next("[");
      skipWhitespace();
      if (ch === "]") {
        next();
        leaveContainer();
        return arr;
      }
      while (ch) {
        arr.push(parseValue());
        skipWhitespace();
        if (ch === "]") {
          next();
          leaveContainer();
          return arr;
        }
        next(",");
        skipWhitespace();
      }
      fail("unterminated array");
      return arr;
    }

    function parseObject() {
      var obj = {};
      var key;
      enterContainer();
      next("{");
      skipWhitespace();
      if (ch === "}") {
        next();
        leaveContainer();
        return obj;
      }
      while (ch) {
        if (ch !== "\"") {
          fail("object key must be a string");
        }
        key = parseString();
        skipWhitespace();
        next(":");
        obj[key] = parseValue();
        skipWhitespace();
        if (ch === "}") {
          next();
          leaveContainer();
          return obj;
        }
        next(",");
        skipWhitespace();
      }
      fail("unterminated object");
      return obj;
    }

    parseValue = function () {
      skipWhitespace();
      if (ch === "{") {
        return parseObject();
      }
      if (ch === "[") {
        return parseArray();
      }
      if (ch === "\"") {
        return parseString();
      }
      if (ch === "-" || (ch >= "0" && ch <= "9")) {
        return parseNumber();
      }
      return parseWord();
    };

    var output = parseValue();
    skipWhitespace();
    if (ch) {
      fail("unexpected trailing characters");
    }
    return output;
  }

  host.JSON = {
    parse: parseJson,
    stringify: stringifyValue
  };
})($.global);
/* ===== END: src/host/lib/json2.js ===== */

/* ===== BEGIN: src/host/core/polyfills.js ===== */
/**
 * Motion Suite — Essential ES3-safe compatibility helpers.
 *
 * Helpers live under $.global.MotionSuiteHost.utils to avoid mutating
 * native built-in prototypes (Object, Array, String).
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  /**
   * Checks whether a value is an Array across ExtendScript realms.
   */
  function isArray(value) {
    return Object.prototype.toString.call(value) === "[object Array]";
  }

  /**
   * Checks own property existence without relying on obj.hasOwnProperty,
   * which can be shadowed by untrusted JSON object keys.
   */
  function hasOwn(obj, key) {
    if (obj === null || typeof obj !== "object") {
      return false;
    }
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /**
   * Trims leading and trailing ASCII whitespace (ES3 lacks String.prototype.trim).
   */
  function trim(str) {
    if (typeof str !== "string") {
      return "";
    }
    return str.replace(/^\s+|\s+$/g, "");
  }

  /**
   * Safe plain-object check excluding null and arrays.
   */
  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !isArray(value);
  }

  /**
   * Returns a string message from any thrown value in ExtendScript.
   */
  function getErrorMessage(err) {
    if (!err) {
      return "Unknown error";
    }
    if (typeof err === "string") {
      return err;
    }
    if (typeof err.message === "string" && err.message.length > 0) {
      return err.message;
    }
    if (typeof err.description === "string" && err.description.length > 0) {
      return err.description;
    }
    return String(err);
  }

  host.utils = {
    isArray: isArray,
    hasOwn: hasOwn,
    trim: trim,
    isPlainObject: isPlainObject,
    getErrorMessage: getErrorMessage
  };
})($.global);
/* ===== END: src/host/core/polyfills.js ===== */

/* ===== BEGIN: src/host/core/response.js ===== */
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
/* ===== END: src/host/core/response.js ===== */

/* ===== BEGIN: src/host/core/context.js ===== */
/**
 * Motion Suite — Read-only After Effects host context collection.
 *
 * Collects safe, read-only metadata matching src/shared/models/hostContext.ts.
 * Never mutates the active project, composition, or layer selection.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  function safeRead(fn, fallback) {
    try {
      var val = fn();
      return typeof val === "undefined" ? fallback : val;
    } catch (_err) {
      return fallback;
    }
  }

  function collectEnvironment() {
    var env = {};

    if (typeof app !== "undefined" && app) {
      env.appName = safeRead(function () {
        return typeof app.appName === "string" ? app.appName : "Adobe After Effects";
      }, "Adobe After Effects");
      env.appVersion = safeRead(function () {
        return typeof app.version === "string" ? app.version : String(app.version);
      }, undefined);
      env.appLocale = safeRead(function () {
        return typeof app.isoLanguage === "string" ? app.isoLanguage : undefined;
      }, undefined);
    }

    return env;
  }

  function isCompItem(item) {
    if (!item) {
      return false;
    }
    if (typeof CompItem !== "undefined" && item instanceof CompItem) {
      return true;
    }
    return false;
  }

  function getLayerType(layer) {
    if (!layer) {
      return undefined;
    }

    // Check specific subclasses before AVLayer so TextLayer/ShapeLayer are not misclassified.
    try {
      if (typeof TextLayer !== "undefined" && layer instanceof TextLayer) {
        return "TextLayer";
      }
      if (typeof ShapeLayer !== "undefined" && layer instanceof ShapeLayer) {
        return "ShapeLayer";
      }
      if (typeof CameraLayer !== "undefined" && layer instanceof CameraLayer) {
        return "CameraLayer";
      }
      if (typeof LightLayer !== "undefined" && layer instanceof LightLayer) {
        return "LightLayer";
      }
      if (typeof AVLayer !== "undefined" && layer instanceof AVLayer) {
        return "AVLayer";
      }
    } catch (err) {
      void err;
    }

    return undefined;
  }

  function collectLayerInfo(layer) {
    return {
      index: safeRead(function () { return Number(layer.index); }, -1),
      name: safeRead(function () { return String(layer.name); }, ""),
      matchName: safeRead(function () { return typeof layer.matchName === "string" ? layer.matchName : undefined; }, undefined),
      type: getLayerType(layer),
      enabled: safeRead(function () { return Boolean(layer.enabled); }, undefined),
      selected: safeRead(function () { return Boolean(layer.selected); }, undefined),
      locked: safeRead(function () { return Boolean(layer.locked); }, undefined),
      shy: safeRead(function () { return Boolean(layer.shy); }, undefined),
      inPoint: safeRead(function () { return typeof layer.inPoint === "number" ? layer.inPoint : undefined; }, undefined),
      outPoint: safeRead(function () { return typeof layer.outPoint === "number" ? layer.outPoint : undefined; }, undefined),
      startTime: safeRead(function () { return typeof layer.startTime === "number" ? layer.startTime : undefined; }, undefined)
    };
  }

  function collectActiveComp(project) {
    var item = safeRead(function () { return project.activeItem; }, null);
    if (!isCompItem(item)) {
      return null;
    }

    return {
      id: safeRead(function () { return typeof item.id === "number" ? item.id : undefined; }, undefined),
      name: safeRead(function () { return String(item.name); }, ""),
      width: safeRead(function () { return typeof item.width === "number" ? item.width : undefined; }, undefined),
      height: safeRead(function () { return typeof item.height === "number" ? item.height : undefined; }, undefined),
      pixelAspect: safeRead(function () { return typeof item.pixelAspect === "number" ? item.pixelAspect : undefined; }, undefined),
      frameRate: safeRead(function () { return typeof item.frameRate === "number" ? item.frameRate : undefined; }, undefined),
      duration: safeRead(function () { return typeof item.duration === "number" ? item.duration : undefined; }, undefined),
      currentTime: safeRead(function () { return typeof item.time === "number" ? item.time : undefined; }, undefined),
      numLayers: safeRead(function () { return typeof item.numLayers === "number" ? item.numLayers : undefined; }, undefined),
      workAreaStart: safeRead(function () { return typeof item.workAreaStart === "number" ? item.workAreaStart : undefined; }, undefined),
      workAreaDuration: safeRead(function () { return typeof item.workAreaDuration === "number" ? item.workAreaDuration : undefined; }, undefined)
    };
  }

  function collectSelectedLayers(project) {
    var item = safeRead(function () { return project.activeItem; }, null);
    var result = [];
    var layers;
    var i;

    if (!isCompItem(item)) {
      return result;
    }

    layers = safeRead(function () { return item.selectedLayers; }, null);
    if (!layers || typeof layers.length !== "number") {
      return result;
    }

    for (i = 0; i < layers.length; i++) {
      result.push(collectLayerInfo(layers[i]));
    }

    return result;
  }

  function collectSnapshot() {
    var project = null;
    var projectName = null;
    var hasUnsavedChanges;
    var activeComp = null;
    var selectedLayers = [];

    if (typeof app !== "undefined" && app) {
      project = safeRead(function () { return app.project; }, null);
    }

    if (project) {
      projectName = safeRead(function () {
        if (project.file && project.file.name) {
          return String(project.file.name);
        }
        return null;
      }, null);
      hasUnsavedChanges = safeRead(function () {
        return typeof project.dirty === "boolean" ? project.dirty : undefined;
      }, undefined);
      activeComp = collectActiveComp(project);
      selectedLayers = collectSelectedLayers(project);
    }

    return {
      environment: collectEnvironment(),
      hasProject: Boolean(project),
      projectName: projectName,
      hasUnsavedChanges: hasUnsavedChanges,
      activeComp: activeComp,
      selectedLayers: selectedLayers
    };
  }

  host.context = {
    collectEnvironment: collectEnvironment,
    collectSnapshot: collectSnapshot
  };
})($.global);
/* ===== END: src/host/core/context.js ===== */

/* ===== BEGIN: src/host/core/dispatcher.js ===== */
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
/* ===== END: src/host/core/dispatcher.js ===== */

/* ===== BEGIN: src/host/commands/system.js ===== */
/**
 * Motion Suite — Read-only system information command module.
 *
 * Registers:
 *   - system.getInfo
 *
 * Strictly read-only: never modifies the project, composition, layers,
 * or selection. Returns null for unavailable host properties.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  if (!host.commands) {
    host.commands = {};
  }

  var COMMAND_NAME = "system.getInfo";

  function getScriptEngineInfo() {
    var info = {
      extendScriptVersion: null,
      engineName: null
    };

    try {
      if (typeof $ !== "undefined" && $) {
        if (typeof $.version === "string" && $.version.length > 0) {
          info.extendScriptVersion = $.version;
        }
        if (typeof $.engineName === "string" && $.engineName.length > 0) {
          info.engineName = $.engineName;
        }
      }
    } catch (err) {
      // Leave unavailable fields as null.
      void err;
    }

    return info;
  }

  function handleGetInfo() {
    var snapshot = null;
    var env = null;
    var appName = null;
    var appVersion = null;
    var appLocale = null;
    var hasProject = false;
    var hasActiveComp = false;

    if (host.context && typeof host.context.collectSnapshot === "function") {
      try {
        snapshot = host.context.collectSnapshot();
      } catch (err) {
        void err;
        snapshot = null;
      }
    }

    if (snapshot && typeof snapshot === "object") {
      env = snapshot.environment && typeof snapshot.environment === "object" ? snapshot.environment : null;
      hasProject = Boolean(snapshot.hasProject);
      hasActiveComp = Boolean(snapshot.activeComp);
    }

    if (env) {
      appName = typeof env.appName === "string" && env.appName.length > 0 ? env.appName : null;
      appVersion = typeof env.appVersion === "string" && env.appVersion.length > 0 ? env.appVersion : null;
      appLocale = typeof env.appLocale === "string" && env.appLocale.length > 0 ? env.appLocale : null;
    }

    return {
      appName: appName,
      appVersion: appVersion,
      appLocale: appLocale,
      scriptEngine: getScriptEngineInfo(),
      hasActiveProject: hasProject,
      hasActiveComp: hasActiveComp
    };
  }

  function register() {
    if (!host.dispatcher || typeof host.dispatcher.register !== "function") {
      return false;
    }
    if (typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand(COMMAND_NAME)) {
      return true;
    }
    return host.dispatcher.register(COMMAND_NAME, handleGetInfo);
  }

  host.commands.system = {
    register: register,
    getInfo: handleGetInfo
  };

  register();
})($.global);
/* ===== END: src/host/commands/system.js ===== */

/* ===== BEGIN: src/host/commands/diagnostics.js ===== */
/**
 * Motion Suite — Read-only host diagnostics command module.
 *
 * Registers:
 *   - diagnostics.getInfo
 *
 * Reports internal engine readiness and module availability without
 * exposing local file paths, usernames, or sensitive system details.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  if (!host.commands) {
    host.commands = {};
  }

  var COMMAND_NAME = "diagnostics.getInfo";

  function getAppVersion() {
    try {
      if (typeof app !== "undefined" && app && typeof app.version !== "undefined" && app.version !== null) {
        return String(app.version);
      }
    } catch (err) {
      void err;
    }
    return null;
  }

  function getExtendScriptIndicators() {
    var hasDollar = false;
    var version = null;
    var engineName = null;
    var hasNativeJson;
    var nativeJson;

    try {
      hasDollar = typeof $ !== "undefined" && Boolean($);
      if (hasDollar) {
        if (typeof $.version === "string" && $.version.length > 0) {
          version = $.version;
        }
        if (typeof $.engineName === "string" && $.engineName.length > 0) {
          engineName = $.engineName;
        }
      }
    } catch (err) {
      void err;
    }

    try {
      nativeJson = root.JSON;
      hasNativeJson = Boolean(
        nativeJson &&
        typeof nativeJson.parse === "function" &&
        typeof nativeJson.stringify === "function"
      );
    } catch (jsonErr) {
      void jsonErr;
      hasNativeJson = false;
    }

    return {
      hasDollarGlobal: hasDollar,
      extendScriptVersion: version,
      engineName: engineName,
      hasNativeJson: hasNativeJson,
      hasHostAppGlobal: typeof app !== "undefined" && Boolean(app)
    };
  }

  function handleGetInfo() {
    var hasJsonParse = Boolean(host.JSON && typeof host.JSON.parse === "function");
    var hasJsonStringify = Boolean(host.JSON && typeof host.JSON.stringify === "function");
    var hasDispatcher = Boolean(host.dispatcher && typeof host.dispatcher.dispatch === "function");
    var hasUtils = Boolean(host.utils);
    var hasResponse = Boolean(host.response && typeof host.response.ok === "function" && typeof host.response.fail === "function");
    var hasErrorCodes = Boolean(host.ERROR_CODES);
    var hasContext = Boolean(host.context && typeof host.context.collectSnapshot === "function");
    var initialized = Boolean(host.isInitialized && host.isInitialized());

    return {
      initialized: initialized,
      appVersion: getAppVersion(),
      modules: {
        json: hasJsonParse && hasJsonStringify,
        utils: hasUtils,
        response: hasResponse,
        errorCodes: hasErrorCodes,
        context: hasContext,
        dispatcher: hasDispatcher
      },
      json: {
        parseAvailable: hasJsonParse,
        stringifyAvailable: hasJsonStringify
      },
      dispatcher: {
        available: hasDispatcher,
        hasSystemGetInfo: Boolean(hasDispatcher && typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand("system.getInfo")),
        hasDiagnosticsGetInfo: Boolean(hasDispatcher && typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand(COMMAND_NAME))
      },
      extendScript: getExtendScriptIndicators()
    };
  }

  function register() {
    if (!host.dispatcher || typeof host.dispatcher.register !== "function") {
      return false;
    }
    if (typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand(COMMAND_NAME)) {
      return true;
    }
    return host.dispatcher.register(COMMAND_NAME, handleGetInfo);
  }

  host.commands.diagnostics = {
    register: register,
    getInfo: handleGetInfo
  };

  register();
})($.global);
/* ===== END: src/host/commands/diagnostics.js ===== */

/* ===== BEGIN: src/host/commands/context.js ===== */
/**
 * Motion Suite — Read-only host context snapshot command module.
 *
 * Registers:
 *   - context.getSnapshot
 *
 * Strictly read-only: creates no undo groups and never modifies the
 * active project, composition, layers, or selection.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  if (!host.commands) {
    host.commands = {};
  }

  var COMMAND_NAME = "context.getSnapshot";

  function handleGetSnapshot() {
    if (!host.context || typeof host.context.collectSnapshot !== "function") {
      throw new Error("Host context collector is not initialized.");
    }
    return host.context.collectSnapshot();
  }

  function register() {
    if (!host.dispatcher || typeof host.dispatcher.register !== "function") {
      return false;
    }
    if (typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand(COMMAND_NAME)) {
      return true;
    }
    return host.dispatcher.register(COMMAND_NAME, handleGetSnapshot);
  }

  host.commands.context = {
    register: register,
    getSnapshot: handleGetSnapshot
  };

  register();
})($.global);
/* ===== END: src/host/commands/context.js ===== */

/* ===== BEGIN: src/host/entry.js ===== */
/**
 * Motion Suite — Host initialization entry point.
 *
 * Expected build concatenation order (enforced by scripts/build-host.mjs in a later stage):
 *   1. src/host/lib/json2.js
 *   2. src/host/core/polyfills.js
 *   3. src/host/core/response.js
 *   4. src/host/core/context.js
 *   5. src/host/core/dispatcher.js
 *   6. src/host/commands/system.js
 *   7. src/host/commands/diagnostics.js
 *   8. src/host/commands/context.js
 *   9. src/host/entry.js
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
  }

  registerLoadedCommands();

  host.isInitialized = isReady;
  host.dispatch = dispatchEntry;

  // Single global entry function called by CEP CSInterface.evalScript
  root.MotionSuite_dispatch = dispatchEntry;
})($.global);
/* ===== END: src/host/entry.js ===== */
