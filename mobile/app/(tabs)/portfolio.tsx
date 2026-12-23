import type {AccountDay} from "@radar/holdings-account";
import {businessKind} from "@radar/business-color";
import {useCallback, useMemo, useState} from "react";
import {ActivityIndicator, FlatList, Pressable, RefreshControl, View, type ViewStyle} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, useAccount} from "../../src/account";
import type {Company, Rate} from "../../src/api";
import {cash, commonLabel, dateText, moveDay, percent, priceTime} from "../../src/format";
import {holdingSymbols, valueHoldings, type HoldingPrices, type HoldingRow} from "../../src/portfolio";
import {SignedOut} from "../../src/session";
import {kindColors} from "../../src/theme";
import {Notice, T, Title, useTheme} from "../../src/ui/base";
import {StockRow} from "../../src/ui/StockRow";
import {useOpen} from "../../src/use-open";
import {useRefresh} from "../../src/use-refresh";

type Saved = {day: AccountDay | null; prices: HoldingPrices | null; companies: Record<string, Company>};

/** One holding, sized by its place and labelled with its share of the priced total. */
function Weight({row, total, onOpen, big, small, style}: {row: HoldingRow; total: number; onOpen: (symbol: string) => void; big?: boolean; small?: boolean; style: ViewStyle}) {
  const t = useTheme(), {fill, ink} = kindColors(t.name)[businessKind(row.symbol, row.sector)], part = row.cents! / total * 100, share = part < 1 ? "<1%" : Math.round(part) + "%";
  return <Pressable accessibilityRole="button" accessibilityLabel={`${row.name}, ${share} of your holdings`} accessibilityHint="Opens the stock" onPress={() => onOpen(row.symbol)}
    style={({pressed}) => [{justifyContent: "space-between", padding: big ? 16 : 12, borderRadius: big ? 22 : 18, backgroundColor: fill, opacity: pressed ? 0.8 : 1}, style]}>
    <T size={big ? 18 : 15} line={big ? 23 : 19} weight={700} color={ink} numberOfLines={big ? 3 : 1} maxFontSizeMultiplier={1.2}>{small ? row.symbol : row.name}</T>
    <T size={big ? 32 : 20} line={big ? 38 : 25} weight={800} color={ink} maxFontSizeMultiplier={1.2}>{share}</T>
  </Pressable>;
}
function Weights({rows, total, onOpen}: {rows: HoldingRow[]; total: number; onOpen: (symbol: string) => void}) {
  const [first, second, ...rest] = rows.filter(row => row.cents !== null).slice(0, 4), last = rest.map(row => <Weight key={row.key} row={row} total={total} onOpen={onOpen} small={rest.length > 1} style={{flex: 1}} />);
  if (!first || !second) return null;
  return <View style={{flexDirection: "row", gap: 8, height: 224, marginTop: 18}}>
    <Weight row={first} total={total} onOpen={onOpen} big style={{flex: 1}} />
    <View style={{flex: 1, gap: 8}}>
      <Weight row={second} total={total} onOpen={onOpen} style={{flex: 1}} />
      {last.length ? <View style={{flex: 1, flexDirection: "row", gap: 8}}>{last}</View> : null}
    </View>
  </View>;
}

