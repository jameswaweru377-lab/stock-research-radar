/** A fresh key: the site used to be dark by default, so an older saved value would hide the new light design. */
export const themeKey = "radar.theme.v2";
/** Runs before the workspace paints so a saved theme is not replaced by a flash of light. */
export const themeBootstrapScript = `(function() {
  var theme;
  try { theme = localStorage.getItem("${themeKey}"); } catch {}
  if (theme === "system") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  if (theme !== "light" && theme !== "dark") theme = "light";
  document.documentElement.dataset.theme = theme;
})();`;
