import {useFocusEffect} from "expo-router";
import {createContext, use, useCallback, useMemo, useRef, useState, type ReactNode} from "react";
import {api, starred, useAccount} from "./account";
import type {Watchlist, WatchlistChange} from "./api";
import type {Prices} from "./rows";
import {useRefresh} from "./use-refresh";

type Saved = {
  list: Watchlist | null; prices: Prices | null; problem: string; refreshing: boolean; refresh: () => Promise<void>; today: string;
  /** Resolves to a problem to show, or nothing once it is saved. */
  change: (next: WatchlistChange) => Promise<string>;
};
const WatchlistContext = createContext<Saved | null>(null);

/** One watchlist and one set of prices for every tab, so changing tabs loads nothing again. */
export function WatchlistProvider({children}: {children: ReactNode}) {
  const {explain} = useAccount();
  const [list, setList] = useState<Watchlist | null>(null), [prices, setPrices] = useState<Prices | null>(null), [problem, setProblem] = useState("");
  // Counts saved changes, so a list requested before one cannot overwrite it.
  const changes = useRef(0), priced = useRef(false);

  const load = useCallback(async () => {
    try {
      const before = changes.current, latest = await api.watchlist();
      if (before === changes.current) setList(latest);
      // Only the first load shows prices bit by bit. Later ones replace a complete set in one go.
      const quotes = await api.quotes(latest.symbols, part => {if (!priced.current) setPrices({quotes: part, at: new Date(), ready: false});});
      priced.current = true;
      setPrices({quotes, at: new Date(), ready: true});
      setProblem("");
      return true;
    } catch (error) {
      setPrices(old => ({quotes: old?.quotes ?? {live: {}, completed: {}, companies: {}}, at: old?.at ?? new Date(), ready: true}));
      setProblem(explain(error));
      return false;
    }
  }, [explain]);
  const {refreshing, refresh, today} = useRefresh(load, 600_000);
  // A star changed on a stock page shows here on the way back.
  const seen = useRef(starred.count);
  useFocusEffect(useCallback(() => {if (seen.current !== starred.count) {seen.current = starred.count; void refresh();}}, [refresh]));

  const change = useCallback(async (next: WatchlistChange) => {
    if (!list) return "Your watchlist has not loaded yet.";
    try {
      const saved = await api.changeWatchlist(list.accountId, next);
      changes.current++;
      setList(saved);
      // A stock added here has no price yet.
      if (saved.symbols.some(symbol => !list.symbols.includes(symbol))) {
        setPrices(old => old && {...old, ready: false});
        void refresh();
      }
      return "";
    } catch (error) {return explain(error);}
  }, [list, explain, refresh]);
  const saved = useMemo(() => ({list, prices, problem, refreshing, refresh, today, change}), [list, prices, problem, refreshing, refresh, today, change]);
  return <WatchlistContext value={saved}>{children}</WatchlistContext>;
}
export function useWatchlist() {
  const saved = use(WatchlistContext);
  if (!saved) throw new Error("useWatchlist needs WatchlistProvider.");
  return saved;
}
