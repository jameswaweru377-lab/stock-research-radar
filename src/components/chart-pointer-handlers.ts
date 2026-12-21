import type {PointerEvent as ReactPointerEvent, SVGProps} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import type {ChartPoint, Drawing, DrawingKind} from "../lib/market/chart-tools";
import type {PriceAxisBounds} from "../lib/market/price-axis-drag";

type Axis = "linear" | "log" | "percent";
type Tool = "crosshair" | DrawingKind;
type Ref<T> = {current: T};
type Coordinates = {x: number; y: number};
export type ChartDrag = {x: number; moved: boolean; y?: number; bounds?: PriceAxisBounds & {axis: Axis; height: number}};
type GestureState = {
  drag: Ref<ChartDrag | null>;
  drawingStart: Ref<ChartPoint | null>;
  lastTap: Ref<(Coordinates & {time: number}) | null>;
  touchPoints: Ref<Map<number, Coordinates>>;
  pinchDistance: Ref<number | null>;
};
type Options = {
  // Read the gesture refs only in event handlers, not during React rendering.
  getState: () => GestureState;
  width: number; height: number; left: number; right: number; top: number;
  priceBottom: number; finalBottom: number; minT: number; maxT: number;
  axis: Axis; step: number; slots: number; fullWorkspace: boolean;
  visible: readonly ChartBar[]; magnet: boolean; tool: Tool;
  indexAt: (px: number) => number;
  yPrice: (py: number) => number;
  shift: (delta: number) => void;
  zoom: (direction: number) => void;
  reset: () => void;
  selectTool: (value: Tool) => void;
  addDrawing: (drawing: Drawing) => void;
  setCursor: (value: {index: number; y: number} | null) => void;
  setManualPrice: (value: PriceAxisBounds & {axis: Axis}) => void;
  setTextDraft: (value: {point: ChartPoint; x: number; y: number}) => void;
  setDraft: (value: Drawing | null) => void;
};
type Handlers = Required<Pick<SVGProps<SVGSVGElement>,
  "onKeyDown" | "onPointerDown" | "onPointerUp" | "onPointerCancel" |
  "onDoubleClick" | "onPointerLeave" | "onPointerMove">>;

