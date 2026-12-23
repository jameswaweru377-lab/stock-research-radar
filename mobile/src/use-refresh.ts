import {useFocusEffect} from "expo-router";
import {useCallback, useRef, useState} from "react";
import {AppState} from "react-native";

/** Loads when the screen opens and again when due, only while the app and this screen are showing.
 * load resolves to false when it failed, which brings the next try forward to a minute. */
export function useRefresh(load: () => Promise<boolean>, everyMs: number) {
  const next = useRef(0), busy = useRef(false), [refreshing, setRefreshing] = useState(false);
  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const worked = await load();
    next.current = Date.now() + (worked ? everyMs : 60_000);
    busy.current = false;
  }, [load, everyMs]);
  useFocusEffect(useCallback(() => {
    const tick = () => {if (AppState.currentState === "active" && Date.now() >= next.current) void run();};
    tick();
    const timer = setInterval(tick, 30_000), listener = AppState.addEventListener("change", tick);
    return () => {clearInterval(timer); listener.remove();};
  }, [run]));
  const refresh = useCallback(async () => {setRefreshing(true); await run(); setRefreshing(false);}, [run]);
  return {refreshing, refresh};
}
