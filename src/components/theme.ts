/** What the person picked: white, dark blue (the normal look), black, or whatever the device uses. */
export type ThemeChoice = "light" | "dark" | "black" | "system";
export const themeKey = "radar.theme.v2";
/** Runs before the workspace paints so a saved theme is not replaced by a flash of another one.
 * Black is dark mode with `data-shade="black"`, so every dark rule applies to both. */
export const themeBootstrapScript = `(function() {
  var theme;
  try { theme = localStorage.getItem("${themeKey}"); } catch {}
  if (theme === "system") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  var data = document.documentElement.dataset;
  data.theme = theme === "light" ? "light" : "dark";
  if (theme === "black") data.shade = "black"; else delete data.shade;
})();`;

export function readThemeChoice(): ThemeChoice {
  try { const value = localStorage.getItem(themeKey); if (value === "light" || value === "black" || value === "system") return value; }
  catch { if (document.documentElement.dataset.theme === "light") return "light"; }
  return "dark";
}
export function applyTheme(choice: ThemeChoice) {
  try { localStorage.setItem(themeKey, choice); } catch { /* this tab still changes */ }
  const data = document.documentElement.dataset;
  data.theme = choice === "light" || choice === "system" && !window.matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark";
  if (choice === "black") data.shade = "black"; else delete data.shade;
  data.themePreference = choice;
}
const darkShadeKey = "radar.theme.dark";
/** The sun and moon button: white, or the dark look last chosen in settings. */
export function toggleTheme() {
  const data = document.documentElement.dataset;
  if (data.theme === "dark") {
    try { localStorage.setItem(darkShadeKey, data.shade === "black" ? "black" : "dark"); } catch { /* falls back to dark blue */ }
    return applyTheme("light");
  }
  let shade: ThemeChoice = "dark";
  try { if (localStorage.getItem(darkShadeKey) === "black") shade = "black"; } catch { /* dark blue */ }
  applyTheme(shade);
}
