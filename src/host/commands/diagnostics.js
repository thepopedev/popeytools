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
