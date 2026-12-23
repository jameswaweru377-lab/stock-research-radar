import {businessKind} from "@radar/business-color";
import {shortCompanyName} from "@radar/market/company-name";
import {useLocalSearchParams, useRouter} from "expo-router";
import {StatusBar} from "expo-status-bar";
import {useCallback, useMemo, useState, type ReactNode} from "react";
import {ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, starred, useAccount} from "../../src/account";
import type {AppStock, Headline, Watchlist, WatchlistChange} from "../../src/api";
import {barsFor, rangeChange, ranges, thin, type Bar, type Range} from "../../src/chart";
import {bigMoney, dateText, momentText, money, percent, priceTime, rangeLabel} from "../../src/format";
import {readPrice, type Price} from "../../src/price";
import {dark, kindColors, kindShade, yellow} from "../../src/theme";
import {Icon, Notice, Round, T, useTheme} from "../../src/ui/base";
import {Move} from "../../src/ui/Move";
import {PriceChart} from "../../src/ui/PriceChart";
import {useRefresh} from "../../src/use-refresh";

type Part<V> = {value: V | null; problem: string};
const waiting = {value: null, problem: ""};

function Section({title, part, retry, children}: {title: string; part: Part<unknown>; retry: () => void; children: ReactNode}) {
  const t = useTheme();
  return <View>
    <T accessibilityRole="header" size={20} line={26} weight={700}>{title}</T>
    {part.value ? children : part.problem ? <Notice text={"Unavailable. " + part.problem} action="Try again" onPress={retry} /> : <ActivityIndicator accessibilityLabel={"Loading " + title} color={t.sub} style={{marginVertical: 24}} />}
  </View>;
}
function Fact({name, value}: {name: string; value: string}) {
  const t = useTheme();
  return <View accessible style={{flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: t.line}}>
    <T line={22} color={t.sub} style={{flexShrink: 1}}>{name}</T><T line={22} weight={700} style={{flexShrink: 1, textAlign: "right"}}>{value}</T>
  </View>;
}

