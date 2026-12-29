import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusHeader } from "./components/StatusHeader";
import { HomeScreen } from "./screens/HomeScreen";
import { EasingScreen } from "./screens/EasingScreen";
import { QuickToolsScreen } from "./screens/QuickToolsScreen";
import { CepHostBridge } from "./bridge/CepHostBridge";
import type { JsonValue } from "../shared/bridge/rpcTypes";
import type { HostContextSnapshot } from "../shared/models/hostContext";

type ConnectionState =
  | "cep-unavailable"
  | "checking"
  | "host-not-initialized"
  | "connected";

type ActiveScreen = "home" | "easing" | "quickTools";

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
  const [screen, setScreen] = useState<ActiveScreen>("home");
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
      // Theme update hook registered; dynamic skin mapping can be wired later.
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

  return (
    <div className="ms-shell">
      <StatusHeader
        version="v0.1.0"
        connectionLabel={status.header}
        connected={status.connected}
      />

      {screen === "home" ? (
        <HomeScreen
          isConnected={status.connected}
          hostLabel={status.host}
          bridgeLabel={status.bridge}
          hostDotClass={status.hostDot}
          bridgeDotClass={status.bridgeDot}
          statusNote={status.note}
          contextSnapshot={contextSnapshot}
          contextLoading={contextLoading}
          contextError={contextError}
          onRefreshContext={() => void fetchContext()}
          onOpenEasing={() => setScreen("easing")}
          onOpenQuickTools={() => setScreen("quickTools")}
        />
      ) : screen === "easing" ? (
        <EasingScreen
          bridge={bridge}
          isConnected={status.connected}
          onBack={() => setScreen("home")}
        />
      ) : (
        <QuickToolsScreen
          bridge={bridge}
          isConnected={status.connected}
          onBack={() => setScreen("home")}
          onMutated={() => void fetchContext()}
        />
      )}

      <footer className="ms-footer">
        <span className="ms-footer-name">Motion Suite</span>
        <span>Phase 2</span>
      </footer>
    </div>
  );
};
