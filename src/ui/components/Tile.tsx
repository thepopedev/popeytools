import React from "react";

export type TileAccent = "easing" | "shapes" | "text" | "layers" | "presets";

export interface TileProps {
  title: string;
  description: string;
  accent: TileAccent;
  icon: React.ReactNode;
  badge?: string;
  featured?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export const Tile: React.FC<TileProps> = ({
  title,
  description,
  accent,
  icon,
  badge,
  featured = false,
  disabled = false,
  onClick,
}) => {
  const classes = [
    "ms-tile",
    `ms-tile--${accent}`,
    featured ? "ms-tile--featured" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      className={classes}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
    >
      <div className="ms-tile-top">
        <span className="ms-tile-icon" aria-hidden="true">
          {icon}
        </span>
        {badge && (
          <span
            className={`ms-tile-badge${!disabled ? " ms-tile-badge--ready" : ""}`}
          >
            {badge}
          </span>
        )}
      </div>
      <div>
        <div className="ms-tile-label">{title}</div>
        <div className="ms-tile-desc">{description}</div>
      </div>
    </button>
  );
};
