/**
 * Motion Suite — Read-only ExtendScript ES3 easing inspection engine.
 *
 * Inspects the active composition's selected properties and keyframes,
 * classifying each candidate as eligible or skipped with an explicit reason.
 * Never mutates any property, keyframe, composition, or undo stack.
 */
(function (root) {
  if (!root.MotionSuiteHost) {
    root.MotionSuiteHost = {};
  }

  var host = root.MotionSuiteHost;
  var MAX_DETAILED_PROPERTIES = 50;

  function safeRead(fn, fallback) {
    try {
      var val = fn();
      return typeof val === "undefined" ? fallback : val;
    } catch (err) {
      void err;
      return fallback;
    }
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

  function getParentLayerInfo(prop) {
    var layerIndex = -1;
    var layerName = "";
    var depth = 0;
    var current = prop;

    // Walk up propertyDepth/parentProperty safely to find the owning layer.
    try {
      while (current && depth < 16) {
        if (typeof current.index === "number" && typeof current.containingComp !== "undefined") {
          layerIndex = current.index;
          layerName = typeof current.name === "string" ? current.name : "";
          break;
        }
        if (typeof current.parentProperty !== "undefined" && current.parentProperty && current.parentProperty !== current) {
          current = current.parentProperty;
          depth += 1;
        } else {
          break;
        }
      }
    } catch (err) {
      void err;
    }

    return {
      layerIndex: layerIndex,
      layerName: layerName
    };
  }

  function getPropertyValueTypeName(prop) {
    var vt;
    try {
      vt = prop.propertyValueType;
      if (typeof PropertyValueType !== "undefined" && PropertyValueType) {
        if (vt === PropertyValueType.OneD) { return "OneD"; }
        if (vt === PropertyValueType.TwoD) { return "TwoD"; }
        if (vt === PropertyValueType.TwoD_SPATIAL) { return "TwoD_SPATIAL"; }
        if (vt === PropertyValueType.ThreeD) { return "ThreeD"; }
        if (vt === PropertyValueType.ThreeD_SPATIAL) { return "ThreeD_SPATIAL"; }
        if (vt === PropertyValueType.COLOR) { return "COLOR"; }
        if (vt === PropertyValueType.TEXT_DOCUMENT) { return "TEXT_DOCUMENT"; }
        if (vt === PropertyValueType.SHAPE) { return "SHAPE"; }
        if (vt === PropertyValueType.MARKER) { return "MARKER"; }
        if (vt === PropertyValueType.NO_VALUE) { return "NO_VALUE"; }
      }
    } catch (err) {
      void err;
    }
    return undefined;
  }

  function getInterpolationName(interpVal) {
    try {
      if (typeof KeyframeInterpolationType !== "undefined" && KeyframeInterpolationType) {
        if (interpVal === KeyframeInterpolationType.LINEAR) { return "LINEAR"; }
        if (interpVal === KeyframeInterpolationType.BEZIER) { return "BEZIER"; }
        if (interpVal === KeyframeInterpolationType.HOLD) { return "HOLD"; }
      }
    } catch (err) {
      void err;
    }
    return undefined;
  }

  function isActualProperty(prop) {
    if (!prop || typeof prop !== "object") {
      return false;
    }
    try {
      if (typeof PropertyType !== "undefined" && PropertyType) {
        return prop.propertyType === PropertyType.PROPERTY;
      }
      // Fallback when PropertyType enum is absent in a mock/host edge environment.
      return typeof prop.numKeys === "number";
    } catch (err) {
      void err;
      return false;
    }
  }

  function readEaseInfo(prop, keyIndex, side) {
    var arr;
    var i;
    var item;
    var result = [];

    try {
      arr = side === "in"
        ? prop.keyInTemporalEase(keyIndex)
        : prop.keyOutTemporalEase(keyIndex);
    } catch (err) {
      void err;
      return null;
    }

    if (!arr || typeof arr.length !== "number" || arr.length === 0) {
      return null;
    }

    for (i = 0; i < arr.length; i++) {
      item = arr[i];
      if (!item || typeof item !== "object") {
        return null;
      }
      if (typeof item.speed !== "number" || !isFinite(item.speed)) {
        return null;
      }
      if (typeof item.influence !== "number" || !isFinite(item.influence)) {
        return null;
      }
      result.push({
        speed: item.speed,
        influence: item.influence
      });
    }

    return result;
  }

  function inspectProperty(prop) {
    var layerInfo = getParentLayerInfo(prop);
    var propName = safeRead(function () { return String(prop.name); }, "");
    var matchName = safeRead(function () {
      return typeof prop.matchName === "string" ? prop.matchName : undefined;
    }, undefined);
    var valueType = getPropertyValueTypeName(prop);

    var base = {
      layerIndex: layerInfo.layerIndex,
      layerName: layerInfo.layerName,
      propertyName: propName,
      matchName: matchName,
      valueType: valueType,
      selectedKeyCount: 0,
      editable: false,
      skipReason: undefined,
      dimension: undefined,
      selectedKeys: []
    };

    if (!isActualProperty(prop)) {
      base.skipReason = "Not a leaf Property (e.g. PropertyGroup container).";
      return base;
    }

    var canVary = safeRead(function () { return Boolean(prop.canVaryOverTime); }, false);
    if (!canVary) {
      base.skipReason = "Property cannot vary over time.";
      return base;
    }

    var isTimeVarying = safeRead(function () { return Boolean(prop.isTimeVarying); }, false);
    var numKeys = safeRead(function () { return prop.numKeys; }, 0);
    if (!isTimeVarying || typeof numKeys !== "number" || numKeys <= 0) {
      base.skipReason = "Property has no keyframes.";
      return base;
    }

    var rawKeys = safeRead(function () { return prop.selectedKeys; }, null);
    if (!rawKeys || typeof rawKeys.length !== "number" || rawKeys.length === 0) {
      base.skipReason = "No keyframes selected on this property.";
      return base;
    }

    var validKeys = [];
    var k;
    var keyIndex;
    var inInterpRaw;
    var outInterpRaw;
    var inInterp;
    var outInterp;
    var inEase;
    var outEase;
    var firstSkipReason;
    var dimension;

    for (k = 0; k < rawKeys.length; k++) {
      keyIndex = rawKeys[k];
      if (typeof keyIndex !== "number" || keyIndex < 1 || keyIndex > numKeys) {
        if (!firstSkipReason) {
          firstSkipReason = "Selected key index out of range.";
        }
        continue;
      }

      try {
        inInterpRaw = prop.keyInInterpolationType(keyIndex);
        outInterpRaw = prop.keyOutInterpolationType(keyIndex);
      } catch (interpErr) {
        void interpErr;
        if (!firstSkipReason) {
          firstSkipReason = "Unable to read keyframe interpolation type.";
        }
        continue;
      }

      inInterp = getInterpolationName(inInterpRaw);
      outInterp = getInterpolationName(outInterpRaw);
      if (typeof inInterp === "undefined" || typeof outInterp === "undefined") {
        if (!firstSkipReason) {
          firstSkipReason = "Unrecognized keyframe interpolation type.";
        }
        continue;
      }

      inEase = readEaseInfo(prop, keyIndex, "in");
      outEase = readEaseInfo(prop, keyIndex, "out");
      if (!inEase || !outEase) {
        if (!firstSkipReason) {
          firstSkipReason = "Temporal ease arrays are missing or unreadable.";
        }
        continue;
      }

      if (typeof dimension === "undefined") {
        dimension = inEase.length;
      }

      validKeys.push({
        keyIndex: keyIndex,
        inInterpolation: inInterp,
        outInterpolation: outInterp,
        inEase: inEase,
        outEase: outEase,
        temporalAutoBezier: safeRead(function () {
          return typeof prop.keyTemporalAutoBezier === "function"
            ? Boolean(prop.keyTemporalAutoBezier(keyIndex))
            : undefined;
        }, undefined),
        temporalContinuous: safeRead(function () {
          return typeof prop.keyTemporalContinuous === "function"
            ? Boolean(prop.keyTemporalContinuous(keyIndex))
            : undefined;
        }, undefined)
      });
    }

    base.selectedKeyCount = rawKeys.length;
    base.selectedKeys = validKeys;
    base.dimension = dimension;

    if (validKeys.length > 0) {
      base.editable = true;
    } else {
      base.editable = false;
      base.skipReason = firstSkipReason || "No eligible keyframes found.";
    }

    return base;
  }

  function collectSelectionSummary() {
    var comp = getActiveComp();
    var summary = {
      compName: null,
      selectedPropertyCount: 0,
      editablePropertyCount: 0,
      skippedPropertyCount: 0,
      selectedKeyframeCount: 0,
      editableKeyframeCount: 0,
      truncated: false,
      properties: []
    };

    if (!comp) {
      return summary;
    }

    summary.compName = safeRead(function () { return String(comp.name); }, null);

    var selectedProps = safeRead(function () { return comp.selectedProperties; }, null);
    if (!selectedProps || typeof selectedProps.length !== "number" || selectedProps.length === 0) {
      return summary;
    }

    var i;
    var inspected;

    summary.selectedPropertyCount = selectedProps.length;

    for (i = 0; i < selectedProps.length; i++) {
      try {
        inspected = inspectProperty(selectedProps[i]);
      } catch (propErr) {
        inspected = {
          layerIndex: -1,
          layerName: "",
          propertyName: "",
          matchName: undefined,
          valueType: undefined,
          selectedKeyCount: 0,
          editable: false,
          skipReason: host.utils && typeof host.utils.getErrorMessage === "function"
            ? "Property inspection error: " + host.utils.getErrorMessage(propErr)
            : "Property inspection error.",
          dimension: undefined,
          selectedKeys: []
        };
      }

      summary.selectedKeyframeCount += inspected.selectedKeyCount;
      if (inspected.editable) {
        summary.editablePropertyCount += 1;
        summary.editableKeyframeCount += inspected.selectedKeys.length;
      } else {
        summary.skippedPropertyCount += 1;
      }

      if (summary.properties.length < MAX_DETAILED_PROPERTIES) {
        summary.properties.push(inspected);
      } else {
        summary.truncated = true;
      }
    }

    return summary;
  }

  function isValidInfluenceValue(value) {
    return typeof value === "number" && isFinite(value) && value >= 0.1 && value <= 100;
  }

  function isValidMode(value) {
    return value === "in" || value === "out" || value === "inOut";
  }

  function isValidSpeedPolicy(value) {
    return value === "preserve" || value === "zero" || value === "curve";
  }

  function isValidHandleY(value) {
    return typeof value === "number" && isFinite(value) && value >= -0.5 && value <= 1.5;
  }

  function isSpatialProperty(prop) {
    try {
      if (typeof PropertyValueType !== "undefined" && PropertyValueType) {
        var vt = prop.propertyValueType;
        return vt === PropertyValueType.TwoD_SPATIAL || vt === PropertyValueType.ThreeD_SPATIAL;
      }
    } catch (err) {
      void err;
    }
    return false;
  }

  function isNumericArray(value) {
    return value !== null && typeof value === "object" && typeof value.length === "number";
  }

  function computeSegmentAverageSpeeds(prop, keyIndex, numKeys, side, dim) {
    var otherIndex = side === "in" ? keyIndex - 1 : keyIndex + 1;
    if (otherIndex < 1 || otherIndex > numKeys) {
      return {
        ok: false,
        speeds: null,
        reason: "No neighboring keyframe for " + side + " segment; existing speed preserved."
      };
    }

    if (typeof prop.keyTime !== "function" || typeof prop.keyValue !== "function") {
      return {
        ok: false,
        speeds: null,
        reason: "Property does not expose keyTime/keyValue; existing speed preserved."
      };
    }

    var tStart;
    var tEnd;
    var vStart;
    var vEnd;

    try {
      if (side === "in") {
        tStart = prop.keyTime(otherIndex);
        tEnd = prop.keyTime(keyIndex);
        vStart = prop.keyValue(otherIndex);
        vEnd = prop.keyValue(keyIndex);
      } else {
        tStart = prop.keyTime(keyIndex);
        tEnd = prop.keyTime(otherIndex);
        vStart = prop.keyValue(keyIndex);
        vEnd = prop.keyValue(otherIndex);
      }
    } catch (readErr) {
      void readErr;
      return {
        ok: false,
        speeds: null,
        reason: "Unable to read neighboring keyframe time/value for " + side + " segment; existing speed preserved."
      };
    }

    if (typeof tStart !== "number" || typeof tEnd !== "number" || !isFinite(tStart) || !isFinite(tEnd)) {
      return {
        ok: false,
        speeds: null,
        reason: "Invalid keyframe time for " + side + " segment; existing speed preserved."
      };
    }

    var dt = tEnd - tStart;
    if (!isFinite(dt) || dt <= 0) {
      return {
        ok: false,
        speeds: null,
        reason: "Non-positive segment duration for " + side + " segment; existing speed preserved."
      };
    }

    var i;
    var diff;
    var speed;

    if (isSpatialProperty(prop)) {
      if (!isNumericArray(vStart) || !isNumericArray(vEnd) || vStart.length < 2 || vEnd.length < 2) {
        return {
          ok: false,
          speeds: null,
          reason: "Invalid spatial keyframe values for " + side + " segment; existing speed preserved."
        };
      }
      var count = vStart.length < vEnd.length ? vStart.length : vEnd.length;
      var sumSq = 0;
      for (i = 0; i < count; i++) {
        if (typeof vStart[i] !== "number" || typeof vEnd[i] !== "number" || !isFinite(vStart[i]) || !isFinite(vEnd[i])) {
          return {
            ok: false,
            speeds: null,
            reason: "Non-finite spatial keyframe value for " + side + " segment; existing speed preserved."
          };
        }
        diff = vEnd[i] - vStart[i];
        sumSq += diff * diff;
      }
      var chord = Math.sqrt(sumSq);
      if (!isFinite(chord) || chord === 0) {
        return {
          ok: false,
          speeds: null,
          reason: "Zero-delta spatial segment for " + side + " segment; existing speed preserved."
        };
      }
      speed = chord / dt;
      if (!isFinite(speed)) {
        return {
          ok: false,
          speeds: null,
          reason: "Non-finite calculated spatial speed for " + side + " segment; existing speed preserved."
        };
      }
      return { ok: true, speeds: [speed], reason: null };
    }

    if (dim === 1) {
      if (typeof vStart !== "number" || typeof vEnd !== "number" || !isFinite(vStart) || !isFinite(vEnd)) {
        return {
          ok: false,
          speeds: null,
          reason: "Non-numeric keyframe value for " + side + " segment; existing speed preserved."
        };
      }
      diff = vEnd - vStart;
      if (!isFinite(diff) || diff === 0) {
        return {
          ok: false,
          speeds: null,
          reason: "Zero-delta segment for " + side + " segment; existing speed preserved."
        };
      }
      speed = diff / dt;
      if (!isFinite(speed)) {
        return {
          ok: false,
          speeds: null,
          reason: "Non-finite calculated speed for " + side + " segment; existing speed preserved."
        };
      }
      return { ok: true, speeds: [speed], reason: null };
    }

    if (!isNumericArray(vStart) || !isNumericArray(vEnd) || vStart.length < dim || vEnd.length < dim) {
      return {
        ok: false,
        speeds: null,
        reason: "Keyframe value dimensions do not match ease array for " + side + " segment; existing speed preserved."
      };
    }

    var speeds = [];
    var nonZeroCount = 0;
    for (i = 0; i < dim; i++) {
      if (typeof vStart[i] !== "number" || typeof vEnd[i] !== "number" || !isFinite(vStart[i]) || !isFinite(vEnd[i])) {
        return {
          ok: false,
          speeds: null,
          reason: "Non-finite multidimensional keyframe value for " + side + " segment; existing speed preserved."
        };
      }
      diff = vEnd[i] - vStart[i];
      if (!isFinite(diff)) {
        return {
          ok: false,
          speeds: null,
          reason: "Non-finite value delta for " + side + " segment; existing speed preserved."
        };
      }
      if (diff === 0) {
        speeds.push(null);
      } else {
        speed = diff / dt;
        if (!isFinite(speed)) {
          return {
            ok: false,
            speeds: null,
            reason: "Non-finite calculated speed for " + side + " segment; existing speed preserved."
          };
        }
        speeds.push(speed);
        nonZeroCount += 1;
      }
    }

    if (nonZeroCount === 0) {
      return {
        ok: false,
        speeds: null,
        reason: "Zero-delta segment for " + side + " segment; existing speed preserved."
      };
    }

    return { ok: true, speeds: speeds, reason: null };
  }

  function buildCurveEaseArray(existingEase, targetInfluence, avgSpeeds, slopeFactor) {
    var out = [];
    var i;
    var candidate;
    var preservedCount = 0;

    for (i = 0; i < existingEase.length; i++) {
      if (avgSpeeds && avgSpeeds[i] !== null && typeof avgSpeeds[i] === "number") {
        candidate = avgSpeeds[i] * slopeFactor;
        if (isFinite(candidate)) {
          out.push(new KeyframeEase(candidate, targetInfluence));
          continue;
        }
      }
      out.push(new KeyframeEase(existingEase[i].speed, targetInfluence));
      preservedCount += 1;
    }

    return { eases: out, preservedCount: preservedCount };
  }

  function isValidInterpolationMode(value) {
    return value === "linear" || value === "bezier" || value === "hold" || value === "autoBezier";
  }

  function makeIssue(layerInfo, propName, keyIndex, reason) {
    var issue = { reason: reason };
    if (layerInfo && typeof layerInfo.layerIndex === "number" && layerInfo.layerIndex >= 0) {
      issue.layerIndex = layerInfo.layerIndex;
    }
    if (layerInfo && typeof layerInfo.layerName === "string" && layerInfo.layerName.length > 0) {
      issue.layerName = layerInfo.layerName;
    }
    if (typeof propName === "string" && propName.length > 0) {
      issue.propertyName = propName;
    }
    if (typeof keyIndex === "number") {
      issue.keyIndex = keyIndex;
    }
    return issue;
  }

  function buildEaseArray(existingEase, targetInfluence, speedPolicy) {
    var out = [];
    var i;
    var speed;

    for (i = 0; i < existingEase.length; i++) {
      speed = speedPolicy === "zero" ? 0 : existingEase[i].speed;
      out.push(new KeyframeEase(speed, targetInfluence));
    }

    return out;
  }

  function buildPreservedEaseArray(existingEase) {
    var out = [];
    var i;

    for (i = 0; i < existingEase.length; i++) {
      out.push(new KeyframeEase(existingEase[i].speed, existingEase[i].influence));
    }

    return out;
  }

  function collectMutationPlan(requireEaseData) {
    var plan = [];
    var skipped = [];
    var comp = getActiveComp();

    if (!comp) {
      skipped.push(makeIssue(null, "", undefined, "No active composition."));
      return { plan: plan, skipped: skipped };
    }

    var selectedProps = safeRead(function () { return comp.selectedProperties; }, null);
    if (!selectedProps || typeof selectedProps.length !== "number" || selectedProps.length === 0) {
      skipped.push(makeIssue(null, "", undefined, "No properties selected."));
      return { plan: plan, skipped: skipped };
    }

    var i;
    var prop;
    var layerInfo;
    var propName;
    var numKeys;
    var rawKeys;
    var k;
    var keyIndex;
    var inEase;
    var outEase;
    var inInterpRaw;
    var outInterpRaw;

    for (i = 0; i < selectedProps.length; i++) {
      prop = selectedProps[i];
      layerInfo = getParentLayerInfo(prop);
      propName = safeRead(function () { return String(prop.name); }, "");

      if (!isActualProperty(prop)) {
        skipped.push(makeIssue(layerInfo, propName, undefined, "Not a leaf Property (e.g. PropertyGroup container)."));
        continue;
      }

      if (!safeRead(function () { return Boolean(prop.canVaryOverTime); }, false)) {
        skipped.push(makeIssue(layerInfo, propName, undefined, "Property cannot vary over time."));
        continue;
      }

      numKeys = safeRead(function () { return prop.numKeys; }, 0);
      if (!safeRead(function () { return Boolean(prop.isTimeVarying); }, false) || typeof numKeys !== "number" || numKeys <= 0) {
        skipped.push(makeIssue(layerInfo, propName, undefined, "Property has no keyframes."));
        continue;
      }

      rawKeys = safeRead(function () { return prop.selectedKeys; }, null);
      if (!rawKeys || typeof rawKeys.length !== "number" || rawKeys.length === 0) {
        skipped.push(makeIssue(layerInfo, propName, undefined, "No keyframes selected on this property."));
        continue;
      }

      for (k = 0; k < rawKeys.length; k++) {
        keyIndex = rawKeys[k];
        if (typeof keyIndex !== "number" || keyIndex < 1 || keyIndex > numKeys) {
          skipped.push(makeIssue(layerInfo, propName, keyIndex, "Selected key index out of range."));
          continue;
        }

        if (requireEaseData) {
          try {
            inInterpRaw = prop.keyInInterpolationType(keyIndex);
            outInterpRaw = prop.keyOutInterpolationType(keyIndex);
          } catch (interpErr) {
            void interpErr;
            skipped.push(makeIssue(layerInfo, propName, keyIndex, "Unable to read keyframe interpolation type."));
            continue;
          }

          if (typeof getInterpolationName(inInterpRaw) === "undefined" || typeof getInterpolationName(outInterpRaw) === "undefined") {
            skipped.push(makeIssue(layerInfo, propName, keyIndex, "Unrecognized keyframe interpolation type."));
            continue;
          }

          inEase = readEaseInfo(prop, keyIndex, "in");
          outEase = readEaseInfo(prop, keyIndex, "out");
          if (!inEase || !outEase) {
            skipped.push(makeIssue(layerInfo, propName, keyIndex, "Temporal ease arrays are missing or unreadable."));
            continue;
          }

          if (typeof prop.setTemporalEaseAtKey !== "function") {
            skipped.push(makeIssue(layerInfo, propName, keyIndex, "Property does not support setTemporalEaseAtKey."));
            continue;
          }

          plan.push({
            prop: prop,
            layerInfo: layerInfo,
            propName: propName,
            keyIndex: keyIndex,
            numKeys: numKeys,
            inEase: inEase,
            outEase: outEase
          });
        } else {
          if (typeof prop.setInterpolationTypeAtKey !== "function") {
            skipped.push(makeIssue(layerInfo, propName, keyIndex, "Property does not support setInterpolationTypeAtKey."));
            continue;
          }

          plan.push({
            prop: prop,
            layerInfo: layerInfo,
            propName: propName,
            keyIndex: keyIndex
          });
        }
      }
    }

    return { plan: plan, skipped: skipped };
  }

  function applyEase(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid applyEase payload: expected an object.");
    }
    if (!isValidMode(payload.mode)) {
      throw new Error("Invalid easing mode: expected 'in', 'out', or 'inOut'.");
    }
    if (!isValidSpeedPolicy(payload.speedPolicy)) {
      throw new Error("Invalid speedPolicy: expected 'preserve', 'zero', or 'curve'.");
    }
    if (!isValidInfluenceValue(payload.inInfluence) || !isValidInfluenceValue(payload.outInfluence)) {
      throw new Error("Invalid influence value: expected a finite number between 0.1 and 100.");
    }
    if (payload.speedPolicy === "curve") {
      if (!isValidHandleY(payload.outY) || !isValidHandleY(payload.inY)) {
        throw new Error("Invalid handle Y coordinate: expected finite outY and inY between -0.5 and 1.5 when speedPolicy is 'curve'.");
      }
    }
    if (typeof KeyframeEase === "undefined") {
      throw new Error("KeyframeEase constructor is not available in this host environment.");
    }
    if (typeof KeyframeInterpolationType === "undefined") {
      throw new Error("KeyframeInterpolationType enum is not available in this host environment.");
    }

    var built = collectMutationPlan(true);
    var plan = built.plan;
    var skipped = built.skipped;
    var failed = [];
    var appliedCount = 0;

    if (plan.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: skipped.length,
        failedCount: 0,
        skipped: skipped,
        failed: failed
      };
    }

    var hasUndo = typeof app !== "undefined" && app &&
      typeof app.beginUndoGroup === "function" &&
      typeof app.endUndoGroup === "function";

    if (hasUndo) {
      app.beginUndoGroup("Motion Suite: Apply Easing");
    }

    try {
      var i;
      var target;
      var nextInEase;
      var nextOutEase;
      var errMsg;
      var outSlope = payload.speedPolicy === "curve" ? payload.outY / (payload.outInfluence / 100) : 0;
      var inSlope = payload.speedPolicy === "curve" ? (1 - payload.inY) / (payload.inInfluence / 100) : 0;
      var inSeg;
      var outSeg;
      var inBuilt;
      var outBuilt;

      for (i = 0; i < plan.length; i++) {
        target = plan[i];
        try {
          if (typeof target.prop.setTemporalAutoBezierAtKey === "function") {
            target.prop.setTemporalAutoBezierAtKey(target.keyIndex, false);
          }

          if (payload.mode === "in" || payload.mode === "inOut") {
            if (payload.speedPolicy === "curve") {
              inSeg = computeSegmentAverageSpeeds(target.prop, target.keyIndex, target.numKeys, "in", target.inEase.length);
              if (!inSeg.ok) {
                skipped.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, inSeg.reason));
                nextInEase = buildEaseArray(target.inEase, payload.inInfluence, "preserve");
              } else {
                inBuilt = buildCurveEaseArray(target.inEase, payload.inInfluence, inSeg.speeds, inSlope);
                nextInEase = inBuilt.eases;
                if (inBuilt.preservedCount > 0) {
                  skipped.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, "Preserved existing speed on zero-delta or non-finite in dimension."));
                }
              }
            } else {
              nextInEase = buildEaseArray(target.inEase, payload.inInfluence, payload.speedPolicy);
            }
          } else {
            nextInEase = buildPreservedEaseArray(target.inEase);
          }

          if (payload.mode === "out" || payload.mode === "inOut") {
            if (payload.speedPolicy === "curve") {
              outSeg = computeSegmentAverageSpeeds(target.prop, target.keyIndex, target.numKeys, "out", target.outEase.length);
              if (!outSeg.ok) {
                skipped.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, outSeg.reason));
                nextOutEase = buildEaseArray(target.outEase, payload.outInfluence, "preserve");
              } else {
                outBuilt = buildCurveEaseArray(target.outEase, payload.outInfluence, outSeg.speeds, outSlope);
                nextOutEase = outBuilt.eases;
                if (outBuilt.preservedCount > 0) {
                  skipped.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, "Preserved existing speed on zero-delta or non-finite out dimension."));
                }
              }
            } else {
              nextOutEase = buildEaseArray(target.outEase, payload.outInfluence, payload.speedPolicy);
            }
          } else {
            nextOutEase = buildPreservedEaseArray(target.outEase);
          }

          target.prop.setTemporalEaseAtKey(target.keyIndex, nextInEase, nextOutEase);
          appliedCount += 1;
        } catch (targetErr) {
          errMsg = host.utils && typeof host.utils.getErrorMessage === "function"
            ? host.utils.getErrorMessage(targetErr)
            : String(targetErr);
          failed.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, errMsg));
        }
      }
    } finally {
      if (hasUndo) {
        app.endUndoGroup();
      }
    }

    return {
      appliedCount: appliedCount,
      skippedCount: skipped.length,
      failedCount: failed.length,
      skipped: skipped,
      failed: failed
    };
  }

  function applyInterpolation(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid applyInterpolation payload: expected an object.");
    }
    if (!isValidInterpolationMode(payload.interpolation)) {
      throw new Error("Invalid interpolation mode: expected 'linear', 'bezier', 'hold', or 'autoBezier'.");
    }
    if (typeof KeyframeInterpolationType === "undefined") {
      throw new Error("KeyframeInterpolationType enum is not available in this host environment.");
    }

    var built = collectMutationPlan(false);
    var plan = built.plan;
    var skipped = built.skipped;
    var failed = [];
    var appliedCount = 0;

    if (plan.length === 0) {
      return {
        appliedCount: 0,
        skippedCount: skipped.length,
        failedCount: 0,
        skipped: skipped,
        failed: failed
      };
    }

    var interpType;
    var autoBezier = false;

    if (payload.interpolation === "linear") {
      interpType = KeyframeInterpolationType.LINEAR;
    } else if (payload.interpolation === "hold") {
      interpType = KeyframeInterpolationType.HOLD;
    } else if (payload.interpolation === "autoBezier") {
      interpType = KeyframeInterpolationType.BEZIER;
      autoBezier = true;
    } else {
      interpType = KeyframeInterpolationType.BEZIER;
    }

    var hasUndo = typeof app !== "undefined" && app &&
      typeof app.beginUndoGroup === "function" &&
      typeof app.endUndoGroup === "function";

    if (hasUndo) {
      app.beginUndoGroup("Motion Suite: Apply Interpolation");
    }

    try {
      var i;
      var target;
      var errMsg;

      for (i = 0; i < plan.length; i++) {
        target = plan[i];
        try {
          target.prop.setInterpolationTypeAtKey(target.keyIndex, interpType, interpType);
          if (typeof target.prop.setTemporalAutoBezierAtKey === "function") {
            target.prop.setTemporalAutoBezierAtKey(target.keyIndex, autoBezier);
          }
          appliedCount += 1;
        } catch (targetErr) {
          errMsg = host.utils && typeof host.utils.getErrorMessage === "function"
            ? host.utils.getErrorMessage(targetErr)
            : String(targetErr);
          failed.push(makeIssue(target.layerInfo, target.propName, target.keyIndex, errMsg));
        }
      }
    } finally {
      if (hasUndo) {
        app.endUndoGroup();
      }
    }

    return {
      appliedCount: appliedCount,
      skippedCount: skipped.length,
      failedCount: failed.length,
      skipped: skipped,
      failed: failed
    };
  }

  host.easing = {
    getActiveComp: getActiveComp,
    inspectProperty: inspectProperty,
    collectSelectionSummary: collectSelectionSummary,
    applyEase: applyEase,
    applyInterpolation: applyInterpolation
  };
})($.global);
