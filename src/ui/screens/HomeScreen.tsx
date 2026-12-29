import React from "react";
import { Tile } from "../components/Tile";
import type { HostContextSnapshot } from "../../shared/models/hostContext";

export interface HomeScreenProps {
  isConnected: boolean;
  hostLabel: string;
  bridgeLabel: string;
  hostDotClass: string;
  bridgeDotClass: string;
  statusNote: string;
  contextSnapshot: HostContextSnapshot | null;
  contextLoading: boolean;
  contextError: string | null;
  onRefreshContext: () => void;
  onOpenEasing: () => void;
  onOpenQuickTools: () => void;
}

function formatNumber(value: number | undefined, suffix = ""): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}${suffix}`;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  isConnected,
  hostLabel,
  bridgeLabel,
  hostDotClass,
  bridgeDotClass,
  statusNote,
  contextSnapshot,
  contextLoading,
  contextError,
  onRefreshContext,
  onOpenEasing,
  onOpenQuickTools,
}) => {
  const activeComp = contextSnapshot?.activeComp ?? null;
  const selectedLayers = contextSnapshot?.selectedLayers ?? [];
  const projectLabel =
    contextSnapshot?.projectName && contextSnapshot.projectName.length > 0
      ? contextSnapshot.projectName
      : "Untitled project";

  return (
    <main className="ms-scroll">
      <section className="ms-hero" aria-labelledby="ms-home-heading">
        <h1 id="ms-home-heading" className="ms-heading">
          Motion Suite
        </h1>
        <p className="ms-subtitle">Your creative workspace for After Effects.</p>
      </section>

      <section aria-label="Tools">
        <div className="ms-tile-grid">
          <Tile
            title="Easing Graph"
            description="Temporal ease influence, interpolation modes, and presets."
            accent="easing"
            badge="Open"
            featured
            onClick={onOpenEasing}
            icon={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 20 C 10 20, 14 4, 20 4" />
                <circle cx="4" cy="20" r="2" fill="currentColor" />
                <circle cx="20" cy="4" r="2" fill="currentColor" />
              </svg>
            }
          />

          <Tile
            title="Quick Tools"
            description="Layers, Mirror, Freeze & Effects"
            accent="layers"
            badge="Open"
            onClick={onOpenQuickTools}
            icon={
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            }
          />

          <Tile
            title="Shapes"
            description="Vector generators & rigs"
            accent="shapes"
            badge="Soon"
            disabled
            icon={
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="4" width="16" height="16" rx="4" />
              </svg>
            }
          />

          <Tile
            title="Text"
            description="Typography animators"
            accent="text"
            badge="Soon"
            disabled
            icon={
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 6h14M12 6v12" />
              </svg>
            }
          />

          <Tile
            title="Layer Tools"
            description="Align, stagger & organize"
            accent="layers"
            badge="Soon"
            disabled
            icon={
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l9 5-9 5-9-5 9-5z" />
                <path d="M3 13l9 5 9-5" />
              </svg>
            }
          />

          <Tile
            title="Presets"
            description="Saved motion library"
            accent="presets"
            badge="Soon"
            disabled
            icon={
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3l2.4 5.2L20 9l-4 3.9.9 5.6L12 15.8 7.1 18.5 8 12.9 4 9l5.6-.8L12 3z" />
              </svg>
            }
          />
        </div>
      </section>

      <section className="ms-section" aria-labelledby="ms-status-title">
        <div className="ms-section-header">
          <h2 id="ms-status-title" className="ms-section-title">
            Host Status
          </h2>
          {isConnected && (
            <button
              type="button"
              className="ms-button"
              onClick={onRefreshContext}
              disabled={contextLoading}
            >
              {contextLoading ? "Refreshing..." : "Refresh"}
            </button>
          )}
        </div>

        <dl className="ms-status-list">
          <div className="ms-status-row">
            <dt className="ms-status-label">UI</dt>
            <dd className="ms-status-value">
              <span className="ms-status-dot ms-status-dot--ready" aria-hidden="true" />
              <span>Ready</span>
            </dd>
          </div>
          <div className="ms-status-row">
            <dt className="ms-status-label">Host</dt>
            <dd className="ms-status-value">
              <span className={hostDotClass} aria-hidden="true" />
              <span>{hostLabel}</span>
            </dd>
          </div>
          <div className="ms-status-row">
            <dt className="ms-status-label">Bridge</dt>
            <dd className="ms-status-value">
              <span className={bridgeDotClass} aria-hidden="true" />
              <span>{bridgeLabel}</span>
            </dd>
          </div>
        </dl>

        {isConnected && contextError && (
          <p className="ms-error" role="alert">
            {contextError}
          </p>
        )}

        {isConnected && contextSnapshot && (
          <div className="ms-context-groups">
            <div className="ms-context-block">
              <dl className="ms-status-list">
                <div className="ms-status-row">
                  <dt className="ms-status-label">Project</dt>
                  <dd className="ms-status-value ms-context-value">
                    {contextSnapshot.hasProject === false
                      ? "No project open"
                      : `${projectLabel}${contextSnapshot.hasUnsavedChanges ? " *" : ""}`}
                  </dd>
                </div>
                <div className="ms-status-row">
                  <dt className="ms-status-label">Composition</dt>
                  <dd className="ms-status-value ms-context-value">
                    {activeComp ? activeComp.name : "No active composition"}
                  </dd>
                </div>
                {activeComp && (
                  <>
                    <div className="ms-status-row">
                      <dt className="ms-status-label">Size / FPS</dt>
                      <dd className="ms-status-value">
                        {typeof activeComp.width === "number" &&
                        typeof activeComp.height === "number"
                          ? `${activeComp.width}×${activeComp.height}`
                          : "—"}{" "}
                        · {formatNumber(activeComp.frameRate, " fps")}
                      </dd>
                    </div>
                    <div className="ms-status-row">
                      <dt className="ms-status-label">Time / Dur</dt>
                      <dd className="ms-status-value">
                        {formatNumber(activeComp.currentTime, "s")} /{" "}
                        {formatNumber(activeComp.duration, "s")}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </div>

            <div className="ms-context-block">
              <div className="ms-context-subtitle">
                Selected Layers ({selectedLayers.length})
              </div>
              {selectedLayers.length > 0 ? (
                <ul className="ms-layer-list">
                  {selectedLayers.map((layer) => (
                    <li
                      key={`${layer.index}-${layer.name}`}
                      className="ms-layer-item"
                    >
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
        )}

        {!isConnected && <p className="ms-note">{statusNote}</p>}
      </section>
    </main>
  );
};
