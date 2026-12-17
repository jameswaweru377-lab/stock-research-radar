"use client";
import { useEffect } from "react";

const ignored = "input,textarea,select,canvas,[contenteditable],[role=slider],[data-chart-reference],.radar-stock-chart,.radar-full-chart";
/** The nearest box around `from` that is wider than it shows. */
function wideBox(from: EventTarget | null) {
  if (!(from instanceof Element) || from.closest(ignored)) return null;
  for (let el = from.closest<HTMLElement>(".d-main *"); el && !el.classList.contains("d-main"); el = el.parentElement)
    if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return el;
  return null;
}
/** Lets the mouse drag wide tables left and right on every page. Links and buttons inside still work: only a real drag blocks the click. */
export function DragScroll() {
  useEffect(() => {
    let box: HTMLElement | null = null, startX = 0, startLeft = 0, dragged = false;
    const over = (event: PointerEvent) => { if (event.pointerType === "mouse" && !box) { const el = wideBox(event.target); if (el && !el.dataset.drag) el.dataset.drag = "ready"; } };
    const down = (event: PointerEvent) => {
      dragged = false;
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      const el = wideBox(event.target);
      // A press on the scroll bar itself belongs to the browser.
      if (!el || event.clientY > el.getBoundingClientRect().top + el.clientTop + el.clientHeight) return;
      box = el; startX = event.clientX; startLeft = el.scrollLeft;
    };
    const move = (event: PointerEvent) => {
      if (!box) return;
      if (!(event.buttons & 1)) return up();
      const by = event.clientX - startX;
      if (!dragged && Math.abs(by) < 6) return;
      if (!dragged) { dragged = true; box.dataset.drag = "now"; getSelection()?.removeAllRanges(); }
      box.scrollLeft = startLeft - by;
    };
    const up = () => { if (box && dragged) box.dataset.drag = "ready"; box = null; };
    const click = (event: MouseEvent) => { if (dragged) { event.preventDefault(); event.stopPropagation(); dragged = false; } };
    const native = (event: DragEvent) => { if (box) event.preventDefault(); };
    const stop = new AbortController(), options = { signal: stop.signal };
    document.addEventListener("pointerover", over, options);
    document.addEventListener("pointerdown", down, options);
    document.addEventListener("pointermove", move, options);
    document.addEventListener("pointerup", up, options);
    document.addEventListener("pointercancel", up, options);
    document.addEventListener("dragstart", native, options);
    document.addEventListener("click", click, { capture: true, signal: stop.signal });
    return () => stop.abort();
  }, []);
  return null;
}
