import {expect, it} from "vitest";
import {kindColors, themes} from "./theme";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(at => {
    const v = parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

it.each(["dark", "light"] as const)("keeps %s text readable", name => {
  const t = themes[name];
  for (const [text, ground] of [[t.ink, t.bg], [t.sub, t.bg], [t.up, t.bg], [t.down, t.bg], [t.ink, t.panel], [t.sub, t.panel], [t.actionInk, t.action]] as const) expect(contrast(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  for (const [kind, {fill, ink}] of Object.entries(kindColors(name))) expect(contrast(ink, fill), kind).toBeGreaterThanOrEqual(4.5);
});
