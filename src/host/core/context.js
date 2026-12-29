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
