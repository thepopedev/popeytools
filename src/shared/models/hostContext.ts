/**
 * Shared, UI-independent data models describing the host environment
 * and active Adobe After Effects project context.
 *
 * Fields are optional where After Effects or the runtime may not
 * supply a value.
 */

export interface HostThemeInfo {
  readonly isDark?: boolean;
  readonly panelBackgroundHex?: string;
  readonly panelBackgroundRgb?: readonly [number, number, number];
  readonly baseFontFamily?: string;
  readonly baseFontSize?: number;
  readonly highlightColorHex?: string;
}

export interface HostEnvironment {
  readonly appId?: string;
  readonly appName?: string;
  readonly appVersion?: string;
  readonly appLocale?: string;
  readonly appUILocale?: string;
  readonly osName?: string;
  readonly osVersion?: string;
  readonly isAppOnline?: boolean;
  readonly theme?: HostThemeInfo;
}

export interface LayerInfo {
  readonly index: number;
  readonly name: string;
  readonly matchName?: string;
  readonly type?: string;
  readonly enabled?: boolean;
  readonly selected?: boolean;
  readonly locked?: boolean;
  readonly shy?: boolean;
  readonly inPoint?: number;
  readonly outPoint?: number;
  readonly startTime?: number;
}

export interface ActiveCompInfo {
  readonly id?: number;
  readonly name: string;
  readonly width?: number;
  readonly height?: number;
  readonly pixelAspect?: number;
  readonly frameRate?: number;
  readonly duration?: number;
  readonly currentTime?: number;
  readonly numLayers?: number;
  readonly workAreaStart?: number;
  readonly workAreaDuration?: number;
}

export interface HostContextSnapshot {
  readonly environment?: HostEnvironment;
  readonly hasProject?: boolean;
  readonly projectName?: string | null;
  readonly hasUnsavedChanges?: boolean;
  readonly activeComp?: ActiveCompInfo | null;
  readonly selectedLayers?: ReadonlyArray<LayerInfo>;
}
