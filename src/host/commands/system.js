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
