"use client";
import {useCallback,useEffect,useState} from "react";
import {sharedFetch} from "../lib/shared-fetch";
import {marketSessionState} from "../lib/studio/market-session";
import type {MarketMoversResult} from "../lib/market/alpaca-movers";

type ViewState = { mode: string; result: MarketMoversResult | null; loading: boolean; error: string | null; checkedAt:number };

export function stateForMoverMode(stored:ViewState,mode:string):ViewState {
 return stored.mode===mode?stored:{mode,result:null,loading:true,error:null,checkedAt:0};
}
export function applyMoverReading(previous:ViewState,mode:string,payload:MarketMoversResult,checkedAt:number):ViewState {
 return payload.status==="unavailable"&&previous.mode===mode&&previous.result?.status==="ok"
  ?{...previous,loading:false,error:payload.reason??"Market movers temporarily unavailable.",checkedAt}
  :{mode,result:payload,loading:false,error:payload.status==="unavailable"?payload.reason??"Market movers unavailable.":null,checkedAt};
}
/** Maintain the existing session-specific polling and independently retrieved window snapshots. */
export function useMarketMoversReading(afterHours:boolean,extendedView:boolean,ready:boolean){
  const mode=afterHours?"after-hours":extendedView?"extended":"regular";
  const [stored,setState]=useState<ViewState>({mode,result:null,loading:true,error:null,checkedAt:0});
  const state=stateForMoverMode(stored,mode);
  const [windows,setWindows]=useState<MarketMoversResult|null>(null);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await sharedFetch("/api/market-movers" + (afterHours ? "?session=after-hours" : extendedView ? "?session=extended" : ""), { cache: "no-store", credentials: "same-origin", signal });
      const payload = await response.json() as MarketMoversResult;
      if (!response.ok && payload.status !== "unavailable") throw new Error("Market movers request failed.");
      if (signal?.aborted) return;
      const checkedAt=Date.now();
      setState(previous=>applyMoverReading(previous,mode,payload,checkedAt));
    } catch (error) {
      if (signal?.aborted) return;
      const checkedAt=Date.now();
      setState(previous => ({mode,result:previous.mode===mode?previous.result:null,loading:false,error:error instanceof Error ? error.message : "Market movers could not refresh.", checkedAt}));
    }
  }, [extendedView,afterHours,mode]);

  useEffect(() => {
    if(!ready)return;
    const controller = new AbortController();
    let busy = false;
    let lastRequest = 0;
    const tick = async (manual=false) => {
      if (controller.signal.aborted || document.visibilityState !== "visible" || busy) return;
      const now = Date.now();
      const sessionState=marketSessionState(new Date(now));
      if(manual&&lastRequest!==0&&now-lastRequest<2000)return;
      if (!manual&&sessionState==="closed" && lastRequest !== 0) return;
      if (!manual&&lastRequest !== 0 && (((extendedView||afterHours) && now-lastRequest<20_000) || (sessionState==="overnight" && now-lastRequest<30_000))) return;
      lastRequest = now;
      busy = true;
      try { await refresh(controller.signal); } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => { void tick(); }, 5_000);
    const onVisibility = () => { if (document.visibilityState === "visible") void tick(); };
    const onManualRefresh=()=>void tick(true);
    document.addEventListener("visibilitychange", onVisibility);window.addEventListener("radar:refresh-movers",onManualRefresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility);window.removeEventListener("radar:refresh-movers",onManualRefresh); };
  }, [refresh, extendedView,afterHours,ready]);

  const result = afterHours ? state.result?.scope==="after-hours-snapshot"?state.result:null : Boolean(state.result?.scope) === extendedView && state.result?.scope!=="after-hours-snapshot" ? state.result : null;
  const windowSlot = result?.source!=="Saved session listings" && !afterHours && result?.status==="ok" && result.lastUpdated ? Math.floor(Date.parse(result.lastUpdated)/300_000) : null;
  useEffect(() => {
    if (windowSlot===null || !Number.isFinite(windowSlot)) return;
    const controller = new AbortController();
    const path = "/api/market-movers?" + (extendedView ? "session=extended&" : "") + "view=windows";
    void sharedFetch(path,{signal:controller.signal,cache:"no-store"})
      .then(response => response.ok ? response.json() as Promise<MarketMoversResult> : null)
      .then(data => { if (data && !controller.signal.aborted) setWindows(data); }).catch(() => {});
    return () => controller.abort();
  },[extendedView,windowSlot]);
  const matchingWindows = windows && Boolean(windows.scope)===extendedView && windows.lastUpdated &&
    Math.floor(Date.parse(windows.lastUpdated)/300_000)===windowSlot ? windows : null;
 // Manual retry joins the active mode’s request lifecycle instead of starting an untracked request.
 return {state,result,matchingWindows,refresh:()=>window.dispatchEvent(new Event("radar:refresh-movers"))};
}
