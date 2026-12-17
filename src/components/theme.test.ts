import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { themeBootstrapScript } from "./theme";

function initialTheme(saved: string | null, darkSystem = false, blocked = false) {
  const document = { documentElement: { dataset: {} as { theme?: string; shade?: string } } };
  runInNewContext(themeBootstrapScript, {
    document,
    localStorage: { getItem: () => {
      if (blocked) throw new Error("Storage access blocked");
      return saved;
    } },
    window: { matchMedia: () => ({ matches: darkSystem }) },
  });
  return [document.documentElement.dataset.theme, document.documentElement.dataset.shade].filter(Boolean).join(" ");
}

describe("theme bootstrapping before the workspace paints", () => {
  it("restores the user's light selection even on a dark system", () => {
    expect(initialTheme("light", true)).toBe("light");
  });
  it("restores the user's dark selection even on a light system", () => {
    expect(initialTheme("dark", false)).toBe("dark");
  });
  it("defaults to dark blue when no valid preference is saved", () => {
    expect(initialTheme(null, true)).toBe("dark");
    expect(initialTheme("unknown", false)).toBe("dark");
    expect(initialTheme(null, false)).toBe("dark");
  });
  it("uses dark blue when storage access fails", () => {
    expect(initialTheme(null, false, true)).toBe("dark");
  });
  it("keeps black as a shade of dark, so every dark rule still applies", () => {
    expect(initialTheme("black", false)).toBe("dark black");
  });
  it("restores the extra looks on top of the right base", () => {
    expect(initialTheme("plum")).toBe("dark plum");
    expect(initialTheme("sand", true)).toBe("light sand");
    expect(initialTheme("toString")).toBe("dark");
  });
  it("honors an explicit system setting", () => {
    expect(initialTheme("system", false)).toBe("light");
    expect(initialTheme("system", true)).toBe("dark");
  });
});
