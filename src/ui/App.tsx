import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusHeader } from "./components/StatusHeader";
import { CepHostBridge } from "./bridge/CepHostBridge";
import type { JsonValue } from "../shared/bridge/rpcTypes";
import type { HostContextSnapshot } from "../shared/models/hostContext";

type ConnectionState =
  | "cep-unavailable"
  | "checking"
  | "host-not-initialized"
  | "connected";

function formatNumber(value: number | undefined, suffix = ""): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}${suffix}`;
}

function getStatusLabels(state: ConnectionState) {
  switch (state) {
    case "connected":
      return {
        header: "Connected",
        connected: true,
        host: "Connected",
        bridge: "Ready",
        hostDot: "ms-status-dot ms-status-dot--ready",
        bridgeDot: "ms-status-dot ms-status-dot--ready",
        note: "CEP bridge connected and host engine initialization verified.",
      };
    case "host-not-initialized":
      return {
        header: "Host not ready",
        connected: false,
        host: "Not initialized",
        bridge: "CEP available",
        hostDot: "ms-status-dot ms-status-dot--pending",
        bridgeDot: "ms-status-dot ms-status-dot--pending",
        note: "CEP runtime detected, but the After Effects host engine did not report initialized.",
      };
    case "checking":
      return {
        header: "Checking...",
        connected: false,
        host: "Checking...",
        bridge: "CEP available",
        hostDot: "ms-status-dot ms-status-dot--pending",
        bridgeDot: "ms-status-dot ms-status-dot--pending",
        note: "Checking After Effects host engine readiness...",
      };
    case "cep-unavailable":
    default:
      return {
        header: "Not connected",
        connected: false,
        host: "CEP unavailable",
        bridge: "Not initialized",
        hostDot: "ms-status-dot",
        bridgeDot: "ms-status-dot ms-status-dot--pending",
        note: "No CEP host runtime detected. Open this panel inside Adobe After Effects to connect.",
      };
  }
}

export const App: React.FC = () => {
  const bridge = useMemo(() => new CepHostBridge(), []);
  const [connectionState, setConnectionState] = useState<ConnectionState>(() =>
    bridge.isCepAvailable() ? "checking" : "cep-unavailable",
  );
  const [contextSnapshot, setContextSnapshot] =
    useState<HostContextSnapshot | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const refreshInFlightRef = useRef(false);

  const fetchContext = useCallback(async () => {
    if (refreshInFlightRef.current || !bridge.isReady()) {
      return;
    }

    refreshInFlightRef.current = true;
    setContextLoading(true);
    setContextError(null);

    try {
      const res = await bridge.invoke<HostContextSnapshot & JsonValue>(
        "context.getSnapshot",
      );
      if (!mountedRef.current) {
        return;
      }
      if (res.ok) {
        setContextSnapshot(res.data);
      } else {
        setContextError(res.error.message);
      }
    } catch (err) {
      if (!mountedRef.current) {
        return;
      }
      setContextError(
        err instanceof Error ? err.message : "Failed to load host context.",
      );
    } finally {
      refreshInFlightRef.current = false;
      if (mountedRef.current) {
        setContextLoading(false);
      }
    }
  }, [bridge]);

  useEffect(() => {
    mountedRef.current = true;

    if (!bridge.isCepAvailable()) {
      setConnectionState("cep-unavailable");
      return () => {
        mountedRef.current = false;
      };
    }

    let cancelled = false;

    const unsubscribeTheme = bridge.onThemeChanged(() => {
      // Theme update hook registered; theme tokens will be wired in a later stage.
    });

    void bridge.checkHostReadiness().then((ready) => {
      if (cancelled) {
        return;
      }
      setConnectionState(ready ? "connected" : "host-not-initialized");
      if (ready) {
        void fetchContext();
      }
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      unsubscribeTheme();
    };
  }, [bridge, fetchContext]);

  const status = getStatusLabels(connectionState);
  const activeComp = contextSnapshot?.activeComp ?? null;
  const selectedLayers = contextSnapshot?.selectedLayers ?? [];
  const projectLabel =
    contextSnapshot?.projectName && contextSnapshot.projectName.length > 0
      ? contextSnapshot.projectName
      : "Untitled project";

  return (
    <div className="ms-shell">
      <StatusHeader
        version="v0.1.0"
        connectionLabel={status.header}
        connected={status.connected}
      />

      <main className="ms-main">
        <section className="ms-hero" aria-labelledby="ms-welcome-heading">
          <h1 id="ms-welcome-heading" className="ms-heading">
            Welcome to Motion Suite
          </h1>
          <p className="ms-subtitle">
            Your creative workspace for After Effects.
          </p>
        </section>

        <section className="ms-section" aria-labelledby="ms-foundation-title">
          <div className="ms-section-header">
            <h2 id="ms-foundation-title" className="ms-section-title">
              Phase 1 Foundation
            </h2>
            <span className="ms-section-tag">Panel UI</span>
          </div>

          <dl className="ms-status-list">
            <div className="ms-status-row">
              <dt className="ms-status-label">UI</dt>
              <dd className="ms-status-value">
                <span
                  className="ms-status-dot ms-status-dot--ready"
                  aria-hidden="true"
                />
                <span>Ready</span>
              </dd>
            </div>

            <div className="ms-status-row">
              <dt className="ms-status-label">Host</dt>
              <dd className="ms-status-value">
                <span className={status.hostDot} aria-hidden="true" />
                <span>{status.host}</span>
              </dd>
            </div>

            <div className="ms-status-row">
              <dt className="ms-status-label">Bridge</dt>
              <dd className="ms-status-value">
                <span className={status.bridgeDot} aria-hidden="true" />
                <span>{status.bridge}</span>
              </dd>
            </div>
          </dl>

          <p className="ms-note">{status.note}</p>
        </section>

        {connectionState === "connected" && (
          <section className="ms-section" aria-labelledby="ms-context-title">
            <div className="ms-section-header">
              <h2 id="ms-context-title" className="ms-section-title">
                Host Context
              </h2>
              <button
                type="button"
                className="ms-button"
                onClick={() => void fetchContext()}
                disabled={contextLoading}
              >
                {contextLoading ? "Refreshing..." : "Refresh"}
              </button>
            </div>

            {contextError && (
              <p className="ms-error" role="alert">
                {contextError}
              </p>
            )}

            {contextSnapshot ? (
              <div className="ms-context-groups">
                <dl className="ms-status-list">
                  <div className="ms-status-row">
                    <dt className="ms-status-label">Project</dt>
                    <dd className="ms-status-value ms-context-value">
                      {contextSnapshot.hasProject === false
                        ? "No project open"
                        : `${projectLabel}${contextSnapshot.hasUnsavedChanges ? " *" : ""}`}
                    </dd>
                  </div>
                </dl>

                <div className="ms-context-block">
                  <div className="ms-context-subtitle">Composition</div>
                  {activeComp ? (
                    <dl className="ms-status-list">
                      <div className="ms-status-row">
                        <dt className="ms-status-label">Name</dt>
                        <dd className="ms-status-value ms-context-value">
                          {activeComp.name}
                        </dd>
                      </div>
                      <div className="ms-status-row">
                        <dt className="ms-status-label">Size</dt>
                        <dd className="ms-status-value">
                          {typeof activeComp.width === "number" &&
                          typeof activeComp.height === "number"
                            ? `${activeComp.width} × ${activeComp.height}`
                            : "—"}
                        </dd>
                      </div>
                      <div className="ms-status-row">
                        <dt className="ms-status-label">FPS</dt>
                        <dd className="ms-status-value">
                          {formatNumber(activeComp.frameRate)}
                        </dd>
                      </div>
                      <div className="ms-status-row">
                        <dt className="ms-status-label">Duration</dt>
                        <dd className="ms-status-value">
                          {formatNumber(activeComp.duration, "s")}
                        </dd>
                      </div>
                      <div className="ms-status-row">
                        <dt className="ms-status-label">Current Time</dt>
                        <dd className="ms-status-value">
                          {formatNumber(activeComp.currentTime, "s")}
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="ms-context-empty">No active composition</p>
                  )}
                </div>

                <div className="ms-context-block">
                  <div className="ms-context-subtitle">
                    Selected Layers ({selectedLayers.length})
                  </div>
                  {selectedLayers.length > 0 ? (
                    <ul className="ms-layer-list">
                      {selectedLayers.map((layer) => (
                        <li key={`${layer.index}-${layer.name}`} className="ms-layer-item">
                          <span className="ms-layer-name">{layer.name}</span>
                          {layer.type && (
                            <span className="ms-layer-type">{layer.type}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ms-context-empty">No layers selected</p>
                  )}
                </div>
              </div>
            ) : (
              !contextError && (
                <p className="ms-context-empty">
                  {contextLoading ? "Loading context..." : "No context loaded."}
                </p>
              )
            )}
          </section>
        )}
      </main>

      <footer className="ms-footer">
        <span className="ms-footer-name">Motion Suite</span>
        <span>Foundation build</span>
      </footer>
    </div>
  );
};
