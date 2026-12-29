import React, { useCallback, useRef, useState } from "react";
import {
  MAX_HANDLE_Y,
  MAX_INFLUENCE,
  MIN_HANDLE_Y,
  MIN_INFLUENCE,
  handleYToSlopeFactor,
  type EasingMode,
  type SpeedPolicy,
} from "../../shared/models/easing";

export interface InfluenceGraphProps {
  inInfluence: number;
  outInfluence: number;
  outY: number;
  inY: number;
  mode: EasingMode;
  speedPolicy: SpeedPolicy;
  disabled?: boolean;
  onChangeOut: (influence: number, y: number, yChanged: boolean) => void;
  onChangeIn: (influence: number, y: number, yChanged: boolean) => void;
}

export const GRAPH_WIDTH = 280;
export const GRAPH_HEIGHT = 176;
const PAD_X = 20;
const PAD_Y = 14;
const PLOT_W = GRAPH_WIDTH - PAD_X * 2;
const PLOT_H = GRAPH_HEIGHT - PAD_Y * 2;
const Y_SPAN = MAX_HANDLE_Y - MIN_HANDLE_Y; // 2.0 (-0.5 .. 1.5)

export function clampInfluence(raw: number): number {
  if (!Number.isFinite(raw)) {
    return MIN_INFLUENCE;
  }
  const clamped = Math.max(MIN_INFLUENCE, Math.min(MAX_INFLUENCE, raw));
  return Math.round(clamped * 10) / 10;
}

export function clampHandleY(raw: number): number {
  if (!Number.isFinite(raw)) {
    return 0;
  }
  const clamped = Math.max(MIN_HANDLE_Y, Math.min(MAX_HANDLE_Y, raw));
  return Math.round(clamped * 1000) / 1000;
}

function normYToSvgY(normY: number): number {
  const ratioFromTop = (MAX_HANDLE_Y - normY) / Y_SPAN;
  return PAD_Y + ratioFromTop * PLOT_H;
}

function svgYToNormY(svgY: number): number {
  const ratioFromTop = (svgY - PAD_Y) / PLOT_H;
  return MAX_HANDLE_Y - ratioFromTop * Y_SPAN;
}

export function influenceAndYToHandleCoords(
  outInfluence: number,
  inInfluence: number,
  outY: number,
  inY: number,
) {
  const clampedOut = clampInfluence(outInfluence);
  const clampedIn = clampInfluence(inInfluence);
  const clampedOutY = clampHandleY(outY);
  const clampedInY = clampHandleY(inY);

  const startX = PAD_X;
  const startY = normYToSvgY(0);
  const endX = PAD_X + PLOT_W;
  const endY = normYToSvgY(1);

  const x1 = PAD_X + (clampedOut / 100) * PLOT_W;
  const y1 = normYToSvgY(clampedOutY);
  const x2 = PAD_X + (1 - clampedIn / 100) * PLOT_W;
  const y2 = normYToSvgY(clampedInY);

  return { startX, startY, endX, endY, x1, y1, x2, y2 };
}

export function pointerToHandleValues(
  svgX: number,
  svgY: number,
  handle: "out" | "in",
): { influence: number; y: number } {
  const ratioX = (svgX - PAD_X) / PLOT_W;
  const influence =
    handle === "out"
      ? clampInfluence(ratioX * 100)
      : clampInfluence((1 - ratioX) * 100);
  const y = clampHandleY(svgYToNormY(svgY));
  return { influence, y };
}

