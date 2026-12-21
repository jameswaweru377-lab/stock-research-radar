import {describe, expect, it, vi} from "vitest";
import type {PointerEvent as ReactPointerEvent, KeyboardEvent, MouseEvent} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {ChartPoint} from "../lib/market/chart-tools";
import {chartPointerHandlers, type ChartDrag, type ChartPointerContext} from "./chart-pointer-handlers";

const bars: ChartBar[] = Array.from({length: 10}, (_, i) => ({
  timestamp: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
  open: 100 + i, high: 105 + i, low: 95 + i, close: 102 + i, volume: 100,
}));
const ref = <T>(current: T) => ({current});
function setup(overrides: Partial<ChartPointerContext> = {}) {
  const state = {
    drag: ref<ChartDrag | null>(null),
    drawingStart: ref<ChartPoint | null>(null),
    lastTap: ref<{time: number; x: number; y: number} | null>(null),
    touchPoints: ref(new Map<number, {x: number; y: number}>()),
    pinchDistance: ref<number | null>(null),
  };
  const callbacks = {
    shift: vi.fn(), zoom: vi.fn(), reset: vi.fn(), selectTool: vi.fn(), addDrawing: vi.fn(),
    setCursor: vi.fn(), setManualPrice: vi.fn(), setTextDraft: vi.fn(), setDraft: vi.fn(),
  };
  const context: ChartPointerContext = {
    state, width: 300, height: 200, left: 10, right: 290, top: 10,
    priceBottom: 160, finalBottom: 190, minT: 50, maxT: 200, axis: "linear",
    step: 10, slots: 40, fullWorkspace: true, visible: bars, magnet: false, tool: "crosshair",
    indexAt: px => Math.floor((px - 10) / 10), yPrice: py => 200 - py,
    ...callbacks, ...overrides,
  };
  const handlers = {
    onKeyDown: (e: Parameters<typeof chartPointerHandlers.onKeyDown>[0]) => chartPointerHandlers.onKeyDown(e, context),
    onPointerDown: (e: Parameters<typeof chartPointerHandlers.onPointerDown>[0]) => chartPointerHandlers.onPointerDown(e, context),
    onPointerUp: (e: Parameters<typeof chartPointerHandlers.onPointerUp>[0]) => chartPointerHandlers.onPointerUp(e, context),
    onPointerCancel: (e: Parameters<typeof chartPointerHandlers.onPointerCancel>[0]) => chartPointerHandlers.onPointerCancel(e, context),
    onDoubleClick: (e: Parameters<typeof chartPointerHandlers.onDoubleClick>[0]) => chartPointerHandlers.onDoubleClick(e, context),
    onPointerLeave: (e: Parameters<typeof chartPointerHandlers.onPointerLeave>[0]) => chartPointerHandlers.onPointerLeave(e, context),
    onPointerMove: (e: Parameters<typeof chartPointerHandlers.onPointerMove>[0]) => chartPointerHandlers.onPointerMove(e, context),
  };
  const target = {
    getBoundingClientRect: () => ({left: 0, top: 0, width: 300, height: 200}),
    setPointerCapture: vi.fn(), hasPointerCapture: vi.fn(() => true), releasePointerCapture: vi.fn(),
  };
  function pointer(overrides: Partial<ReactPointerEvent<SVGSVGElement>> = {}) {
    return {button: 0, clientX: 25, clientY: 100, pointerType: "mouse", pointerId: 1,
      timeStamp: 100, currentTarget: target, preventDefault: vi.fn(), ...overrides} as unknown as ReactPointerEvent<SVGSVGElement>;
  }
  return {state, callbacks, handlers, target, pointer};
}

