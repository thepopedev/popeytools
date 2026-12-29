import React, { useCallback, useEffect, useRef, useState } from "react";
import type { IHostBridge } from "../../shared/bridge/HostBridge";
import type { JsonValue } from "../../shared/bridge/rpcTypes";
import {
  QUICK_TOOL_CATALOG,
  type QuickAlignMode,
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

export const QUICK_ALIGN_LABELS: Record<QuickAlignMode, string> = {
  left: "Align Left",
  centerH: "Center Horizontally",
  centerV: "Center Vertically",
  right: "Align Right",
  distributeH: "Distribute Horizontally",
};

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

export function buildQuickAlignCall(mode: QuickAlignMode): QuickToolInvocation {
  return {
    command: "quickTools.align",
    payload: { mode },
  };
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
  const [activeActionId, setActiveActionId] = useState<string | null>(null);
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

  const executeInvocation = useCallback(
    async (actionId: string, title: string, call: QuickToolInvocation) => {
      if (!isConnected || !bridge.isReady() || inFlightRef.current) {
        return;
      }

      inFlightRef.current = true;
      setActiveActionId(actionId);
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
          const summary = formatQuickToolSummary(title, res.data);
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
          setErrorMsg(`${title}: ${res.error.message}`);
        }
      } catch (err) {
        if (!mountedRef.current) {
          return;
        }
        setErrorMsg(
          err instanceof Error ? err.message : `Failed to run ${title}.`,
        );
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setActiveActionId(null);
        }
      }
    },
    [bridge, isConnected, onMutated],
  );

  const handleRunTool = useCallback(
    (tool: QuickToolDefinition) =>
      executeInvocation(tool.id, tool.title, buildQuickToolCall(tool)),
    [executeInvocation],
  );

  const handleAlign = useCallback(
    (mode: QuickAlignMode) =>
      executeInvocation(
        `align:${mode}`,
        QUICK_ALIGN_LABELS[mode],
        buildQuickAlignCall(mode),
      ),
    [executeInvocation],
  );

  const busy = activeActionId !== null;
  const controlsDisabled = !isConnected || busy;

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

        {/* Alignment toolbar — connected to quickTools.align */}
        <div className="ms-qt-align-row" role="toolbar" aria-label="Alignment tools">
          <button
            type="button"
            className={`ms-qt-align-btn${activeActionId === "align:left" ? " ms-qt-align-btn--running" : ""}`}
            onClick={() => void handleAlign("left")}
            disabled={controlsDisabled}
            title="Align Left"
            aria-label="Align Left"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="5" y1="4" x2="5" y2="20" />
              <rect x="8" y="6" width="11" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="8" y="14" width="7" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className={`ms-qt-align-btn${activeActionId === "align:centerH" ? " ms-qt-align-btn--running" : ""}`}
            onClick={() => void handleAlign("centerH")}
            disabled={controlsDisabled}
            title="Center Horizontally"
            aria-label="Center Horizontally"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="12" y1="4" x2="12" y2="20" />
              <rect x="5" y="6" width="14" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="8" y="14" width="8" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className={`ms-qt-align-btn${activeActionId === "align:centerV" ? " ms-qt-align-btn--running" : ""}`}
            onClick={() => void handleAlign("centerV")}
            disabled={controlsDisabled}
            title="Center Vertically"
            aria-label="Center Vertically"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="12" x2="20" y2="12" />
              <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" />
              <rect x="14" y="8" width="4" height="8" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className={`ms-qt-align-btn${activeActionId === "align:right" ? " ms-qt-align-btn--running" : ""}`}
            onClick={() => void handleAlign("right")}
            disabled={controlsDisabled}
            title="Align Right"
            aria-label="Align Right"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="19" y1="4" x2="19" y2="20" />
              <rect x="5" y="6" width="11" height="4" rx="1" fill="currentColor" stroke="none" />
              <rect x="9" y="14" width="7" height="4" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            className={`ms-qt-align-btn${activeActionId === "align:distributeH" ? " ms-qt-align-btn--running" : ""}`}
            onClick={() => void handleAlign("distributeH")}
            disabled={controlsDisabled}
            title="Distribute Horizontally"
            aria-label="Distribute Horizontally"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="4" x2="4" y2="20" />
              <line x1="20" y1="4" x2="20" y2="20" />
              <rect x="9.5" y="7" width="5" height="10" rx="1" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>

        {/* History controls (Undo / Redo kept; STEP controls removed) */}
        <div className="ms-qt-history-row" role="group" aria-label="History controls">
          <button
            type="button"
            className="ms-qt-history-btn"
            disabled
            aria-disabled="true"
            title="Undo (unavailable — command ID unverified)"
            aria-label="Undo (unavailable)"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            className="ms-qt-history-btn"
            disabled
            aria-disabled="true"
            title="Redo (unavailable — command ID unverified)"
            aria-label="Redo (unavailable)"
          >
            ↷ Redo
          </button>
        </div>

        {/* Exact 4x3 Quick Tools button grid */}
        <div className="ms-qt-grid" role="group" aria-label="Quick Tool actions">
          {QUICK_TOOL_CATALOG.map((tool) => {
            const isRunning = activeActionId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                className={`ms-qt-tool-btn${isRunning ? " ms-qt-tool-btn--running" : ""}`}
                onClick={() => void handleRunTool(tool)}
                disabled={controlsDisabled}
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
