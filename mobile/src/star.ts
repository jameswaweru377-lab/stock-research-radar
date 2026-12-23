import {Alert} from "react-native";
import type {WatchlistChange} from "./api";

/** Asks before a star changes the watchlist, because a stock belongs to one of two lists. */
export function askStar({symbol, name, saved}: {symbol: string; name: string; saved: boolean}, save: (next: WatchlistChange) => void) {
  const add = (category: "normal" | "volatile") => () => save({action: "watchlist-set-category", symbol, category});
  if (saved) Alert.alert(`Remove ${name} from your watchlist?`, undefined, [{text: "Cancel", style: "cancel"}, {text: "Remove", style: "destructive", onPress: () => save({action: "watchlist-remove", symbol})}], {cancelable: true});
  else Alert.alert(`Add ${name} to your watchlist`, undefined, [{text: "Cancel", style: "cancel"}, {text: "Volatile", onPress: add("volatile")}, {text: "Normal", onPress: add("normal")}], {cancelable: true});
}
