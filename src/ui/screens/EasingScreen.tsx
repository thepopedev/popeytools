import React, { useCallback, useEffect, useRef, useState } from "react";
import { ToolHeader } from "../components/ToolHeader";
import {
  InfluenceGraph,
  clampHandleY,
  clampInfluence,
} from "../components/InfluenceGraph";
import type { IHostBridge } from "../../shared/bridge/HostBridge";
import type { JsonValue } from "../../shared/bridge/rpcTypes";
import {
  MAX_INFLUENCE,
  MIN_INFLUENCE,
  validateApplyEasingRequest,
  type ApplyEasingRequest,
  type ApplyEasingResult,
  type EasingMode,
  type EasingPreset,
  type InterpolationMode,
  type KeySelectionSummary,
  type SpeedPolicy,
} from "../../shared/models/easing";
import { BUILTIN_EASING_PRESETS } from "../../shared/presets/easingPresets";

export interface EasingScreenProps {
  bridge: IHostBridge;
  isConnected: boolean;
  onBack: () => void;
}

interface HostSelectionSummary extends KeySelectionSummary {
  readonly skippedPropertyCount?: number;
}

export function formatApplySummary(result: ApplyEasingResult): string {
  const parts = [`Applied: ${result.appliedCount}`];
  if (result.skippedCount > 0) {
    parts.push(`Skipped: ${result.skippedCount}`);
  }
  if (result.failedCount > 0) {
    parts.push(`Failed: ${result.failedCount}`);
  }
  return parts.join(" · ");
}

export function buildApplyEasePayload(params: {
  mode: EasingMode;
  inInfluence: number;
  outInfluence: number;
  speedPolicy: SpeedPolicy;
  outY: number;
  inY: number;
}): ApplyEasingRequest {
  const base: ApplyEasingRequest = {
    mode: params.mode,
    inInfluence: clampInfluence(params.inInfluence),
    outInfluence: clampInfluence(params.outInfluence),
    speedPolicy: params.speedPolicy,
  };

  if (params.speedPolicy === "curve") {
    return {
      ...base,
      outY: clampHandleY(params.outY),
      inY: clampHandleY(params.inY),
    };
  }

  return base;
}

