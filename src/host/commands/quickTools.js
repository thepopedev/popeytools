/**
 * Motion Suite — Quick Tools RPC command module.
 *
 * Registers:
 *   - quickTools.createLayer
 *   - quickTools.createComp
 *   - quickTools.mirror
 *   - quickTools.freezeFrame
 *   - quickTools.applyEffect
 *   - quickTools.align
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  if (!host.commands) {
    host.commands = {};
  }

  function requireEngine() {
    if (!host.quickTools) {
      throw new Error("Host quickTools engine is not initialized.");
    }
    return host.quickTools;
  }

  function handleCreateLayer(payload) {
    return requireEngine().createLayer(payload);
  }

  function handleCreateComp(payload) {
    return requireEngine().createComp(payload);
  }

  function handleMirror() {
    return requireEngine().mirror();
  }

  function handleFreezeFrame() {
    return requireEngine().freezeFrame();
  }

  function handleApplyEffect(payload) {
    return requireEngine().applyEffect(payload);
  }

  function handleAlign(payload) {
    return requireEngine().alignLayers(payload);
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
    registerOne("quickTools.createLayer", handleCreateLayer);
    registerOne("quickTools.createComp", handleCreateComp);
    registerOne("quickTools.mirror", handleMirror);
    registerOne("quickTools.freezeFrame", handleFreezeFrame);
    registerOne("quickTools.applyEffect", handleApplyEffect);
    registerOne("quickTools.align", handleAlign);
    return true;
  }

  host.commands.quickTools = {
    register: register,
    createLayer: handleCreateLayer,
    createComp: handleCreateComp,
    mirror: handleMirror,
    freezeFrame: handleFreezeFrame,
    applyEffect: handleApplyEffect,
    align: handleAlign
  };

  register();
})($.global);
