import type { CSSProperties } from "react";

export type Appearance = { color: string; glassOpacity: number; glassBlur: number };
export const DEFAULT_APPEARANCE: Appearance = { color: "#b8defa", glassOpacity: 76, glassBlur: 18 };

/** Lighten dark custom colours enough to keep charcoal labels readable on buttons. */
export function pastelColor(color: string): string {
  if (!/^#[a-f0-9]{6}$/i.test(color)) return DEFAULT_APPEARANCE.color;
  const rgb = (color.match(/[a-f\d]{2}/gi) ?? []).map(v => parseInt(v, 16));
  const luminance = () => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
  while (luminance() < .46) for (let i = 0; i < 3; i++) rgb[i] = Math.min(255, Math.ceil(rgb[i] + (255 - rgb[i]) * .12));
  return `#${rgb.map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

export function appearanceStyle(appearance: Appearance): CSSProperties {
  return { "--theme-color": pastelColor(appearance.color), "--glass-opacity": `${appearance.glassOpacity}%`, "--glass-blur": `${appearance.glassBlur}px` } as CSSProperties;
}
