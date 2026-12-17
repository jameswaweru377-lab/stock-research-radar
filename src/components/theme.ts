/** Looks that are a shade of white or of dark: each one is `data-theme` plus `data-shade`, so every light or dark rule still applies. */
const shades = { black: "dark", plum: "dark", forest: "dark", mocha: "dark", sand: "light", mint: "light", blush: "light" } as const;
type Shade = keyof typeof shades;
export type ThemeChoice = "light" | "dark" | "system" | Shade;
const isShade = (value: unknown): value is Shade => typeof value === "string" && Object.hasOwn(shades, value);
export const themeKey = "radar.theme.v2";
/** Runs before the workspace paints so a saved theme is not replaced by a flash of another one. */
export const themeBootstrapScript = `(function() {
  var theme;
  try { theme = localStorage.getItem("${themeKey}"); } catch {}
  if (theme === "system") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  var shades = ${JSON.stringify(shades)}, shade = Object.keys(shades).indexOf(theme) >= 0;
  var data = document.documentElement.dataset;
  data.theme = shade ? shades[theme] : theme === "light" ? "light" : "dark";
  if (shade) data.shade = theme; else delete data.shade;
})();`;

export function readThemeChoice(): ThemeChoice {
  try { const value = localStorage.getItem(themeKey); if (value === "light" || value === "system" || isShade(value)) return value; }
  catch { if (document.documentElement.dataset.theme === "light") return "light"; }
  return "dark";
}
export function applyTheme(choice: ThemeChoice) {
  try { localStorage.setItem(themeKey, choice); } catch { /* this tab still changes */ }
  const data = document.documentElement.dataset;
  data.theme = isShade(choice) ? shades[choice] : choice === "light" || choice === "system" && !window.matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark";
  if (isShade(choice)) data.shade = choice; else delete data.shade;
  data.themePreference = choice;
}
const lastLook = { dark: "radar.theme.dark", light: "radar.theme.light" } as const;
/** The sun and moon button: swaps between the light look and the dark look last chosen in settings. */
export function toggleTheme() {
  const data = document.documentElement.dataset, from = data.theme === "light" ? "light" : "dark", to = from === "dark" ? "light" : "dark";
  let next: ThemeChoice = to;
  try {
    localStorage.setItem(lastLook[from], data.shade ?? from);
    const saved = localStorage.getItem(lastLook[to]);
    if (isShade(saved) && shades[saved] === to) next = saved;
  } catch { /* plain white or dark blue */ }
  applyTheme(next);
}
