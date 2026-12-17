"use client";
import { useSyncExternalStore } from "react";
import { applyTheme, readThemeChoice, type ThemeChoice } from "./theme";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-shade", "data-theme-preference"] });
  window.addEventListener("storage", onChange);
  return () => { observer.disconnect(); window.removeEventListener("storage", onChange); };
}
const choices: [ThemeChoice, string, string][] = [["dark", "Dark blue", "The normal look"], ["light", "White", "Bright, for daytime"], ["black", "Black", "Darkest, easy at night"], ["plum", "Plum", "Dark with a purple evening tint"], ["forest", "Forest", "Deep green, calm"], ["mocha", "Mocha", "Dark coffee brown, warm"], ["sand", "Sand", "Light and warm, like paper"], ["mint", "Mint", "Light and fresh"], ["blush", "Blush", "Light with a soft pink"], ["system", "Same as my device", "Changes with your phone or computer"]];
export function ThemePicker() {
  const choice = useSyncExternalStore<ThemeChoice>(subscribe, readThemeChoice, () => "dark");
  return <section id="theme" className="d-col" aria-labelledby="theme-title"><h2 id="theme-title" className="d-h2">Theme</h2>
    <div className="theme-choices" role="group" aria-label="Website theme">{choices.map(([value, label, note]) => <button key={value} type="button" aria-pressed={choice === value} onClick={() => applyTheme(value)}>
      <span data-look={value} aria-hidden="true"><i data-kind="tech"/><i data-kind="shop"/><i data-kind="health"/></span><b>{label}</b><small>{note}</small></button>)}</div>
    <p className="d-note">Saved in this browser. The sun and moon button at the top switches between your last light look and your last dark look.</p></section>;
}
