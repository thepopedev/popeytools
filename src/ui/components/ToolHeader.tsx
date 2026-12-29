import React from "react";

export interface ToolHeaderProps {
  title: string;
  onBack: () => void;
  action?: React.ReactNode;
}

export const ToolHeader: React.FC<ToolHeaderProps> = ({
  title,
  onBack,
  action,
}) => {
  return (
    <div className="ms-tool-header">
      <div className="ms-tool-header-left">
        <button
          type="button"
          className="ms-button"
          onClick={onBack}
          aria-label="Back to Home"
        >
          ← Back
        </button>
        <h1 className="ms-tool-title">{title}</h1>
      </div>
      {action}
    </div>
  );
};
