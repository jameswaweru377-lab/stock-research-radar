"use client";
import {useCallback,useEffect,useState} from "react";
import {sharedFetch} from "../lib/shared-fetch";
import {marketSessionState} from "../lib/studio/market-session";
import type {MarketMoversResult} from "../lib/market/alpaca-movers";

type ViewState = { result: MarketMoversResult | null; loading: boolean; error: string | null; checkedAt:number };

/** Maintain the existing session-specific polling and independently retrieved window snapshots. */
export function useMarketMoversReading(afterHours:boolean,extendedView:boolean,ready:boolean){
  const [state, setState] = useState<ViewState>({ result: null, loading: true, error: null, checkedAt:0 });
  const [windows,setWindows]=useState<MarketMoversResult|null>(null);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await sharedFetch("/api/market-movers" + (afterHours ? "?session=after-hours" : extendedView ? "?session=extended" : ""), { cache: "no-store", credentials: "same-origin", signal });
      const payload = await response.json() as MarketMoversResult;
      if (!response.ok && payload.status !== "unavailable") throw new Error("Market movers request failed.");
      if (signal?.aborted) return;
      setState({ result: payload, loading: false, error: null, checkedAt:Date.now() });
    } catch (error) {
      if (signal?.aborted) return;
      const checkedAt=Date.now();
      setState(previous => ({ ...previous, loading: false, error: error instanceof Error ? error.message : "Market movers could not refresh.", checkedAt }));
    }
  }, [extendedView,afterHours]);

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
 return {state,result,matchingWindows,refresh};
}
