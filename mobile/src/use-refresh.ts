import {useFocusEffect} from "expo-router";
import {useCallback, useMemo, useRef, useState} from "react";
import {AppState} from "react-native";
import {coalesce} from "./coalesce";

/** Loads when the screen opens and again when due, only while the app and this screen are showing.
 * load resolves to false when it failed, which brings the next try forward to a minute.
 * today changes at midnight or on return, so yesterday's prices are labelled with their date even when loading fails. */
export function useRefresh(load: () => Promise<boolean>, everyMs: number) {
  const next = useRef(0), once = useMemo(() => coalesce(load), [load]);
  const [refreshing, setRefreshing] = useState(false), [today, setToday] = useState(() => new Date().toDateString());
  const run = useCallback(async () => {
    next.current = Infinity;
    const worked = await once();
    next.current = Date.now() + (worked ? everyMs : 60_000);
  }, [once, everyMs]);
  useFocusEffect(useCallback(() => {
    const tick = () => {
      if (AppState.currentState !== "active") return;
      setToday(new Date().toDateString());
      if (Date.now() >= next.current) void run();
    };
    tick();
    const timer = setInterval(tick, 30_000), listener = AppState.addEventListener("change", tick);
    return () => {clearInterval(timer); listener.remove();};
  }, [run]));
  const refresh = useCallback(async () => {setRefreshing(true); await run(); setRefreshing(false);}, [run]);
  return {refreshing, refresh, today};
}
