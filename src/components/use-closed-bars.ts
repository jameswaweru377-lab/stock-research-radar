"use client";
import {useMemo} from "react";
import type {ChartBar} from "../lib/market/chart-intervals";
import {closedBars} from "../lib/market/closed-bars";

/** The bars with the still-forming newest one removed, when a clock is given. Recomputed once per candle
 * period, not every second, so a model fed by it does not rerun with every tick. */
export function useClosedBars(bars:readonly ChartBar[],stepMs:number,now:number|undefined):ChartBar[]{
 const period=now===undefined?null:Math.floor(now/stepMs);
 return useMemo(()=>period===null?bars as ChartBar[]:closedBars(bars,stepMs,period*stepMs),[bars,stepMs,period]);
}
