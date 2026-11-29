/** Runs before the workspace paints so a saved theme is not replaced by a flash of light. */
export const themeBootstrapScript = `(function() {
  var theme;
  try { theme = localStorage.getItem("radar.theme"); } catch {}
  if (theme === "system") {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  if (theme !== "light" && theme !== "dark") theme = "dark";
  document.documentElement.dataset.theme = theme;
})();`;