/** The plot gestures share the parent's state and existing viewport/drawing commands. */
export function createChartPointerHandlers(options: Options): Handlers {
  const {getState, width, height, left, right, top, priceBottom, finalBottom, minT, maxT,
    axis, step, slots, fullWorkspace, visible, magnet, tool, indexAt, yPrice,
    shift, zoom, reset, selectTool, addDrawing, setCursor, setManualPrice, setTextDraft, setDraft} = options;

  function position(e: ReactPointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {px: (e.clientX - r.left) * width / r.width, py: (e.clientY - r.top) * height / r.height};
  }

  function drawingPoint(px: number, py: number): ChartPoint | null {
    if (!visible.length || indexAt(px) < 0 || indexAt(px) >= visible.length) return null;
    const idx = Math.max(0, Math.min(visible.length - 1, indexAt(px)));
    const value = Math.max(0, yPrice(Math.max(top, Math.min(priceBottom, py))));
    const b = visible[idx];
    const snapped = magnet
      ? [b.open, b.high, b.low, b.close].reduce((best, v) => Math.abs(v - value) < Math.abs(best - value) ? v : best, b.close)
      : value;
    return {timestamp: b.timestamp, price: snapped};
  }

  function pinchGap(touchPoints: GestureState["touchPoints"]) {
    const [a, b] = Array.from(touchPoints.current.values());
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  return {
    onKeyDown: e => {
      switch (e.key) {
        case "ArrowLeft": shift(-Math.max(1, Math.round(slots / 8))); break;
        case "ArrowRight": shift(Math.max(1, Math.round(slots / 8))); break;
        case "+": case "=": zoom(1); break;
        case "-": zoom(-1); break;
        case "Home": reset(); break;
        case "Escape": selectTool("crosshair"); break;
        default: return;
      }
      e.preventDefault();
    },
    onPointerDown: e => {
      if (e.button !== 0) return;
      const {px, py} = position(e);
      if (px < left || px >= right || py < top || py > finalBottom) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const {drag, drawingStart, lastTap, touchPoints, pinchDistance} = getState();
      if (tool === "crosshair") {
        if (e.pointerType === "touch") {
          if (fullWorkspace) e.preventDefault();
          touchPoints.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
          if (touchPoints.current.size > 1) {
            lastTap.current = null;
            pinchDistance.current = pinchGap(touchPoints);
            drag.current = null;
            setCursor(null);
            return;
          }
        }
        drag.current = {x: e.clientX, moved: false, y: e.clientY,
          bounds: fullWorkspace && e.pointerType !== "touch" ? {minT, maxT, axis, height: Math.max(1, priceBottom - top)} : undefined};
        return;
      }
      if (py > priceBottom) return;
      const p = drawingPoint(px, py);
      if (!p) return;
      if (tool === "text") {
        setTextDraft({point: p, x: px, y: py});
        return;
      }
      if (tool === "horizontal" || tool === "vertical") {
        addDrawing({kind: tool, a: p, b: p});
        return;
      }
      drawingStart.current = p;
      setDraft({kind: tool, a: p, b: p});
    },
    onPointerUp: e => {
      const {drag, drawingStart, lastTap, touchPoints, pinchDistance} = getState();
      if (e.pointerType === "touch") {
        const stationaryTap = fullWorkspace && touchPoints.current.size === 1 && touchPoints.current.has(e.pointerId) && drag.current && !drag.current.moved;
        const previous = lastTap.current;
        lastTap.current = null;
        if (stationaryTap) {
          const tap = {time: e.timeStamp, x: e.clientX, y: e.clientY};
          if (previous && tap.time - previous.time < 350 && Math.hypot(tap.x - previous.x, tap.y - previous.y) < 24) reset();
          else lastTap.current = tap;
        }
      }
      touchPoints.current.delete(e.pointerId);
      if (touchPoints.current.size < 2) pinchDistance.current = null;
      if (drawingStart.current && tool !== "crosshair") {
        const {px, py} = position(e), p = drawingPoint(px, py);
        if (p) addDrawing({kind: tool, a: drawingStart.current, b: p});
        drawingStart.current = null;
        setDraft(null);
      }
      drag.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onPointerCancel: () => {
      const {drag, drawingStart, lastTap, touchPoints, pinchDistance} = getState();
      lastTap.current = null;
      touchPoints.current.clear();
      pinchDistance.current = null;
      drag.current = null;
      drawingStart.current = null;
      setDraft(null);
      setCursor(null);
    },
    onDoubleClick: e => {
      if (tool !== "crosshair") return;
      e.preventDefault();
      reset();
    },
    onPointerLeave: () => {
      const {drag, drawingStart} = getState();
      if (!drag.current && !drawingStart.current) setCursor(null);
    },
    onPointerMove: e => {
      const {px, py} = position(e);
      const {drag, drawingStart, touchPoints, pinchDistance} = getState();
      if (touchPoints.current.has(e.pointerId)) {
        touchPoints.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
        if (touchPoints.current.size > 1) {
          const distance = pinchGap(touchPoints), previous = pinchDistance.current;
          if (previous && distance > previous * 1.14) {
            zoom(1);
            pinchDistance.current = distance;
          } else if (previous && distance < previous * .87) {
            zoom(-1);
            pinchDistance.current = distance;
          }
          return;
        }
      }
      if (drawingStart.current && tool !== "crosshair") {
        const p = drawingPoint(px, py);
        if (p) setDraft({kind: tool, a: drawingStart.current, b: p});
        return;
      }
      if (drag.current) {
        const g = drag.current;
        if (g.bounds && g.y !== undefined && (g.moved || Math.abs(e.clientY - g.y) >= 4)) {
          const shiftT = (e.clientY - g.y) * (g.bounds.maxT - g.bounds.minT) / g.bounds.height;
          setManualPrice({minT: g.bounds.minT + shiftT, maxT: g.bounds.maxT + shiftT, axis: g.bounds.axis});
          g.moved = true;
        }
        const dx = e.clientX - drag.current.x, delta = Math.trunc(dx / Math.max(2, step));
        if (delta !== 0) {
          drag.current.x += delta * Math.max(2, step);
          drag.current.moved = true;
          shift(-delta);
          return;
        }
        if (drag.current.moved) return;
      }
      if (px < left || px >= right || py < top || py > finalBottom || indexAt(px) < 0 || indexAt(px) >= visible.length) {
        setCursor(null);
        return;
      }
      setCursor({index: Math.max(0, Math.min(visible.length - 1, indexAt(px))), y: py});
    },
  };
}
