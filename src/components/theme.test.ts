import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { themeBootstrapScript } from "./theme";

function initialTheme(saved: string | null, darkSystem = false, blocked = false) {
  const document = { documentElement: { dataset: {} as { theme?: string } } };
  runInNewContext(themeBootstrapScript, {
    document,
    localStorage: { getItem: () => {
      if (blocked) throw new Error("Storage access blocked");
      return saved;
    } },
    window: { matchMedia: () => ({ matches: darkSystem }) },
  });
  return document.documentElement.dataset.theme;
}

describe("theme bootstrapping before the workspace paints", () => {
  it("restores the user's light selection even on a dark system", () => {
    expect(initialTheme("light", true)).toBe("light");
  });
  it("restores the user's dark selection even on a light system", () => {
    expect(initialTheme("dark", false)).toBe("dark");
  });
  it("defaults to light when no valid preference is saved", () => {
    expect(initialTheme(null, true)).toBe("light");
    expect(initialTheme("unknown", false)).toBe("light");
    expect(initialTheme(null, false)).toBe("light");
  });
  it("uses light when storage access fails", () => {
    expect(initialTheme(null, false, true)).toBe("light");
  });
  it("honors an explicit system setting", () => {
    expect(initialTheme("system", false)).toBe("light");
    expect(initialTheme("system", true)).toBe("dark");
  });
});
