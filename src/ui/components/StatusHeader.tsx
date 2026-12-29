import React from "react";

export interface StatusHeaderProps {
  version: string;
  connectionLabel: string;
  connected?: boolean;
}

export const StatusHeader: React.FC<StatusHeaderProps> = ({
  version,
  connectionLabel,
  connected = false,
}) => {
  return (
    <header className="ms-header">
      <div className="ms-brand">
        <span className="ms-brand-mark" aria-hidden="true" />
        <span className="ms-brand-name">Motion Suite</span>
        <span className="ms-version">{version}</span>
      </div>
      <div
        className="ms-status-pill"
        role="status"
        aria-live="polite"
      >
        <span
          className={`ms-status-dot${connected ? " ms-status-dot--ready" : ""}`}
          aria-hidden="true"
        />
        <span>{connectionLabel}</span>
      </div>
    </header>
  );
};
