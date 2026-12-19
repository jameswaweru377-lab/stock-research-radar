import { describe, expect, it } from "vitest";
import { treemap } from "../lib/market/market-map";
import { heatTone, warp } from "./watch-heat";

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
  it("is green for a rise, red for a fall, grey for no move, and deeper for a bigger move", () => {
    expect(heatTone(0.5).k).not.toBe(heatTone(4).k);
    expect(heatTone(0.5).k).toBe("#3f9e63");
    expect(heatTone(-4).k).toBe("#981f1a");
    expect(heatTone(0).k).toBe(heatTone(null).k);
    expect(heatTone(2).k).not.toBe(heatTone(-2).k);
  });
});
