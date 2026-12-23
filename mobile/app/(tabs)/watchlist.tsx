import Constants from "expo-constants";
import {useCallback, useMemo, useState} from "react";
import {ActivityIndicator, Alert, FlatList, RefreshControl, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, useAccount} from "../../src/account";
import type {WatchlistChange} from "../../src/api";
import {sortByChange} from "../../src/price";
import {quoteRow, shareTime} from "../../src/rows";
import {AddStock} from "../../src/ui/AddStock";
import {Button, Icon, Notice, Round, Segmented, T, Title, useTheme} from "../../src/ui/base";
import {StockRow, type Row} from "../../src/ui/StockRow";
import {useOpen} from "../../src/use-open";
import {useWatchlist} from "../../src/watchlist";

const lists = [{key: "normal", label: "Normal"}, {key: "volatile", label: "Volatile"}] as const;

export default function WatchlistScreen() {
  const t = useTheme(), insets = useSafeAreaInsets(), {explain, signOut} = useAccount();
  const {list, prices, problem, refreshing, refresh, today, change} = useWatchlist();
  const [shown, setShown] = useState<"normal" | "volatile">("normal"), [adding, setAdding] = useState(false);

  // The names show at once. Prices fill in as they arrive, and the order settles with the last of them.
  const {rows, when} = useMemo(() => {
    const volatile = new Set(list?.volatileSymbols);
    const found = (list?.symbols ?? []).filter(symbol => volatile.has(symbol) === (shown === "volatile")).map(symbol => quoteRow(symbol, prices, today));
    return shareTime(prices?.ready ? sortByChange(found) : found);
  }, [list, prices, shown, today]);

  const add = async (typed: string) => {
    try {
      // Radar's own list confirms the ticker and its spelling, so a typing mistake is not saved.
      const {symbol} = await api.stock(typed);
      return await change({action: "watchlist-set-category", symbol, category: shown});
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
  const open = useOpen();

  return <View style={{flex: 1, backgroundColor: t.bg, paddingTop: insets.top}}>
    <Title action={<Round label="Add a stock" background={t.panel} disabled={!list} onPress={() => setAdding(true)}><Icon name="add" color={t.ink} /></Round>}>Watchlist</Title>
    <View style={{paddingHorizontal: 20, paddingBottom: 10}}><Segmented options={lists} value={shown} onChange={setShown} /></View>
    <FlatList data={rows} keyExtractor={row => row.symbol} renderItem={({item}) => <StockRow row={item} onOpen={open} onMenu={menu} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />}
      contentContainerStyle={{paddingBottom: 24}}
      ListHeaderComponent={<View style={{paddingHorizontal: 20}}>
        {problem && list ? <Notice text={problem} action="Try again" onPress={refresh} /> : null}
        {when && rows.length ? <T size={14} line={20} color={t.sub} style={{marginVertical: 4}}>Prices from {when}</T> : null}
      </View>}
      ListEmptyComponent={<View style={{paddingHorizontal: 20}}>
        {!list && problem ? <Notice text={problem} action="Try again" onPress={refresh} />
          : list ? <Notice text={!list.symbols.length ? "You have not saved any stocks yet." : `No stocks in your ${shown === "volatile" ? "Volatile" : "Normal"} list.`} action="Add a stock" onPress={() => setAdding(true)} />
            : <ActivityIndicator accessibilityLabel="Loading your watchlist" size="large" color={t.sub} style={{marginTop: 80}} />}
      </View>}
      ListFooterComponent={list || problem ? <View style={{padding: 20, gap: 14, alignItems: "flex-start"}}>
        <T size={13} line={19} color={t.sub}>{rows.length ? "Hold a stock to move or remove it. " : ""}Radar is for research, not financial advice. Version {Constants.expoConfig?.version}.</T>
        <Button title="Sign out" quiet onPress={signOut} />
      </View> : undefined} />
    {adding ? <AddStock list={shown === "volatile" ? "Volatile" : "Normal"} onAdd={add} onClose={() => setAdding(false)} /> : null}
  </View>;
}