export const InfluenceGraph: React.FC<InfluenceGraphProps> = ({
  inInfluence,
  outInfluence,
  outY,
  inY,
  mode,
  speedPolicy,
  disabled = false,
  onChangeOut,
  onChangeIn,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<"out" | "in" | null>(null);

  const displayedOutY = speedPolicy === "zero" ? 0 : outY;
  const displayedInY = speedPolicy === "zero" ? 1 : inY;
  const coords = influenceAndYToHandleCoords(
    outInfluence,
    inInfluence,
    displayedOutY,
    displayedInY,
  );
  const outActive = mode === "out" || mode === "inOut";
  const inActive = mode === "in" || mode === "inOut";

  const outSlope = handleYToSlopeFactor(
    clampHandleY(displayedOutY),
    clampInfluence(outInfluence),
    "out",
  );
  const inSlope = handleYToSlopeFactor(
    clampHandleY(displayedInY),
    clampInfluence(inInfluence),
    "in",
  );

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number, handle: "out" | "in") => {
      const svg = svgRef.current;
      if (!svg) {
        return;
      }
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const svgX = ((clientX - rect.left) / rect.width) * GRAPH_WIDTH;
      const svgY = ((clientY - rect.top) / rect.height) * GRAPH_HEIGHT;
      const next = pointerToHandleValues(svgX, svgY, handle);

      if (handle === "out") {
        const yChanged = Math.abs(next.y - outY) > 0.0005;
        onChangeOut(next.influence, next.y, yChanged);
      } else {
        const yChanged = Math.abs(next.y - inY) > 0.0005;
        onChangeIn(next.influence, next.y, yChanged);
      }
    },
    [inY, onChangeIn, onChangeOut, outY],
  );

  const handlePointerDown = (
    e: React.PointerEvent<SVGCircleElement>,
    handle: "out" | "in",
  ) => {
    if (disabled) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(handle);
    updateFromPointer(e.clientX, e.clientY, handle);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || disabled) {
      return;
    }
    updateFromPointer(e.clientX, e.clientY, dragging);
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const policyLabel =
    speedPolicy === "curve"
      ? "Curve speed"
      : speedPolicy === "zero"
        ? "Zero speed"
        : "Preserve speed";

  const curvePath = `M ${coords.startX} ${coords.startY} C ${coords.x1} ${coords.y1}, ${coords.x2} ${coords.y2}, ${coords.endX} ${coords.endY}`;

  return (
    <div className="ms-graph-card">
      <div className="ms-graph-meta">
        <span className="ms-graph-label">Influence &amp; Slope Preview</span>
        <span className="ms-graph-pill">{policyLabel}</span>
      </div>

      <svg
        ref={svgRef}
        className={`ms-graph-svg${dragging ? " ms-graph-svg--dragging" : ""}`}
        viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
        role="img"
        aria-label={`2D easing graph: outgoing ${outInfluence}% slope ${outSlope.toFixed(2)}x, incoming ${inInfluence}% slope ${inSlope.toFixed(2)}x`}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Padded outer region border */}
        <rect
          x={PAD_X}
          y={PAD_Y}
          width={PLOT_W}
          height={PLOT_H}
          rx="4"
          className="ms-graph-frame"
        />

        {/* y=0 and y=1 value unit baselines */}
        <line
          x1={coords.startX}
          y1={coords.startY}
          x2={coords.endX}
          y2={coords.startY}
          className="ms-graph-baseline"
        />
        <line
          x1={coords.startX}
          y1={coords.endY}
          x2={coords.endX}
          y2={coords.endY}
          className="ms-graph-baseline"
        />

        {/* Vertical quartile guides */}
        <line x1={PAD_X + PLOT_W * 0.25} y1={PAD_Y} x2={PAD_X + PLOT_W * 0.25} y2={PAD_Y + PLOT_H} className="ms-graph-grid" />
        <line x1={PAD_X + PLOT_W * 0.5} y1={PAD_Y} x2={PAD_X + PLOT_W * 0.5} y2={PAD_Y + PLOT_H} className="ms-graph-grid" />
        <line x1={PAD_X + PLOT_W * 0.75} y1={PAD_Y} x2={PAD_X + PLOT_W * 0.75} y2={PAD_Y + PLOT_H} className="ms-graph-grid" />

        {/* Linear reference diagonal */}
        <line
          x1={coords.startX}
          y1={coords.startY}
          x2={coords.endX}
          y2={coords.endY}
          className="ms-graph-ref"
        />

        {/* Handle stems */}
        <line x1={coords.startX} y1={coords.startY} x2={coords.x1} y2={coords.y1} className="ms-graph-stem" />
        <line x1={coords.endX} y1={coords.endY} x2={coords.x2} y2={coords.y2} className="ms-graph-stem" />

        {/* Normalized influence & slope curve */}
        <path d={curvePath} className="ms-graph-curve" />

        {/* Anchor endpoints */}
        <circle cx={coords.startX} cy={coords.startY} r="3.5" className="ms-graph-anchor" />
        <circle cx={coords.endX} cy={coords.endY} r="3.5" className="ms-graph-anchor" />

        {/* 2D draggable Out handle */}
        <circle
          cx={coords.x1}
          cy={coords.y1}
          r={dragging === "out" ? 8 : 6.5}
          className={`ms-graph-handle${outActive ? " ms-graph-handle--active" : ""}${dragging === "out" ? " ms-graph-handle--dragging" : ""}`}
          onPointerDown={(e) => handlePointerDown(e, "out")}
        />

        {/* 2D draggable In handle */}
        <circle
          cx={coords.x2}
          cy={coords.y2}
          r={dragging === "in" ? 8 : 6.5}
          className={`ms-graph-handle${inActive ? " ms-graph-handle--active" : ""}${dragging === "in" ? " ms-graph-handle--dragging" : ""}`}
          onPointerDown={(e) => handlePointerDown(e, "in")}
        />
      </svg>

      <div className="ms-graph-slopes">
        <span>Out slope: {outSlope.toFixed(2)}×</span>
        <span>In slope: {inSlope.toFixed(2)}×</span>
      </div>

      <p className="ms-graph-disclaimer">
        Normalized influence &amp; slope preview — scales each property dimension&apos;s segment speed (not an exact AE Value Graph).
      </p>
    </div>
  );
};