export default function StockScreen() {
  const {symbol} = useLocalSearchParams<{symbol: string}>();
  const t = useTheme(), router = useRouter(), insets = useSafeAreaInsets(), {explain} = useAccount();
  const [stock, setStock] = useState<Part<AppStock>>(waiting), [daily, setDaily] = useState<Part<Bar[]>>(waiting), [intraday, setIntraday] = useState<Part<Bar[]>>(waiting);
  const [news, setNews] = useState<Part<Headline[]>>(waiting), [price, setPrice] = useState<Part<Price>>(waiting), [list, setList] = useState<Watchlist | null>(null);
  const [range, setRange] = useState<Range>("6M"), [picked, setPicked] = useState<number | null>(null), [saving, setSaving] = useState(false);

  // Each part loads on its own. A failed one keeps what it already shows.
  const fill = useCallback(async <V,>(task: Promise<V>, set: (change: (old: Part<V>) => Part<V>) => void) => {
    try {const value = await task; set(() => ({value, problem: ""})); return true;} catch (error) {const problem = explain(error); set(old => ({value: old.value, problem})); return false;}
  }, [explain]);
  const load = useCallback(async () => {
    const results = await Promise.all([
      fill(api.stock(symbol), setStock), fill(api.history(symbol, "daily"), setDaily), fill(api.history(symbol, "intraday"), setIntraday), fill(api.news(symbol), setNews),
      fill(api.quotes([symbol]).then(quotes => readPrice(symbol, quotes.live[symbol], quotes.completed[symbol], new Date())), setPrice),
      api.watchlist().then(value => {setList(value); return true;}, error => {explain(error); return false;}),
    ]);
    return results.every(Boolean);
  }, [symbol, fill, explain]);
  const {refreshing, refresh, today} = useRefresh(load, 600_000);

  const {bars, change, label} = useMemo(() => {
    const all = barsFor(range, daily.value ?? [], intraday.value ?? []);
    return {bars: thin(all, 180), // Without daily prices the previous close is unknown, so a one-day change would be wrong.
      change: range === "1D" && !daily.value ? null : rangeChange(all), label: rangeLabel(range, all)};
  }, [range, daily.value, intraday.value]);
  const now = new Date(today);
  const chart = range === "1D" ? intraday : daily, point = picked === null ? undefined : bars[picked];
  const kind = businessKind(symbol, stock.value?.sector), {fill: ground, ink} = kindColors(t.name)[kind], shade = kindShade[kind], button = ink === dark ? dark : shade;
  const name = stock.value ? shortCompanyName(stock.value.name) : symbol, saved = list?.symbols.includes(symbol) ?? false;
  const time = price.value && priceTime(price.value, now), quality = stock.value?.quality;
  const closes = bars.map(bar => bar.close), summary = change === null ? name + " price chart" : `${name} price chart. ${label}, ${percent(change)}. Highest ${money(Math.max(...closes))}, lowest ${money(Math.min(...closes))}.`;

  const save = async (next: WatchlistChange) => {
    if (!list) return;
    setSaving(true);
    try {setList(await api.changeWatchlist(list.accountId, next)); starred.count++;} catch (error) {Alert.alert("Not saved", explain(error));}
    setSaving(false);
  };
  const star = () => saved
    ? Alert.alert(`Remove ${name} from your watchlist?`, undefined, [{text: "Cancel", style: "cancel"}, {text: "Remove", style: "destructive", onPress: () => void save({action: "watchlist-remove", symbol})}], {cancelable: true})
    : Alert.alert(`Add ${name} to your watchlist`, undefined, [{text: "Cancel", style: "cancel"}, {text: "Volatile", onPress: () => void save({action: "watchlist-set-category", symbol, category: "volatile"})}, {text: "Normal", onPress: () => void save({action: "watchlist-set-category", symbol, category: "normal"})}], {cancelable: true});

  return <View style={{flex: 1, backgroundColor: t.bg}}>
    <StatusBar style={ink === dark ? "dark" : "light"} />
    <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} progressViewOffset={insets.top} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />} contentContainerStyle={{paddingBottom: insets.bottom + 28}}>
      <View style={{backgroundColor: ground, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 18, gap: 14}}>
        <View style={{flexDirection: "row", justifyContent: "space-between"}}>
          <Round label="Back" background={button} onPress={() => router.canGoBack() ? router.back() : router.replace("/")}><Icon name="back" color="#ffffff" /></Round>
          <Round label={saved ? "On your watchlist. Remove" : "Add to your watchlist"} background={button} disabled={!list || saving} onPress={star}><Icon name="star" size={24} color={saved ? yellow : "#ffffff"} fill={saved ? yellow : "none"} /></Round>
        </View>
        <View style={{gap: 6}}>
          <T accessibilityRole="header" size={22} line={28} weight={700} color={ink}>{name}</T>
          <T size={(price.value?.price ?? point) ? 56 : 32} line={60} weight={800} color={ink} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{letterSpacing: -2}}>
            {point ? money(point.close) : price.value ? money(price.value.price) : price.problem ? "Unavailable" : " "}
          </T>
          <View style={{flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, minHeight: 21}}>
            {point ? <T size={15} weight={500} color={ink}>{point.timestamp.endsWith("T00:00:00Z") || point.timestamp.endsWith("T00:00:00.000Z") ? dateText(point.timestamp, true) + ", close" : momentText(point.timestamp, now)}</T>
              : change === null ? null : <><T size={15} weight={500} color={ink}>{label}</T><Move value={change} size={15} color={ink} /></>}
          </View>
        </View>
        {bars.length > 1 ? <PriceChart bars={bars} picked={picked} onPick={setPicked} line={ink} area={shade} dot={kind === "shop" ? dark : yellow} label={summary} />
          : <View style={{height: 170, justifyContent: "center", alignItems: "center", gap: 10}}>
            {chart.value || chart.problem ? <><T size={15} weight={600} color={ink}>Chart unavailable</T><Pressable accessibilityRole="button" onPress={refresh} style={{minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: button, justifyContent: "center"}}><T size={15} weight={700} color="#ffffff">Try again</T></Pressable></> : <ActivityIndicator accessibilityLabel="Loading the chart" color={ink} />}
          </View>}
        <View accessibilityRole="tablist" style={{flexDirection: "row", gap: 4}}>
          {ranges.map(key => <Pressable key={key} accessibilityRole="tab" accessibilityLabel={rangeLabel(key, [])} accessibilityState={{selected: key === range}} onPress={() => {setPicked(null); setRange(key);}}
            style={{flex: 1, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: key === range ? (ink === dark ? dark : "#ffffff") : "transparent"}}>
            <T size={15} weight={700} color={key === range ? (ink === dark ? "#ffffff" : dark) : ink}>{key}</T>
          </Pressable>)}
        </View>
      </View>
      <View style={{paddingHorizontal: 20, paddingTop: 18, gap: 22}}>
        <T size={14} line={20} color={t.sub}>{time ? "Price from " + time : price.value || price.problem ? "Price unavailable" : "Loading the price"}{price.value && price.problem ? ". " + price.problem : ""}</T>
        <Section title="Key numbers" part={stock} retry={refresh}>
          <Fact name="Company value" value={bigMoney(stock.value?.marketCap ?? null)} />
          <Fact name="Price to earnings" value={quality?.pe == null ? "Unavailable" : quality.pe.toFixed(1)} />
          <Fact name="Sales growth, past year" value={quality?.revenueGrowth == null ? "Unavailable" : percent(quality.revenueGrowth * 100)} />
          {quality ? <T size={13} line={19} color={t.sub} style={{marginTop: 8}}>Earnings and sales figures as of {dateText(quality.asof, true)}</T> : null}
        </Section>
        <Section title="News" part={news} retry={refresh}>
          {news.value?.length ? news.value.slice(0, 5).map(item => <Pressable key={item.id} accessibilityRole={item.url ? "link" : "text"} disabled={!item.url} onPress={() => {if (item.url) Linking.openURL(item.url).catch(() => Alert.alert("This link could not be opened."));}} style={{paddingVertical: 12, gap: 4, minHeight: 44}}>
            <T line={22} weight={600}>{item.headline}</T>
            <T size={13} line={18} color={t.sub}>{[item.source, momentText(item.publishedAt, now)].filter(Boolean).join(", ")}</T>
          </Pressable>) : <T size={15} line={22} color={t.sub} style={{paddingVertical: 12}}>No recent news.</T>}
        </Section>
      </View>
    </ScrollView>
  </View>;
}