export const EasingScreen: React.FC<EasingScreenProps> = ({
  bridge,
  isConnected,
  onBack,
}) => {
  const [selection, setSelection] = useState<HostSelectionSummary | null>(null);
  const [loadingSelection, setLoadingSelection] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [mode, setMode] = useState<EasingMode>("inOut");
  const [speedPolicy, setSpeedPolicy] = useState<SpeedPolicy>("zero");
  const [outInfluence, setOutInfluence] = useState<number>(70);
  const [inInfluence, setInInfluence] = useState<number>(70);
  const [outY, setOutY] = useState<number>(0);
  const [inY, setInY] = useState<number>(1);
  const [activePresetId, setActivePresetId] = useState<string | null>("ease-in-out");

  const mountedRef = useRef(true);
  const selectionInFlightRef = useRef(false);
  const mutationInFlightRef = useRef(false);

  const refreshSelection = useCallback(async () => {
    if (!isConnected || !bridge.isReady() || selectionInFlightRef.current) {
      return;
    }

    selectionInFlightRef.current = true;
    setLoadingSelection(true);
    setErrorMsg(null);

    try {
      const res = await bridge.invoke<HostSelectionSummary & JsonValue>(
        "easing.getSelection",
      );
      if (!mountedRef.current) {
        return;
      }
      if (res.ok) {
        setSelection(res.data);
      } else {
        setErrorMsg(res.error.message);
      }
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to inspect selected keyframes.",
      );
    } finally {
      selectionInFlightRef.current = false;
      if (mountedRef.current) {
        setLoadingSelection(false);
      }
    }
  }, [bridge, isConnected]);

  useEffect(() => {
    mountedRef.current = true;
    if (isConnected && bridge.isReady()) {
      void refreshSelection();
    }
    return () => {
      mountedRef.current = false;
    };
  }, [bridge, isConnected, refreshSelection]);

  const handleSelectPreset = (preset: EasingPreset) => {
    setActivePresetId(preset.id);
    setMode(preset.mode);
    setSpeedPolicy(preset.speedPolicy);
    setInInfluence(preset.inInfluence);
    setOutInfluence(preset.outInfluence);
    setOutY(typeof preset.outY === "number" ? clampHandleY(preset.outY) : 0);
    setInY(typeof preset.inY === "number" ? clampHandleY(preset.inY) : 1);
    setErrorMsg(null);
    setStatusMsg(`Preset "${preset.name}" loaded.`);
  };

  const handleApplyEase = async () => {
    if (!isConnected || !bridge.isReady() || mutationInFlightRef.current) {
      return;
    }

    const payload = buildApplyEasePayload({
      mode,
      inInfluence,
      outInfluence,
      speedPolicy,
      outY,
      inY,
    });

    const validation = validateApplyEasingRequest(payload);
    if (!validation.valid) {
      setErrorMsg(validation.errors.join(" "));
      return;
    }

    mutationInFlightRef.current = true;
    setApplying(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await bridge.invoke<ApplyEasingResult & JsonValue>(
        "easing.applyEase",
        payload as unknown as JsonValue,
      );
      if (!mountedRef.current) {
        return;
      }
      if (res.ok) {
        const summary = formatApplySummary(res.data);
        if (res.data.failedCount > 0) {
          const firstReason = res.data.failed[0]?.reason ?? "Some targets failed.";
          setErrorMsg(`${summary} — ${firstReason}`);
        } else {
          setStatusMsg(summary);
        }
        await refreshSelection();
      } else {
        setErrorMsg(res.error.message);
      }
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Failed to apply easing.");
    } finally {
      mutationInFlightRef.current = false;
      if (mountedRef.current) {
        setApplying(false);
      }
    }
  };

  const handleApplyInterpolation = async (interpolation: InterpolationMode) => {
    if (!isConnected || !bridge.isReady() || mutationInFlightRef.current) {
      return;
    }

    mutationInFlightRef.current = true;
    setApplying(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await bridge.invoke<ApplyEasingResult & JsonValue>(
        "easing.applyInterpolation",
        { interpolation },
      );
      if (!mountedRef.current) {
        return;
      }
      if (res.ok) {
        const summary = formatApplySummary(res.data);
        if (res.data.failedCount > 0) {
          const firstReason = res.data.failed[0]?.reason ?? "Some targets failed.";
          setErrorMsg(`${summary} — ${firstReason}`);
        } else {
          setStatusMsg(`${interpolation}: ${summary}`);
        }
        await refreshSelection();
      } else {
        setErrorMsg(res.error.message);
      }
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to apply interpolation.",
      );
    } finally {
      mutationInFlightRef.current = false;
      if (mountedRef.current) {
        setApplying(false);
      }
    }
  };

  const eligibleKeys = selection?.editableKeyframeCount ?? 0;
  const skippedProps = selection?.skippedPropertyCount ?? 0;
  const canApply = isConnected && !applying && eligibleKeys > 0;
  const busy = loadingSelection || applying;

  return (
    <>
      <ToolHeader
        title="Easing Graph"
        onBack={onBack}
        action={
          <button
            type="button"
            className="ms-button"
            onClick={() => void refreshSelection()}
            disabled={!isConnected || busy}
          >
            {loadingSelection ? "Refreshing..." : "Refresh"}
          </button>
        }
      />

      <main className="ms-scroll">
        {/* Selection status */}
        <section className="ms-section" aria-label="Keyframe selection">
          <div className="ms-status-row">
            <span className="ms-status-label">Selection</span>
            <span className="ms-status-value">
              {!isConnected
                ? "Host disconnected"
                : loadingSelection && !selection
                  ? "Inspecting..."
                  : eligibleKeys > 0
                    ? `${eligibleKeys} key${eligibleKeys === 1 ? "" : "s"} (${selection?.editablePropertyCount ?? 0} prop)`
                    : "No editable keys"}
            </span>
          </div>
          {isConnected && selection?.compName && (
            <div className="ms-status-row">
              <span className="ms-status-label">Comp</span>
              <span className="ms-status-value ms-context-value">
                {selection.compName}
              </span>
            </div>
          )}
          {isConnected && skippedProps > 0 && (
            <p className="ms-note">
              {skippedProps} selected propert{skippedProps === 1 ? "y" : "ies"} skipped (non-keyframed or unsupported).
            </p>
          )}
        </section>

        {/* Interactive 2D influence & slope preview graph */}
        <InfluenceGraph
          inInfluence={inInfluence}
          outInfluence={outInfluence}
          outY={outY}
          inY={inY}
          mode={mode}
          speedPolicy={speedPolicy}
          disabled={applying}
          onChangeOut={(inf, y, yChanged) => {
            setOutInfluence(inf);
            if (yChanged) {
              setOutY(y);
              setSpeedPolicy("curve");
            }
            setActivePresetId(null);
          }}
          onChangeIn={(inf, y, yChanged) => {
            setInInfluence(inf);
            if (yChanged) {
              setInY(y);
              setSpeedPolicy("curve");
            }
            setActivePresetId(null);
          }}
        />

        {/* Sliders + numeric controls */}
        <section className="ms-section" aria-label="Influence controls">
          <div className="ms-control-row">
            <label htmlFor="ms-out-inf" className="ms-control-label">
              Out Influence
            </label>
            <input
              id="ms-out-inf"
              type="range"
              min={MIN_INFLUENCE}
              max={MAX_INFLUENCE}
              step="0.5"
              value={outInfluence}
              onChange={(e) => {
                setOutInfluence(clampInfluence(Number(e.target.value)));
                setActivePresetId(null);
              }}
              className="ms-slider"
              disabled={applying}
            />
            <input
              type="number"
              min={MIN_INFLUENCE}
              max={MAX_INFLUENCE}
              step="0.5"
              value={outInfluence}
              aria-label="Out influence percentage"
              onChange={(e) => {
                setOutInfluence(clampInfluence(Number(e.target.value)));
                setActivePresetId(null);
              }}
              className="ms-number"
              disabled={applying}
            />
          </div>

          <div className="ms-control-row">
            <label htmlFor="ms-in-inf" className="ms-control-label">
              In Influence
            </label>
            <input
              id="ms-in-inf"
              type="range"
              min={MIN_INFLUENCE}
              max={MAX_INFLUENCE}
              step="0.5"
              value={inInfluence}
              onChange={(e) => {
                setInInfluence(clampInfluence(Number(e.target.value)));
                setActivePresetId(null);
              }}
              className="ms-slider"
              disabled={applying}
            />
            <input
              type="number"
              min={MIN_INFLUENCE}
              max={MAX_INFLUENCE}
              step="0.5"
              value={inInfluence}
              aria-label="In influence percentage"
              onChange={(e) => {
                setInInfluence(clampInfluence(Number(e.target.value)));
                setActivePresetId(null);
              }}
              className="ms-number"
              disabled={applying}
            />
          </div>

          {/* Mode selector */}
          <div className="ms-toggle-row">
            <span className="ms-control-label">Mode</span>
            <div className="ms-segmented" role="group" aria-label="Easing mode">
              {(
                [
                  ["out", "Out"],
                  ["in", "In"],
                  ["inOut", "In/Out"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`ms-seg-btn${mode === value ? " ms-seg-btn--active" : ""}`}
                  onClick={() => {
                    setMode(value);
                    setActivePresetId(null);
                  }}
                  disabled={applying}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Speed policy selector */}
          <div className="ms-toggle-row">
            <span className="ms-control-label">Speed</span>
            <div className="ms-segmented" role="group" aria-label="Speed policy">
              {(
                [
                  ["preserve", "Preserve"],
                  ["zero", "Zero"],
                  ["curve", "Curve"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`ms-seg-btn${speedPolicy === value ? " ms-seg-btn--active" : ""}`}
                  onClick={() => {
                    setSpeedPolicy(value);
                    setActivePresetId(null);
                  }}
                  disabled={applying}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="ms-button ms-button--primary ms-apply-btn"
            onClick={() => void handleApplyEase()}
            disabled={!canApply}
          >
            {applying ? "Applying..." : "Apply Ease"}
          </button>
        </section>

        {/* Built-in presets */}
        <section className="ms-section" aria-labelledby="ms-presets-title">
          <div className="ms-section-header">
            <h2 id="ms-presets-title" className="ms-section-title">
              Presets
            </h2>
          </div>
          <div className="ms-preset-grid">
            {BUILTIN_EASING_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`ms-preset-btn${activePresetId === preset.id ? " ms-preset-btn--active" : ""}`}
                onClick={() => handleSelectPreset(preset)}
                disabled={applying}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </section>

        {/* Interpolation actions */}
        <section className="ms-section" aria-labelledby="ms-interp-title">
          <div className="ms-section-header">
            <h2 id="ms-interp-title" className="ms-section-title">
              Interpolation
            </h2>
          </div>
          <div className="ms-interp-grid">
            {(
              [
                ["linear", "Linear"],
                ["bezier", "Bezier"],
                ["hold", "Hold"],
                ["autoBezier", "Auto Bezier"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="ms-button"
                onClick={() => void handleApplyInterpolation(value)}
                disabled={!canApply}
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        {errorMsg && (
          <p className="ms-feedback ms-feedback--error" role="alert">
            {errorMsg}
          </p>
        )}
        {statusMsg && !errorMsg && (
          <p className="ms-feedback ms-feedback--ok" role="status">
            {statusMsg}
          </p>
        )}
      </main>
    </>
  );
};