describe("chart plot gestures", () => {
  it("preserves keyboard steps, zoom, reset and drawing escape", () => {
    const {handlers: h, callbacks: c} = setup();
    for (const key of ["ArrowLeft", "ArrowRight", "+", "=", "-", "Home", "Escape", "Tab"]) {
      const preventDefault = vi.fn();
      h.onKeyDown({key, preventDefault} as unknown as KeyboardEvent<SVGSVGElement>);
      expect(preventDefault).toHaveBeenCalledTimes(key === "Tab" ? 0 : 1);
    }
    expect(c.shift.mock.calls).toEqual([[-5], [5]]);
    expect(c.zoom.mock.calls).toEqual([[1], [1], [-1]]);
    expect(c.reset).toHaveBeenCalledOnce();
    expect(c.selectTool).toHaveBeenCalledWith("crosshair");
  });

  it("uses the same signed pan step, vertical threshold and capture lifecycle", () => {
    const {handlers: h, callbacks: c, state, target, pointer: p} = setup();
    h.onPointerDown(p({button: 2}));
    h.onPointerDown(p({clientX: 5}));
    expect(target.setPointerCapture).not.toHaveBeenCalled();
    h.onPointerDown(p());
    expect(target.setPointerCapture).toHaveBeenCalledWith(1);
    h.onPointerMove(p({clientX: 34, clientY: 103}));
    expect(c.shift).not.toHaveBeenCalled();
    expect(c.setManualPrice).not.toHaveBeenCalled();
    h.onPointerMove(p({clientX: 46, clientY: 104}));
    expect(c.shift).toHaveBeenCalledWith(-2);
    expect(c.setManualPrice).toHaveBeenCalledWith({minT: 54, maxT: 204, axis: "linear"});
    h.onPointerMove(p({clientX: 35, clientY: 104}));
    expect(c.shift.mock.calls).toEqual([[-2], [1]]);
    h.onPointerUp(p());
    expect(state.drag.current).toBeNull();
    expect(target.releasePointerCapture).toHaveBeenCalledWith(1);
  });

  it("preserves hovering, plot boundaries and leaving an active drag", () => {
    const {handlers: h, callbacks: c, pointer: p} = setup();
    h.onPointerMove(p());
    expect(c.setCursor).toHaveBeenLastCalledWith({index: 1, y: 100});
    h.onPointerMove(p({clientX: 150}));
    expect(c.setCursor).toHaveBeenLastCalledWith(null);
    h.onPointerDown(p());
    const calls = c.setCursor.mock.calls.length;
    h.onPointerLeave(p());
    expect(c.setCursor).toHaveBeenCalledTimes(calls);
    h.onPointerUp(p());
    h.onPointerLeave(p());
    expect(c.setCursor).toHaveBeenCalledTimes(calls + 1);
  });

  it("uses the unchanged pinch thresholds and clears touch state on release", () => {
    const {handlers: h, callbacks: c, state, pointer: p} = setup();
    h.onPointerDown(p({pointerType: "touch", clientX: 25}));
    h.onPointerDown(p({pointerId: 2, pointerType: "touch", clientX: 75}));
    expect(state.pinchDistance.current).toBe(50);
    h.onPointerMove(p({pointerId: 2, pointerType: "touch", clientX: 81}));
    expect(c.zoom).not.toHaveBeenCalled();
    h.onPointerMove(p({pointerId: 2, pointerType: "touch", clientX: 83}));
    expect(c.zoom).toHaveBeenLastCalledWith(1);
    h.onPointerMove(p({pointerId: 2, pointerType: "touch", clientX: 74}));
    expect(c.zoom.mock.calls).toEqual([[1], [-1]]);
    h.onPointerUp(p({pointerId: 2, pointerType: "touch"}));
    expect(state.pinchDistance.current).toBeNull();
    h.onPointerUp(p({pointerType: "touch"}));
    expect(state.touchPoints.current.size).toBe(0);
    expect(c.reset).not.toHaveBeenCalled();
  });

  it("resets only for nearby stationary taps inside the time threshold", () => {
    const {handlers: h, callbacks: c, pointer: p} = setup();
    const tap = (timeStamp: number, clientX = 25) => {
      const event = p({pointerType: "touch", timeStamp, clientX});
      h.onPointerDown(event);
      h.onPointerUp(event);
    };
    tap(100); tap(450);
    expect(c.reset).not.toHaveBeenCalled();
    tap(500, 49);
    expect(c.reset).not.toHaveBeenCalled();
    tap(600, 50);
    expect(c.reset).toHaveBeenCalledOnce();
    h.onDoubleClick({preventDefault: vi.fn()} as unknown as MouseEvent<SVGSVGElement>);
    expect(c.reset).toHaveBeenCalledTimes(2);
  });

  it("retains drawing preview, magnetic snapping, and final commit", () => {
    const {handlers: h, callbacks: c, state, pointer: p} = setup({tool: "trend", magnet: true});
    const a = {timestamp: bars[1].timestamp, price: 101};
    const b = {timestamp: bars[3].timestamp, price: 108};
    h.onPointerDown(p({clientY: 99}));
    expect(state.drawingStart.current).toEqual(a);
    expect(c.setDraft).toHaveBeenLastCalledWith({kind: "trend", a, b: a});
    h.onPointerMove(p({clientX: 45, clientY: 92}));
    expect(c.setDraft).toHaveBeenLastCalledWith({kind: "trend", a, b});
    h.onPointerUp(p({clientX: 45, clientY: 92}));
    expect(c.addDrawing).toHaveBeenCalledWith({kind: "trend", a, b});
    expect(c.setDraft).toHaveBeenLastCalledWith(null);
    expect(state.drawingStart.current).toBeNull();
    h.onDoubleClick({preventDefault: vi.fn()} as unknown as MouseEvent<SVGSVGElement>);
    expect(c.reset).not.toHaveBeenCalled();
  });

  it("retains single-point levels, markers and text placement", () => {
    const point = {timestamp: bars[1].timestamp, price: 100};
    for (const tool of ["horizontal", "vertical"] as const) {
      const {handlers: h, callbacks: c, pointer: p} = setup({tool});
      h.onPointerDown(p());
      expect(c.addDrawing).toHaveBeenCalledWith({kind: tool, a: point, b: point});
    }
    const {handlers: h, callbacks: c, pointer: p} = setup({tool: "text"});
    h.onPointerDown(p());
    expect(c.setTextDraft).toHaveBeenCalledWith({point, x: 25, y: 100});
    h.onPointerDown(p({clientY: 170}));
    expect(c.setTextDraft).toHaveBeenCalledOnce();
  });

  it("cancels in-progress drawings without committing and clears all gesture refs", () => {
    const {handlers: h, callbacks: c, state, pointer: p} = setup({tool: "rectangle"});
    h.onPointerDown(p());
    state.lastTap.current = {time: 1, x: 25, y: 100};
    state.touchPoints.current.set(1, {x: 25, y: 100});
    state.pinchDistance.current = 10;
    h.onPointerCancel(p());
    h.onPointerUp(p());
    expect(c.addDrawing).not.toHaveBeenCalled();
    expect(c.setDraft).toHaveBeenLastCalledWith(null);
    expect(c.setCursor).toHaveBeenLastCalledWith(null);
    expect(state.drag.current).toBeNull();
    expect(state.drawingStart.current).toBeNull();
    expect(state.lastTap.current).toBeNull();
    expect(state.pinchDistance.current).toBeNull();
    expect(state.touchPoints.current.size).toBe(0);
  });
});
