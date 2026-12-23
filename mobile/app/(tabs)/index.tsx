import {useIsFocused} from "expo-router";
import {StatusBar} from "expo-status-bar";
import {useCallback, useMemo, useState, type ReactNode} from "react";
import {ActivityIndicator, RefreshControl, ScrollView, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, useAccount} from "../../src/account";
import type {Listed, Strong} from "../../src/api";
import {marketClock} from "../../src/market-clock";
import {biggestMoves, listedRow, quoteRow, shareTime} from "../../src/rows";
import {Notice, T, useTheme} from "../../src/ui/base";
import {MarketBanner, TradingDay} from "../../src/ui/MarketBanner";
import {StockRow} from "../../src/ui/StockRow";
import {Tile} from "../../src/ui/Tile";
import {useNow} from "../../src/use-now";
import {useOpen} from "../../src/use-open";
import {useRefresh} from "../../src/use-refresh";
import {useWatchlist} from "../../src/watchlist";

function Heading({title, when}: {title: string; when: string | null}) {
  const t = useTheme();
  return <View style={{paddingHorizontal: 20, paddingBottom: 8}}>
    <T accessibilityRole="header" size={20} line={26} weight={700}>{title}</T>
    {when ? <T size={14} line={20} color={t.sub}>Prices from {when}</T> : null}
  </View>;
}
function Movers({onOpen}: {onOpen: (symbol: string) => void}) {
  const t = useTheme(), {list, prices, problem, refresh, today} = useWatchlist();
  const {when, rows} = useMemo(() => shareTime(biggestMoves((list?.symbols ?? []).map(symbol => quoteRow(symbol, prices, today)), 5)), [list, prices, today]);
  const [first, second, ...rest] = rows, waiting = !problem && (!list || (!prices?.ready && !first));
  let body: ReactNode;
  if (first) body = <View style={{paddingHorizontal: 20, gap: 6}}>
    <View style={{flexDirection: "row", gap: 6}}>
      <Tile row={first} big onOpen={onOpen} style={{flex: 2, minHeight: 112}} />
      {second ? <Tile row={second} onOpen={onOpen} style={{flex: 1}} /> : null}
    </View>
    {rest.length ? <View style={{flexDirection: "row", gap: 6}}>{rest.map(row => <Tile key={row.symbol} row={row} onOpen={onOpen} style={{flex: 1, minHeight: 87}} />)}</View> : null}
  </View>;
  else if (waiting) body = <ActivityIndicator accessibilityLabel="Loading your watchlist" color={t.sub} style={{height: 112}} />;
  else body = <View style={{paddingHorizontal: 20}}>{problem ? <Notice text={problem} action="Try again" onPress={refresh} /> : <Notice text={list?.symbols.length ? "No price moves to show for your saved stocks yet." : "Stocks you save show their biggest moves here. Find one in Search."} />}</View>;
  return <View><Heading title="Watchlist movers" when={when} />{body}</View>;
}

export default function TodayScreen() {
  const t = useTheme(), insets = useSafeAreaInsets(), {explain} = useAccount(), onOpen = useOpen(), now = useNow(), clock = useMemo(() => marketClock(now), [now]);
  const watchlist = useWatchlist(), [strong, setStrong] = useState<Strong | null>(null), [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    try {setStrong(await api.strong(new Date())); setProblem(""); return true;} catch (error) {setProblem(explain(error)); return false;}
  }, [explain]);
  const {refreshing, refresh, today} = useRefresh(load, 120_000), focused = useIsFocused();
  const strongList = (title: string, items: Listed[], none: string) => {
    const {when, rows} = shareTime(items.map(item => listedRow(item, today)));
    return <View><Heading title={title} when={when} />{rows.length ? rows.map(row => <StockRow key={row.symbol} row={row} onOpen={onOpen} />) : <T size={15} line={22} color={t.sub} style={{paddingHorizontal: 20}}>{none}</T>}</View>;
  };
  return <View style={{flex: 1, backgroundColor: t.bg}}>
    {focused ? <StatusBar style={clock.open ? "dark" : "light"} /> : null}
    <ScrollView contentContainerStyle={{paddingBottom: 28, gap: 26}}
      refreshControl={<RefreshControl refreshing={refreshing || watchlist.refreshing} onRefresh={() => {void refresh(); void watchlist.refresh();}} progressViewOffset={insets.top} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />}>
      <MarketBanner clock={clock} />
      <View style={{paddingHorizontal: 20}}><TradingDay clock={clock} /></View>
      <Movers onOpen={onOpen} />
      {problem ? <View style={{paddingHorizontal: 20}}><Notice text={"Strong companies: " + problem} action="Try again" onPress={refresh} /></View> : null}
      {strong ? <>
        {strongList("Strong companies that fell", strong.down, "None fell.")}
        {strongList("Strong companies that rose", strong.up, "None rose.")}
      </> : problem ? null : <ActivityIndicator accessibilityLabel="Loading strong companies" color={t.sub} style={{height: 80}} />}
      <T size={13} line={19} color={t.sub} style={{paddingHorizontal: 20}}>Radar is for research, not financial advice.</T>
    </ScrollView>
  </View>;
}
