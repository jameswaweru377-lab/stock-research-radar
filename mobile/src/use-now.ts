import {useFocusEffect} from "expo-router";
import {useCallback, useState} from "react";
import {AppState} from "react-native";

/** The time, kept right to within 15 seconds while this screen is showing. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    const tick = () => {if (AppState.currentState === "active") setNow(new Date());};
    tick();
    const timer = setInterval(tick, 15_000), listener = AppState.addEventListener("change", tick);
    return () => {clearInterval(timer); listener.remove();};
  }, []));
  return now;
}
