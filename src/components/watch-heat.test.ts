import { describe, expect, it } from "vitest";
import { treemap } from "../lib/market/market-map";
import { heatScale, heatTone, warp } from "./watch-heat";

describe("heat map stretch", () => {
  const W = 640, H = 400, boxes = treemap([5, 4, 3, 3, 2, 1], { x: 0, y: 0, w: W, h: H });
  it("grows the hovered block, keeps every block in place and leaves no gaps", () => {
    const moved = boxes.map(box => warp(box, boxes[2], W, H, 1.7, 1.3));
    expect(moved[2].w).toBeGreaterThan(boxes[2].w);
    expect(moved[2].h).toBeGreaterThan(boxes[2].h);
    expect(moved.reduce((sum, box) => sum + box.w * box.h, 0)).toBeCloseTo(W * H, 3);
    moved.forEach((box, i) => { expect(box.x).toBeGreaterThanOrEqual(-1e-9); expect(box.x + box.w).toBeLessThanOrEqual(W + 1e-9); expect(Math.sign(box.x - moved[2].x)).toBe(Math.sign(boxes[i].x - boxes[2].x) || Math.sign(box.x - moved[2].x)); });
  });
  it("leaves a block that fills the whole map alone", () => {
    const only = treemap([1], { x: 0, y: 0, w: W, h: H })[0];
    expect(warp(only, only, W, H, 1.7, 1.3)).toEqual(only);
  });
});

describe("heat map colour", () => {
  const big = heatScale([90, 10, -4]);
  it("gives the biggest move on screen the deepest shade and grades the rest smoothly", () => {
    expect(big).toBe(90);
    expect(heatTone(90, big).t).toBe(1);
    expect(heatTone(10, big).t).toBeCloseTo(1 / 3, 2);
    expect(heatTone(50, big).t).toBeGreaterThan(heatTone(40, big).t);
  });
  it("keeps a quiet day pale, and tells rises, falls and no move apart", () => {
    expect(heatScale([0.4, -0.8])).toBe(3);
    expect(heatTone(0.8, 3).t).toBeLessThan(0.6);
    expect(heatTone(2, 3).k).not.toBe(heatTone(-2, 3).k);
    expect(heatTone(0).k).toBe(heatTone(null).k);
  });
  it("gives every stock its own shade when all moved a lot", () => {
    const scale = heatScale([6, 7, 8]);
    expect(new Set([6, 7, 8].map(c => heatTone(c, scale).k)).size).toBe(3);
  });
});