export default function PortfolioScreen() {
  const t = useTheme(), insets = useSafeAreaInsets(), {explain} = useAccount(), open = useOpen();
  const [saved, setSaved] = useState<Saved | null>(null), [problem, setProblem] = useState(""), [rate, setRate] = useState<Rate | null>(null), [shillings, setShillings] = useState(false);

  const load = useCallback(async () => {
    try {
      const day = await api.holdings();
      // The holdings show at once. Values follow. An edited list must not borrow the old prices' completeness.
      setSaved(old => ({day, prices: day && old?.day?.updatedAt === day.updatedAt ? old.prices : null, companies: old?.companies ?? {}}));
      if (day) {
        const symbols = holdingSymbols(day);
        const [prices, companies, kes] = await Promise.allSettled([api.holdingPrices(symbols), api.companies(symbols), api.exchangeRate()]);
        const refused = [prices, companies, kes].find(result => result.status === "rejected" && result.reason instanceof SignedOut);
        if (refused) throw new SignedOut();
        if (kes.status === "fulfilled") setRate(kes.value);
        setSaved(old => ({day, companies: companies.status === "fulfilled" ? {...old?.companies, ...companies.value} : old?.companies ?? {},
          prices: prices.status === "fulfilled" ? prices.value : old?.prices ?? {marks: {}, at: Date.now()}}));
        if (prices.status === "rejected") throw prices.reason;
      }
      setProblem("");
      return true;
    } catch (error) {setProblem(explain(error)); return false;}
  }, [explain]);
  const {refreshing, refresh, today} = useRefresh(load, 120_000);

  const day = saved?.day ?? null, prices = saved?.prices ?? null, now = useMemo(() => new Date(today), [today]);
  const value = useMemo(() => day && valueHoldings(day, prices, saved?.companies ?? {}), [day, prices, saved?.companies]);
  const kes = shillings && rate ? rate.kesPerUsd : null;
  const rows = useMemo(() => value?.rows.map(row => ({...row, value: cash(row.cents, kes)})) ?? [], [value, kes]);
  const left = value ? value.positions - value.priced : 0, move = value?.dailyCents ?? null, when = commonLabel(rows.map(row => priceTime(row.price, now)));

  return <View style={{flex: 1, backgroundColor: t.bg, paddingTop: insets.top}}>
    <Title action={rate && rows.length ? <Pressable accessibilityRole="button" onPress={() => setShillings(!shillings)}
      style={({pressed}) => ({minHeight: 46, paddingHorizontal: 18, borderRadius: 23, justifyContent: "center", backgroundColor: t.panel, opacity: pressed ? 0.7 : 1})}><T size={15} weight={700}>{shillings ? "Show USD" : "Show KES"}</T></Pressable> : undefined}>Portfolio</Title>
    <FlatList data={rows} keyExtractor={row => row.key!} renderItem={({item}) => <StockRow row={item} onOpen={item.canOpen ? open : undefined} spark={false} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />}
      contentContainerStyle={{paddingBottom: 24}}
      ListHeaderComponent={<View style={{paddingHorizontal: 20, paddingBottom: rows.length ? 12 : 0}}>
        {problem && saved ? <Notice text={problem} action="Try again" onPress={refresh} /> : null}
        {value && rows.length ? <>
          {prices ? <T size={value.marketCents === null ? 30 : kes ? 33 : 44} line={value.marketCents === null ? 38 : kes ? 42 : 52} weight={800} adjustsFontSizeToFit numberOfLines={1} style={{letterSpacing: -1}}>{cash(value.marketCents, kes)}</T>
            : <View accessibilityLabel="Loading prices" style={{width: 210, height: 34, marginVertical: 9, borderRadius: 17, backgroundColor: t.surface}} />}
          {move !== null && value.dailyRate !== null ? <T size={17} line={24} weight={700} color={move < 0 ? t.down : move > 0 ? t.up : t.sub}>{cash(move, kes, true)} ({percent(value.dailyRate * 100)}) {moveDay(value.closeSession, value.asOf, now)}</T>
            : prices ? <T size={15} line={22} color={t.sub}>Day’s move unavailable</T> : null}
          {prices && left ? <T size={14} line={20} color={t.sub} style={{marginTop: 6}}>{left} of {value.positions} saved positions {left === 1 ? "has" : "have"} no current price and {left === 1 ? "is" : "are"} not in the total.</T> : null}
          {move !== null && value.compared < value.priced ? <T size={14} line={20} color={t.sub} style={{marginTop: 6}}>The day’s move covers {value.compared} of {value.priced} priced positions.</T> : null}
          {value.marketCents ? <Weights rows={rows} total={value.marketCents} onOpen={open} /> : null}
        </> : null}
      </View>}
      ListEmptyComponent={<View style={{paddingHorizontal: 20}}>
        {saved ? problem ? null : <Notice text={day ? "You have no current holdings." : "No holdings in your account yet. On the Radar website, open My Holdings and press “Save holdings to my account”. They will show here."} />
          : problem ? <Notice text={problem} action="Try again" onPress={refresh} />
            : <ActivityIndicator accessibilityLabel="Loading your holdings" size="large" color={t.sub} style={{marginTop: 80}} />}
      </View>}
      ListFooterComponent={day && rows.length ? <View style={{padding: 20, gap: 8}}>
        <T size={13} line={19} color={t.sub}>Holdings saved on {dateText(day.day, true)}. Update them on the website.</T>
        {when ? <T size={13} line={19} color={t.sub}>Prices from {when}, Alpaca. Live prices are at least 15 minutes late. Cash is not included.</T> : null}
        {kes ? <T size={13} line={19} color={t.sub}>1 dollar = {kes.toFixed(2)} shillings, {rate!.source}, {dateText(rate!.updatedAt)}{rate!.stale ? ". This rate may be out of date" : ""}.</T>
          : prices && !rate ? <T size={13} line={19} color={t.sub}>Shillings are unavailable because the exchange rate did not load.</T> : null}
      </View> : undefined} />
  </View>;
}
