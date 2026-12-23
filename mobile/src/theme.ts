import type {BusinessKind} from "@radar/business-color";

/** Colours from the website: src/app/trading-terminal.css and section 1 of src/app/design.css. */
export type Theme = Record<"bg" | "panel" | "surface" | "ink" | "sub" | "line" | "up" | "down" | "action" | "actionInk", string>;
export type ThemeName = "dark" | "light";
export const themes: Record<ThemeName, Theme> = {
  dark: {bg: "#0e1526", panel: "#1a2338", surface: "#28334d", ink: "#f2f5fb", sub: "#b0bbd0", line: "#2d3954", up: "#4fd08c", down: "#ff8089", action: "#f2f5fb", actionInk: "#13202b"},
  light: {bg: "#ffffff", panel: "#f0f4f6", surface: "#e3eaee", ink: "#13202b", sub: "#53616c", line: "#d8e0e5", up: "#0a7a43", down: "#c4202e", action: "#13202b", actionInk: "#ffffff"},
};
export const yellow = "#ffbe0b", dark = "#13202b";

export function kindColors(name: ThemeName): Record<BusinessKind, {fill: string; ink: string}> {
  return {
    tech: {fill: "#2448e8", ink: "#ffffff"}, health: {fill: "#cf2a6f", ink: "#ffffff"}, money: {fill: "#006d77", ink: "#ffffff"},
    shop: {fill: "#ffbe0b", ink: dark}, energy: {fill: "#ff7438", ink: dark}, make: {fill: name === "dark" ? "#8a5c43" : "#6b4632", ink: "#ffffff"},
    media: {fill: "#5cbcf5", ink: dark}, coin: {fill: "#5d2a8c", ink: "#ffffff"}, rest: {fill: "#cfd9df", ink: dark},
  };
}
/** Darker partner of each business colour, for the chart's filled area. */
export const kindShade: Record<BusinessKind, string> = {tech: "#17235e", health: "#7d1540", money: "#00424a", shop: "#e0a400", energy: "#d95a22", make: "#4a2f20", media: "#2f8fd0", coin: "#3a1760", rest: "#a9b8c1"};
