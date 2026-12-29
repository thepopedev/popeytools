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
