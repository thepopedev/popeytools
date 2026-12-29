import React, { useCallback, useEffect, useRef, useState } from "react";
import type { IHostBridge } from "../../shared/bridge/HostBridge";
import type { JsonValue } from "../../shared/bridge/rpcTypes";
import {
  DEFAULT_STEP_VALUE,
  QUICK_TOOL_CATALOG,
  isValidStepValue,
  type QuickToolDefinition,
  type QuickToolResult,
} from "../../shared/models/quickTools";

export interface QuickToolsScreenProps {
  bridge: IHostBridge;
  isConnected: boolean;
  onBack: () => void;
  onMutated: () => void;
}

export interface QuickToolInvocation {
  readonly command: string;
  readonly payload?: JsonValue;
}

export function buildQuickToolCall(
  tool: QuickToolDefinition,
): QuickToolInvocation {
  if (tool.command === "quickTools.createLayer") {
    return { command: tool.command, payload: { kind: tool.id } };
  }
  if (tool.command === "quickTools.createComp") {
    return { command: tool.command, payload: { matchActiveComp: true } };
  }
  if (tool.command === "quickTools.applyEffect") {
    return { command: tool.command, payload: { effect: tool.id } };
  }
  return { command: tool.command };
}

export function parsePositiveStepInput(raw: string, fallback: number): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return fallback;
  }
  const parsed = Number(trimmed);
  return isValidStepValue(parsed) ? parsed : fallback;
}

export function formatQuickToolSummary(
  title: string,
  result: QuickToolResult,
): string {
  const parts = [`Applied: ${result.appliedCount}`];
  if (result.skippedCount > 0) {
    parts.push(`Skipped: ${result.skippedCount}`);
  }
  if (result.failedCount > 0) {
    parts.push(`Failed: ${result.failedCount}`);
  }
  const prefix = result.createdName
    ? `${title} (${result.createdName})`
    : title;
  return `${prefix} — ${parts.join(" · ")}`;
}

