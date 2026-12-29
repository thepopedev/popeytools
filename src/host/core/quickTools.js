/**
 * Motion Suite — Quick Tools ExtendScript ES3 host engine.
 *
 * Implements project-modifying operations with strict allowlists,
 * preflight validation, single undo groups, and honest per-target reporting.
 *
 * Note: An After Effects undo group groups completed edits into one Ctrl+Z
 * entry; it does NOT automatically roll back partially completed mutations.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;

  // Authoritative host-only allowlist mapping QuickEffectId -> AE matchName.
  // Never accept arbitrary matchName strings from the UI.
  var EFFECT_MATCH_NAMES = {
    dropShadow: "ADBE Drop Shadow",
    curves: "ADBE CurvesCustom",
    fill: "ADBE Fill",
    blur: "ADBE Gaussian Blur 2"
  };

  var EFFECT_DISPLAY_NAMES = {
    dropShadow: "Drop Shadow",
    curves: "Curves",
    fill: "Fill",
    blur: "Gaussian Blur"
  };

  function safeRead(fn, fallback) {
    try {
      var val = fn();
      return typeof val === "undefined" ? fallback : val;
    } catch (err) {
      void err;
      return fallback;
    }
  }

  function hasOwn(obj, key) {
    if (!obj || typeof obj !== "object") {
      return false;
    }
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function getErrorMessage(err) {
    if (host.utils && typeof host.utils.getErrorMessage === "function") {
      return host.utils.getErrorMessage(err);
    }
    if (err && typeof err.message === "string") {
      return err.message;
    }
    return String(err);
  }

  function makeIssue(layer, reason) {
    var issue = { reason: reason };
    if (layer && typeof layer === "object") {
      var idx = safeRead(function () { return layer.index; }, undefined);
      var name = safeRead(function () { return layer.name; }, undefined);
      if (typeof idx === "number") {
        issue.layerIndex = idx;
      }
      if (typeof name === "string" && name.length > 0) {
        issue.layerName = name;
      }
    }
    return issue;
  }

  function isCompItem(item) {
    if (!item) {
      return false;
    }
    try {
      if (typeof CompItem !== "undefined" && item instanceof CompItem) {
        return true;
      }
    } catch (err) {
      void err;
    }
    return false;
  }

  function getActiveComp() {
    if (typeof app === "undefined" || !app) {
      return null;
    }
    var project = safeRead(function () { return app.project; }, null);
    if (!project) {
      return null;
    }
    var item = safeRead(function () { return project.activeItem; }, null);
    return isCompItem(item) ? item : null;
  }

  function getTopSelectedLayer(comp) {
    var selected = safeRead(function () { return comp.selectedLayers; }, null);
    if (!selected || typeof selected.length !== "number" || selected.length === 0) {
      return null;
    }
    var top = selected[0];
    var i;
    var topIdx = safeRead(function () { return top.index; }, 999999);
    var curIdx;
    for (i = 1; i < selected.length; i++) {
      curIdx = safeRead(function () { return selected[i].index; }, 999999);
      if (curIdx < topIdx) {
        top = selected[i];
        topIdx = curIdx;
      }
    }
    return top;
  }

  function selectOnlyLayer(comp, targetLayer) {
    if (!targetLayer) {
      return;
    }
    var selected = safeRead(function () { return comp.selectedLayers; }, null);
    var i;
    if (selected && typeof selected.length === "number") {
      for (i = 0; i < selected.length; i++) {
        try {
          selected[i].selected = false;
        } catch (err) {
          void err;
        }
      }
    }
    try {
      targetLayer.selected = true;
    } catch (selErr) {
      void selErr;
    }
  }

  function runInUndoGroup(label, fn) {
    var hasUndo = typeof app !== "undefined" && app &&
      typeof app.beginUndoGroup === "function" &&
      typeof app.endUndoGroup === "function";

    if (hasUndo) {
      app.beginUndoGroup(label);
    }

    try {
      return fn();
    } finally {
      if (hasUndo) {
        app.endUndoGroup();
      }
    }
  }

  function isValidLayerKind(kind) {
    return kind === "null" || kind === "adjustment" || kind === "solid" || kind === "camera" || kind === "shape";
  }

  function createLayer(payload) {
    if (!payload || typeof payload !== "object" || !isValidLayerKind(payload.kind)) {
      throw new Error("Invalid layer kind: expected 'null', 'adjustment', 'solid', 'camera', or 'shape'.");
    }

    var comp = getActiveComp();
    if (!comp) {
      throw new Error("NO_ACTIVE_COMP: No active composition.");
    }

    var kind = payload.kind;
    var topSelected = getTopSelectedLayer(comp);
    var labelMap = {
      "null": "Motion Suite: New Null Layer",
      adjustment: "Motion Suite: New Adjustment Layer",
      solid: "Motion Suite: New Solid Layer",
      camera: "Motion Suite: New Camera",
      shape: "Motion Suite: New Shape Layer"
    };

    var created = runInUndoGroup(labelMap[kind], function () {
      var layers = comp.layers;
      var newLayer = null;
      var width = safeRead(function () { return comp.width; }, 1920);
      var height = safeRead(function () { return comp.height; }, 1080);
      var par = safeRead(function () { return comp.pixelAspect; }, 1);
      var dur = safeRead(function () { return comp.duration; }, 10);

      if (kind === "null") {
        newLayer = layers.addNull(dur);
      } else if (kind === "adjustment") {
        newLayer = layers.addSolid([1, 1, 1], "Adjustment Layer", width, height, par, dur);
        newLayer.adjustmentLayer = true;
      } else if (kind === "solid") {
        // Neutral mid-gray default as approved.
        newLayer = layers.addSolid([0.5, 0.5, 0.5], "Solid", width, height, par, dur);
      } else if (kind === "camera") {
        newLayer = layers.addCamera("Camera 1", [width / 2, height / 2]);
      } else if (kind === "shape") {
        newLayer = layers.addShape();
      }

      if (newLayer && topSelected && typeof newLayer.moveBefore === "function") {
        try {
          newLayer.moveBefore(topSelected);
        } catch (moveErr) {
          void moveErr;
        }
      }

      selectOnlyLayer(comp, newLayer);
      return newLayer;
    });

    var createdName = safeRead(function () { return String(created.name); }, kind);
    return {
      appliedCount: created ? 1 : 0,
      skippedCount: 0,
      failedCount: created ? 0 : 1,
      skipped: [],
      failed: created ? [] : [makeIssue(null, "Failed to create layer.")],
      createdName: createdName
    };
  }

  function createComp(payload) {
    if (typeof app === "undefined" || !app || !app.project || !app.project.items) {
      throw new Error("No open project. Open a project before creating a composition.");
    }

    var matchActive = Boolean(payload && typeof payload === "object" && payload.matchActiveComp === true);
    var activeComp = matchActive ? getActiveComp() : null;

    var width = activeComp ? safeRead(function () { return activeComp.width; }, 1920) : 1920;
    var height = activeComp ? safeRead(function () { return activeComp.height; }, 1080) : 1080;
    var par = activeComp ? safeRead(function () { return activeComp.pixelAspect; }, 1) : 1;
    var dur = activeComp ? safeRead(function () { return activeComp.duration; }, 10) : 10;
    var fps = activeComp ? safeRead(function () { return activeComp.frameRate; }, 30) : 30;
    var name = "Comp 1";

    var newComp = runInUndoGroup("Motion Suite: New Composition", function () {
      var comp = app.project.items.addComp(name, width, height, par, dur, fps);
      if (comp && typeof comp.openInViewer === "function") {
        try {
          comp.openInViewer();
        } catch (openErr) {
          void openErr;
        }
      }
      return comp;
    });

    var createdName = safeRead(function () { return String(newComp.name); }, name);
    return {
      appliedCount: newComp ? 1 : 0,
      skippedCount: 0,
      failedCount: newComp ? 0 : 1,
      skipped: [],
      failed: newComp ? [] : [makeIssue(null, "Failed to create composition.")],
      createdName: createdName
    };
  }

  function cloneScaleWithFlippedX(val) {
    if (!val || typeof val !== "object" || typeof val.length !== "number" || val.length < 2) {
      return null;
    }
    if (typeof val[0] !== "number" || !isFinite(val[0])) {
      return null;
    }
    var next = [];
    var i;
    next.push(val[0] * -1);
    for (i = 1; i < val.length; i++) {
      next.push(val[i]);
    }
    return next;
  }

  function getScaleProperty(layer) {
    var transform = safeRead(function () { return layer.property("ADBE Transform Group"); }, null);
    if (transform && typeof transform.property === "function") {
      var s = safeRead(function () { return transform.property("ADBE Scale"); }, null);
      if (s) {
        return s;
      }
    }
    return safeRead(function () { return layer.scale; }, null);
  }

  function mirror() {
    var comp = getActiveComp();
    if (!comp) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_ACTIVE_COMP: No active composition.")],
        failed: []
      };
    }

    var selected = safeRead(function () { return comp.selectedLayers; }, null);
    if (!selected || typeof selected.length !== "number" || selected.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_SELECTION: No layers selected.")],
        failed: []
      };
    }

    var plan = [];
    var skipped = [];
    var i;
    var layer;
    var scaleProp;
    var locked;
    var exprEnabled;
    var numKeys;

    for (i = 0; i < selected.length; i++) {
      layer = selected[i];
      locked = safeRead(function () { return Boolean(layer.locked); }, false);
      if (locked) {
        skipped.push(makeIssue(layer, "Layer is locked."));
        continue;
      }

      scaleProp = getScaleProperty(layer);
      if (!scaleProp) {
        skipped.push(makeIssue(layer, "Layer does not have a Scale property."));
        continue;
      }

      exprEnabled = safeRead(function () { return Boolean(scaleProp.expressionEnabled); }, false);
      if (exprEnabled) {
        skipped.push(makeIssue(layer, "Scale is expression-driven; skipped to avoid overwriting."));
        continue;
      }

      numKeys = safeRead(function () { return scaleProp.numKeys; }, 0);
      if (typeof numKeys !== "number") {
        numKeys = 0;
      }

      plan.push({
        layer: layer,
        scaleProp: scaleProp,
        numKeys: numKeys
      });
    }

    if (plan.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: skipped.length,
        failedCount: 0,
        skipped: skipped,
        failed: []
      };
    }

    var appliedCount = 0;
    var failed = [];

    runInUndoGroup("Motion Suite: Mirror Layers", function () {
      var p;
      var target;
      var k;
      var curVal;
      var nextVal;
      var inInterp;
      var outInterp;
      var inEase;
      var outEase;
      var hasInterp;
      var hasEase;

      for (p = 0; p < plan.length; p++) {
        target = plan[p];
        try {
          if (target.numKeys > 0) {
            for (k = 1; k <= target.numKeys; k++) {
              curVal = target.scaleProp.keyValue(k);
              nextVal = cloneScaleWithFlippedX(curVal);
              if (!nextVal) {
                throw new Error("Invalid keyframed Scale value at key " + k + ".");
              }

              hasInterp = typeof target.scaleProp.keyInInterpolationType === "function" &&
                typeof target.scaleProp.keyOutInterpolationType === "function" &&
                typeof target.scaleProp.setInterpolationTypeAtKey === "function";
              if (hasInterp) {
                inInterp = safeRead(function () { return target.scaleProp.keyInInterpolationType(k); }, undefined);
                outInterp = safeRead(function () { return target.scaleProp.keyOutInterpolationType(k); }, undefined);
              }

              hasEase = typeof target.scaleProp.keyInTemporalEase === "function" &&
                typeof target.scaleProp.keyOutTemporalEase === "function" &&
                typeof target.scaleProp.setTemporalEaseAtKey === "function";
              if (hasEase) {
                inEase = safeRead(function () { return target.scaleProp.keyInTemporalEase(k); }, undefined);
                outEase = safeRead(function () { return target.scaleProp.keyOutTemporalEase(k); }, undefined);
              }

              target.scaleProp.setValueAtKey(k, nextVal);

              if (hasInterp && typeof inInterp !== "undefined" && typeof outInterp !== "undefined") {
                try {
                  target.scaleProp.setInterpolationTypeAtKey(k, inInterp, outInterp);
                } catch (iErr) {
                  void iErr;
                }
              }
              if (hasEase && inEase && outEase) {
                try {
                  target.scaleProp.setTemporalEaseAtKey(k, inEase, outEase);
                } catch (eErr) {
                  void eErr;
                }
              }
            }
          } else {
            curVal = target.scaleProp.value;
            nextVal = cloneScaleWithFlippedX(curVal);
            if (!nextVal) {
              throw new Error("Invalid static Scale value.");
            }
            target.scaleProp.setValue(nextVal);
          }
          appliedCount += 1;
        } catch (err) {
          failed.push(makeIssue(target.layer, getErrorMessage(err)));
        }
      }
    });

    return {
      appliedCount: appliedCount,
      skippedCount: skipped.length,
      failedCount: failed.length,
      skipped: skipped,
      failed: failed
    };
  }

  function freezeFrame() {
    var comp = getActiveComp();
    if (!comp) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_ACTIVE_COMP: No active composition.")],
        failed: []
      };
    }

    var selected = safeRead(function () { return comp.selectedLayers; }, null);
    if (!selected || typeof selected.length !== "number" || selected.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_SELECTION: No layers selected.")],
        failed: []
      };
    }

    if (typeof KeyframeInterpolationType === "undefined") {
      throw new Error("KeyframeInterpolationType enum is not available in this host environment.");
    }

    var compTime = safeRead(function () { return comp.time; }, undefined);
    if (typeof compTime !== "number" || !isFinite(compTime)) {
      throw new Error("Unable to read current composition time.");
    }

    var plan = [];
    var skipped = [];
    var i;
    var layer;
    var locked;
    var canRemap;
    var alreadyRemapped;

    for (i = 0; i < selected.length; i++) {
      layer = selected[i];
      locked = safeRead(function () { return Boolean(layer.locked); }, false);
      if (locked) {
        skipped.push(makeIssue(layer, "Layer is locked."));
        continue;
      }

      canRemap = safeRead(function () { return Boolean(layer.canSetTimeRemapEnabled); }, false);
      if (!canRemap) {
        skipped.push(makeIssue(layer, "Layer does not support Time Remap."));
        continue;
      }

      alreadyRemapped = safeRead(function () { return Boolean(layer.timeRemapEnabled); }, false);
      if (alreadyRemapped) {
        skipped.push(makeIssue(layer, "Layer already has Time Remap enabled; skipped to preserve existing animation."));
        continue;
      }

      plan.push(layer);
    }

    if (plan.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: skipped.length,
        failedCount: 0,
        skipped: skipped,
        failed: []
      };
    }

    var appliedCount = 0;
    var failed = [];

    runInUndoGroup("Motion Suite: Freeze Frame", function () {
      var p;
      var target;
      var tr;
      var frozenSourceTime;
      var anchorTime;
      var holdKeyIndex;
      var k;

      for (p = 0; p < plan.length; p++) {
        target = plan[p];
        try {
          target.timeRemapEnabled = true;
          tr = safeRead(function () { return target.property("ADBE Time Remapping"); }, null);
          if (!tr) {
            throw new Error("Unable to access ADBE Time Remapping property after enabling.");
          }

          // Sample pre-expression source time at current composition time so
          // startTime and stretch are respected automatically by AE.
          frozenSourceTime = tr.valueAtTime(compTime, true);
          if (typeof frozenSourceTime !== "number" || !isFinite(frozenSourceTime)) {
            throw new Error("Unable to evaluate source time at current composition time.");
          }

          anchorTime = safeRead(function () { return target.inPoint; }, compTime);
          if (typeof anchorTime !== "number" || !isFinite(anchorTime)) {
            anchorTime = compTime;
          }

          tr.setValueAtTime(anchorTime, frozenSourceTime);
          holdKeyIndex = typeof tr.nearestKeyIndex === "function" ? tr.nearestKeyIndex(anchorTime) : 1;

          // Remove default generated keys so the entire visible layer holds
          // the single captured source frame.
          for (k = tr.numKeys; k >= 1; k--) {
            if (k !== holdKeyIndex && typeof tr.removeKey === "function") {
              tr.removeKey(k);
            }
          }

          if (tr.numKeys >= 1 && typeof tr.setInterpolationTypeAtKey === "function") {
            tr.setInterpolationTypeAtKey(1, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
          }

          appliedCount += 1;
        } catch (err) {
          failed.push(makeIssue(target, getErrorMessage(err)));
        }
      }
    });

    return {
      appliedCount: appliedCount,
      skippedCount: skipped.length,
      failedCount: failed.length,
      skipped: skipped,
      failed: failed
    };
  }

  function applyEffect(payload) {
    if (!payload || typeof payload !== "object" || !hasOwn(EFFECT_MATCH_NAMES, payload.effect)) {
      throw new Error("Invalid effect ID: expected 'dropShadow', 'curves', 'fill', or 'blur'.");
    }

    var effectId = payload.effect;
    var matchName = EFFECT_MATCH_NAMES[effectId];
    var displayName = EFFECT_DISPLAY_NAMES[effectId];

    var comp = getActiveComp();
    if (!comp) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_ACTIVE_COMP: No active composition.")],
        failed: []
      };
    }

    var selected = safeRead(function () { return comp.selectedLayers; }, null);
    if (!selected || typeof selected.length !== "number" || selected.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: 1,
        failedCount: 0,
        skipped: [makeIssue(null, "NO_SELECTION: No layers selected.")],
        failed: []
      };
    }

    var plan = [];
    var skipped = [];
    var i;
    var layer;
    var locked;
    var parade;
    var canAdd;

    for (i = 0; i < selected.length; i++) {
      layer = selected[i];
      locked = safeRead(function () { return Boolean(layer.locked); }, false);
      if (locked) {
        skipped.push(makeIssue(layer, "Layer is locked."));
        continue;
      }

      parade = safeRead(function () { return layer.property("ADBE Effect Parade"); }, null);
      if (!parade || typeof parade.addProperty !== "function") {
        skipped.push(makeIssue(layer, "Layer does not support effects."));
        continue;
      }

      canAdd = typeof parade.canAddProperty === "function"
        ? safeRead(function () { return Boolean(parade.canAddProperty(matchName)); }, false)
        : true;
      if (!canAdd) {
        skipped.push(makeIssue(layer, "Effect '" + displayName + "' cannot be added to this layer."));
        continue;
      }

      plan.push({ layer: layer, parade: parade });
    }

    if (plan.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: skipped.length,
        failedCount: 0,
        skipped: skipped,
        failed: []
      };
    }

    var appliedCount = 0;
    var failed = [];

    runInUndoGroup("Motion Suite: Apply " + displayName, function () {
      var p;
      var target;
      for (p = 0; p < plan.length; p++) {
        target = plan[p];
        try {
          target.parade.addProperty(matchName);
          appliedCount += 1;
        } catch (err) {
          failed.push(makeIssue(target.layer, getErrorMessage(err)));
        }
      }
    });

    return {
      appliedCount: appliedCount,
      skippedCount: skipped.length,
      failedCount: failed.length,
      skipped: skipped,
      failed: failed
    };
  }

  host.quickTools = {
    createLayer: createLayer,
    createComp: createComp,
    mirror: mirror,
    freezeFrame: freezeFrame,
    applyEffect: applyEffect
  };
})($.global);
