/**
 * Motion Suite — Easing selection and temporal easing command module.
 *
 * Registers:
 *   - easing.getSelection (read-only)
 *   - easing.applyEase (mutating, single undo group)
 *   - easing.applyInterpolation (mutating, single undo group)
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  if (!host.commands) {
    host.commands = {};
  }

  var CMD_GET_SELECTION = "easing.getSelection";
  var CMD_APPLY_EASE = "easing.applyEase";
  var CMD_APPLY_INTERPOLATION = "easing.applyInterpolation";

  function handleGetSelection() {
    if (!host.easing || typeof host.easing.collectSelectionSummary !== "function") {
      throw new Error("Host easing engine is not initialized.");
    }
    return host.easing.collectSelectionSummary();
  }

  function handleApplyEase(payload) {
    if (!host.easing || typeof host.easing.applyEase !== "function") {
      throw new Error("Host easing engine is not initialized.");
    }
    return host.easing.applyEase(payload);
  }

  function handleApplyInterpolation(payload) {
    if (!host.easing || typeof host.easing.applyInterpolation !== "function") {
      throw new Error("Host easing engine is not initialized.");
    }
    return host.easing.applyInterpolation(payload);
  }

  function registerOne(name, handler) {
    if (typeof host.dispatcher.hasCommand === "function" && host.dispatcher.hasCommand(name)) {
      return true;
    }
    return host.dispatcher.register(name, handler);
  }

  function register() {
    if (!host.dispatcher || typeof host.dispatcher.register !== "function") {
      return false;
    }
    registerOne(CMD_GET_SELECTION, handleGetSelection);
    registerOne(CMD_APPLY_EASE, handleApplyEase);
    registerOne(CMD_APPLY_INTERPOLATION, handleApplyInterpolation);
    return true;
  }

  host.commands.easing = {
    register: register,
    getSelection: handleGetSelection,
    applyEase: handleApplyEase,
    applyInterpolation: handleApplyInterpolation
  };

  register();
})($.global);
