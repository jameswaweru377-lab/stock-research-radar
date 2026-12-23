import {useFocusEffect} from "expo-router";
import {useCallback, useEffect, useMemo, useState} from "react";
import {ActivityIndicator, Alert, FlatList, Pressable, TextInput, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, recent, useAccount} from "../../src/account";
import type {Found} from "../../src/api";
import {kindName, quoteRow, shareTime, type Prices} from "../../src/rows";
import {askStar} from "../../src/star";
import {yellow} from "../../src/theme";
import {Icon, Notice, T, Title, useTheme} from "../../src/ui/base";
import {StockRow, type Row} from "../../src/ui/StockRow";
import {useOpen} from "../../src/use-open";
import {useWatchlist} from "../../src/watchlist";

const none = {live: {}, completed: {}, companies: {}};
/** Prices for a short list of stocks, dropped if the list changes before they arrive. */
function usePrices(stocks: Found[] | null): Prices | null {
  const symbols = stocks?.map(stock => stock.symbol).join(",") ?? "", [found, setFound] = useState<{symbols: string; prices: Prices} | null>(null);
  useEffect(() => {
    if (!symbols) return;
    let gone = false;
    const show = (prices: Prices) => {if (!gone) setFound({symbols, prices});};
    api.quotes(symbols.split(","), quotes => show({quotes, at: new Date(), ready: false}))
      .then(quotes => show({quotes, at: new Date(), ready: true}), () => show({quotes: none, at: new Date(), ready: true}));
    return () => {gone = true;};
  }, [symbols]);
  return found?.symbols === symbols ? found.prices : null;
}

export default function SearchScreen() {
  const t = useTheme(), insets = useSafeAreaInsets(), {explain} = useAccount(), onOpen = useOpen(), {list, change, today} = useWatchlist();
  const [text, setText] = useState(""), [opened, setOpened] = useState<Found[]>([]), [tries, setTries] = useState(0);
  const [result, setResult] = useState<{query: string; found: Found[]; problem: string} | null>(null);
  const query = text.trim().replace(/\s+/g, " ");
  // Search has no price timer of its own, so coming back to it reads the recent stocks again.
  useFocusEffect(useCallback(() => {void recent.read().then(symbols => setOpened(symbols.map(symbol => ({symbol, name: symbol}))));}, []));
  useEffect(() => {
    if (!query) return;
    let gone = false;
    const show = (found: Found[], problem: string) => {if (!gone) setResult({query, found, problem});};
    // Waits for a pause in typing.
    const timer = setTimeout(() => {api.search(query).then(found => show(found, ""), error => {if (!gone) show([], explain(error));});}, 300);
    return () => {gone = true; clearTimeout(timer);};
  }, [query, tries, explain]);

  const answer = result?.query === query ? result : null, stocks = query ? answer?.found ?? null : opened, prices = usePrices(stocks);
  const {when, rows} = useMemo(() => shareTime((stocks ?? []).map(stock => quoteRow(stock.symbol, prices, today, stock.name)).map((row): Row => ({...row, about: `${row.symbol}, ${kindName(row)}`}))), [stocks, prices, today]);
  const star = (row: Row) => {
    const saved = list?.symbols.includes(row.symbol) ?? false;
    return <Pressable accessibilityRole="button" accessibilityLabel={saved ? `${row.name} is on your watchlist. Remove` : `Add ${row.name} to your watchlist`} disabled={!list}
      onPress={() => askStar({symbol: row.symbol, name: row.name, saved}, next => void change(next).then(problem => {if (problem) Alert.alert("Not saved", problem);}))}
      style={({pressed}) => ({width: 44, height: 48, alignItems: "center", justifyContent: "center", opacity: pressed || !list ? 0.5 : 1})}><Icon name="star" size={24} color={saved ? yellow : t.sub} fill={saved ? yellow : "none"} /></Pressable>;
  };
  return <View style={{flex: 1, backgroundColor: t.bg, paddingTop: insets.top}}>
    <Title>Search</Title>
    <View style={{marginHorizontal: 20, marginBottom: 10, minHeight: 56, borderRadius: 28, paddingLeft: 18, paddingRight: 8, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.action}}>
      <Icon name="search" color={t.actionInk} />
      <TextInput value={text} onChangeText={setText} autoCorrect={false} maxLength={80} returnKeyType="search" accessibilityLabel="Company or ticker" placeholder="Company or ticker" placeholderTextColor={t.name === "dark" ? "#53616c" : "#b0bbd0"} selectionColor="#5cbcf5"
        style={{flex: 1, minHeight: 56, color: t.actionInk, fontFamily: "Schibsted Grotesk", fontWeight: "600", fontSize: 18}} />
      {text ? <Pressable accessibilityRole="button" accessibilityLabel="Clear" onPress={() => setText("")} style={{width: 44, height: 44, alignItems: "center", justifyContent: "center"}}><Icon name="close" size={20} color={t.actionInk} /></Pressable> : null}
    </View>
    <FlatList data={rows} keyExtractor={row => row.symbol} renderItem={({item}) => <StockRow row={item} onOpen={onOpen} spark={false} end={star(item)} />} extraData={list}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{paddingBottom: 24}}
      ListHeaderComponent={rows.length ? <View style={{paddingHorizontal: 20, paddingTop: 6, paddingBottom: 4}}>
        {query ? null : <T accessibilityRole="header" size={20} line={26} weight={700}>Recently opened</T>}
        {when ? <T size={14} line={20} color={t.sub}>Prices from {when}</T> : null}
      </View> : undefined}
      ListEmptyComponent={<View style={{paddingHorizontal: 20}}>
        {!query ? <Notice text="Search by company name or ticker. Stocks you open show up here." />
          : !answer ? <ActivityIndicator accessibilityLabel="Searching" color={t.sub} style={{marginTop: 40}} />
            : answer.problem ? <Notice text={answer.problem} action="Try again" onPress={() => {setResult(null); setTries(n => n + 1);}} /> : <Notice text={`Nothing found for “${query}”.`} />}
      </View>} />
  </View>;
}
