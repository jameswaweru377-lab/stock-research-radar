import {shortCompanyName} from "@radar/market/company-name";
import Constants from "expo-constants";
import {useFocusEffect, useRouter} from "expo-router";
import {useCallback, useMemo, useRef, useState} from "react";
import {ActivityIndicator, Alert, FlatList, RefreshControl, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, starred, useAccount} from "../src/account";
import type {Quotes, Watchlist, WatchlistChange} from "../src/api";
import {commonLabel, priceTime} from "../src/format";
import {readPrice, sortByChange} from "../src/price";
import {AddStock} from "../src/ui/AddStock";
import {Button, Icon, Notice, Round, Segmented, T, useTheme} from "../src/ui/base";
import {StockRow, type Row} from "../src/ui/StockRow";
import {useRefresh} from "../src/use-refresh";

const lists = [{key: "normal", label: "Normal"}, {key: "volatile", label: "Volatile"}] as const;

export default function WatchlistScreen() {
  const t = useTheme(), router = useRouter(), insets = useSafeAreaInsets(), {explain, signOut} = useAccount();
  const [list, setList] = useState<Watchlist | null>(null), [prices, setPrices] = useState<{quotes: Quotes; at: Date} | null>(null);
  const [problem, setProblem] = useState(""), [shown, setShown] = useState<"normal" | "volatile">("normal"), [adding, setAdding] = useState(false);
  // Counts saved changes, so a list requested before one cannot overwrite it.
  const changes = useRef(0);

  const load = useCallback(async () => {
    try {
      const before = changes.current, latest = await api.watchlist();
      if (before === changes.current) setList(latest);
      const quotes = await api.quotes(latest.symbols);
      setPrices({quotes, at: new Date()});
      setProblem("");
      return true;
    } catch (error) {
      setProblem(explain(error));
      return false;
    }
  }, [explain]);
  const {refreshing, refresh, today} = useRefresh(load, 600_000);
  // A star changed on a stock page shows here on the way back.
  const seen = useRef(starred.count);
  useFocusEffect(useCallback(() => {if (seen.current !== starred.count) {seen.current = starred.count; void refresh();}}, [refresh]));

  const {rows, when} = useMemo(() => {
    const at = prices?.at ?? new Date(), quotes = prices?.quotes, volatile = new Set(list?.volatileSymbols);
    const found = (list?.symbols ?? []).filter(symbol => volatile.has(symbol) === (shown === "volatile")).map(symbol => {
      const company = quotes?.companies[symbol], price = readPrice(symbol, quotes?.live[symbol], quotes?.completed[symbol], at);
      return {symbol, name: company ? shortCompanyName(company.name) : symbol, sector: company?.sector ?? null, price, note: priceTime(price, new Date(today))};
    });
    const when = commonLabel(found.map(row => row.note));
    return {when, rows: sortByChange(found).map((row): Row => ({...row, note: row.note === when ? null : row.note}))};
  }, [list, prices, shown, today]);

  const change = useCallback(async (next: WatchlistChange) => {
    if (!list) return "Your watchlist has not loaded yet.";
    try {
      const saved = await api.changeWatchlist(list.accountId, next);
      changes.current++;
      setList(saved);
      return "";
    } catch (error) {return explain(error);}
  }, [list, explain]);
  const add = async (typed: string) => {
    try {
      // Radar's own list confirms the ticker and its spelling, so a typing mistake is not saved.
      const {symbol} = await api.stock(typed), result = await change({action: "watchlist-set-category", symbol, category: shown});
      if (!result) void refresh();
      return result;
    } catch (error) {return explain(error);}
  };
  const menu = useCallback((row: Row) => {
    const other = shown === "normal" ? "volatile" : "normal";
    const run = async (next: WatchlistChange) => {const result = await change(next); if (result) Alert.alert("Not saved", result);};
    Alert.alert(row.name, undefined, [
      {text: "Cancel", style: "cancel"},
      {text: "Remove", style: "destructive", onPress: () => void run({action: "watchlist-remove", symbol: row.symbol})},
      {text: other === "volatile" ? "Move to Volatile" : "Move to Normal", onPress: () => void run({action: "watchlist-set-category", symbol: row.symbol, category: other})},
    ], {cancelable: true});
  }, [shown, change]);
  const open = useCallback((symbol: string) => router.push({pathname: "/stocks/[symbol]", params: {symbol}}), [router]);

  return <View style={{flex: 1, backgroundColor: t.bg, paddingTop: insets.top}}>
    <View style={{flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14}}>
      <T accessibilityRole="header" size={34} line={40} weight={800} style={{letterSpacing: -0.8}}>Watchlist</T>
      <Round label="Add a stock" background={t.panel} disabled={!list} onPress={() => setAdding(true)}><Icon name="add" color={t.ink} /></Round>
    </View>
    <View style={{paddingHorizontal: 20, paddingBottom: 10}}><Segmented options={lists} value={shown} onChange={setShown} /></View>
    <FlatList data={prices || problem ? rows : []} keyExtractor={row => row.symbol} renderItem={({item}) => <StockRow row={item} onOpen={open} onMenu={menu} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />}
      contentContainerStyle={{paddingBottom: insets.bottom + 24}}
      ListHeaderComponent={<View style={{paddingHorizontal: 20}}>
        {problem && list ? <Notice text={problem} action="Try again" onPress={refresh} /> : null}
        {when && rows.length ? <T size={14} line={20} color={t.sub} style={{marginVertical: 4}}>Prices from {when}</T> : null}
      </View>}
      ListEmptyComponent={<View style={{paddingHorizontal: 20}}>
        {!list && problem ? <Notice text={problem} action="Try again" onPress={refresh} />
          : list && (prices || !list.symbols.length) ? <Notice text={!list.symbols.length ? "You have not saved any stocks yet." : `No stocks in your ${shown === "volatile" ? "Volatile" : "Normal"} list.`} action="Add a stock" onPress={() => setAdding(true)} />
            : <ActivityIndicator accessibilityLabel="Loading your watchlist" size="large" color={t.sub} style={{marginTop: 80}} />}
      </View>}
      ListFooterComponent={list || problem ? <View style={{padding: 20, gap: 14, alignItems: "flex-start"}}>
        <T size={13} line={19} color={t.sub}>{rows.length ? "Hold a stock to move or remove it. " : ""}Radar is for research, not financial advice. Version {Constants.expoConfig?.version}.</T>
        <Button title="Sign out" quiet onPress={signOut} />
      </View> : undefined} />
    {adding ? <AddStock list={shown === "volatile" ? "Volatile" : "Normal"} onAdd={add} onClose={() => setAdding(false)} /> : null}
  </View>;
}