export const QuickToolsScreen: React.FC<QuickToolsScreenProps> = ({
  bridge,
  isConnected,
  onBack,
  onMutated,
}) => {
  const [stepValue, setStepValue] = useState<number>(DEFAULT_STEP_VALUE);
  const [stepInput, setStepInput] = useState<string>(String(DEFAULT_STEP_VALUE));
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const updateStep = (next: number) => {
    if (!isValidStepValue(next)) {
      return;
    }
    setStepValue(next);
    setStepInput(String(next));
  };

  const handleStepInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setStepInput(raw);
    if (/^\d+$/.test(raw.trim())) {
      const parsed = Number(raw.trim());
      if (isValidStepValue(parsed)) {
        setStepValue(parsed);
      }
    }
  };

  const handleStepInputBlur = () => {
    const safe = parsePositiveStepInput(stepInput, stepValue);
    setStepValue(safe);
    setStepInput(String(safe));
  };

  const handleRunTool = useCallback(
    async (tool: QuickToolDefinition) => {
      if (!isConnected || !bridge.isReady() || inFlightRef.current) {
        return;
      }

      const call = buildQuickToolCall(tool);
      inFlightRef.current = true;
      setActiveToolId(tool.id);
      setStatusMsg(null);
      setErrorMsg(null);

      try {
        const res = await bridge.invoke<QuickToolResult & JsonValue>(
          call.command,
          call.payload,
        );
        if (!mountedRef.current) {
          return;
        }
        if (res.ok) {
          const summary = formatQuickToolSummary(tool.title, res.data);
          if (res.data.failedCount > 0) {
            const firstReason = res.data.failed[0]?.reason ?? "Operation failed.";
            setErrorMsg(`${summary} (${firstReason})`);
          } else if (res.data.appliedCount === 0 && res.data.skippedCount > 0) {
            const firstReason = res.data.skipped[0]?.reason ?? "No eligible layers.";
            setErrorMsg(`${summary} (${firstReason})`);
          } else {
            setStatusMsg(summary);
          }
          if (res.data.appliedCount > 0) {
            onMutated();
          }
        } else {
          setErrorMsg(`${tool.title}: ${res.error.message}`);
        }
      } catch (err) {
        if (!mountedRef.current) {
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : `Failed to run ${tool.title}.`,
        );
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setActiveToolId(null);
        }
      }
    },
    [bridge, isConnected, onMutated],
  );

  const busy = activeToolId !== null;
  const toolsDisabled = !isConnected || busy;

  return (
    <main className="ms-scroll ms-qt-host">
      <div className="ms-qt-panel" role="region" aria-label="Quick Tools">
        {/* Header — Motion Suite branding left, circular back button right */}
        <div className="ms-qt-header">
          <span className="ms-qt-brand">Motion Suite</span>
          <button
            type="button"
            className="ms-qt-back-btn"
            onClick={onBack}
            aria-label="Back to Home"
            title="Back to Home"
          >
            ×
          </button>
        </div>

        {/* Alignment toolbar — visual controls marked unavailable until host commands exist */}
        <div className="ms-qt-align-row" role="toolbar" aria-label="Alignment tools">
          <button
            type="button"
            className="ms-qt-align-btn"
            disabled
            aria-disabled="true"
            title="Align Left (unavailable — host command not implemented)"
            aria-label="Align Left (unavailable)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="5" y1="4" x2="5" y2="20" />
              <rect x="8" y="6" width="11" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="8" y="14" width="7" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className="ms-qt-align-btn"
            disabled
            aria-disabled="true"
            title="Center Horizontally (unavailable — host command not implemented)"
            aria-label="Center Horizontally (unavailable)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="12" y1="4" x2="12" y2="20" />
              <rect x="5" y="6" width="14" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="8" y="14" width="8" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className="ms-qt-align-btn"
            disabled
            aria-disabled="true"
            title="Align Right (unavailable — host command not implemented)"
            aria-label="Align Right (unavailable)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="19" y1="4" x2="19" y2="20" />
              <rect x="5" y="6" width="11" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="9" y="14" width="7" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className="ms-qt-align-btn"
            disabled
            aria-disabled="true"
            title="Distribute Horizontally (unavailable — host command not implemented)"
            aria-label="Distribute Horizontally (unavailable)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="4" x2="4" y2="20" />
              <line x1="20" y1="4" x2="20" y2="20" />
              <rect x="9.5" y="7" width="5" height="10" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>

        {/* Narrow white step-control bar */}
        <div className="ms-qt-step-bar" role="group" aria-label="Step controls">
          <button
            type="button"
            className="ms-qt-step-btn"
            onClick={() => updateStep(stepValue - 1)}
            disabled={stepValue <= 1}
            aria-label="Decrease step"
          >
            −
          </button>
          <span className="ms-qt-step-label">STEP</span>
          <input
            type="text"
            inputMode="numeric"
            className="ms-qt-step-input"
            value={stepInput}
            onChange={handleStepInputChange}
            onBlur={handleStepInputBlur}
            aria-label="Step value"
          />
          <button
            type="button"
            className="ms-qt-step-btn"
            onClick={() => updateStep(stepValue + 1)}
            aria-label="Increase step"
          >
            +
          </button>
          <span className="ms-qt-step-divider" aria-hidden="true" />
          <button
            type="button"
            className="ms-qt-step-btn"
            disabled
            aria-disabled="true"
            title="Undo (unavailable — command ID unverified)"
            aria-label="Undo (unavailable)"
          >
            ↶
          </button>
          <button
            type="button"
            className="ms-qt-step-btn"
            disabled
            aria-disabled="true"
            title="Redo (unavailable — command ID unverified)"
            aria-label="Redo (unavailable)"
          >
            ↷
          </button>
        </div>

        {/* Exact 4x3 Quick Tools button grid */}
        <div className="ms-qt-grid" role="group" aria-label="Quick Tool actions">
          {QUICK_TOOL_CATALOG.map((tool) => {
            const isRunning = activeToolId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                className={`ms-qt-tool-btn${isRunning ? " ms-qt-tool-btn--running" : ""}`}
                onClick={() => void handleRunTool(tool)}
                disabled={toolsDisabled}
                title={tool.title}
                aria-label={tool.title}
              >
                {isRunning ? "..." : tool.shortLabel}
              </button>
            );
          })}
        </div>

        {!isConnected && (
          <p className="ms-qt-feedback ms-qt-feedback--warn" role="status">
            Host not connected. Open inside After Effects to run tools.
          </p>
        )}
        {errorMsg && (
          <p className="ms-qt-feedback ms-qt-feedback--error" role="alert">
            {errorMsg}
          </p>
        )}
        {statusMsg && !errorMsg && (
          <p className="ms-qt-feedback ms-qt-feedback--ok" role="status">
            {statusMsg}
          </p>
        )}
      </div>
    </main>
  );
};
