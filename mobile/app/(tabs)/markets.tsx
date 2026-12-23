import {useCallback, useMemo, useState} from "react";
import {ActivityIndicator, FlatList, RefreshControl, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {api, useAccount} from "../../src/account";
import type {Movers, Ranked} from "../../src/api";
import {listedRow, shareTime} from "../../src/rows";
import {Notice, Segmented, T, Title, useTheme} from "../../src/ui/base";
import {StockRow, type Row} from "../../src/ui/StockRow";
import {Tile} from "../../src/ui/Tile";
import {useOpen} from "../../src/use-open";
import {useRefresh} from "../../src/use-refresh";

const views = [{key: "gainers", label: "Gainers"}, {key: "losers", label: "Losers"}, {key: "ranked", label: "Ranked"}] as const;
type Shown = typeof views[number]["key"];
const sixMonths = (gain: number | null) => gain === null ? undefined : `${gain < 0 ? "Down" : "Up"} ${Math.abs(Math.round(gain * 100))}% in 6 months`;

export default function MarketsScreen() {
  const t = useTheme(), insets = useSafeAreaInsets(), {explain} = useAccount(), onOpen = useOpen(), [shown, setShown] = useState<Shown>("gainers");
  const [movers, setMovers] = useState<Movers | null>(null), [ranked, setRanked] = useState<Ranked[] | null>(null), [problems, setProblems] = useState({movers: "", ranked: ""});
  const load = useCallback(async () => {
    const part = async <V,>(name: "movers" | "ranked", task: Promise<V>, set: (value: V) => void) => {
      let problem = "";
      try {set(await task);} catch (error) {problem = explain(error);}
      setProblems(old => ({...old, [name]: problem}));
      return !problem;
    };
    return (await Promise.all([part("movers", api.movers(new Date()), setMovers), part("ranked", api.ranked(), setRanked)])).every(Boolean);
  }, [explain]);
  const {refreshing, refresh, today} = useRefresh(load, 300_000);

  const inRanked = shown === "ranked", problem = inRanked ? problems.ranked : problems.movers, loaded = inRanked ? ranked : movers;
  const {when, rows} = useMemo(() => shareTime(shown === "ranked"
    ? (ranked ?? []).map((item, i): Row => ({...listedRow(item, today), rank: i + 1, about: sixMonths(item.sixMonths)}))
    : (movers?.[shown] ?? []).map(item => listedRow(item, today))), [shown, movers, ranked, today]);
  const [first, second, third] = inRanked ? [] : rows;

  return <View style={{flex: 1, backgroundColor: t.bg, paddingTop: insets.top}}>
    <Title>Markets</Title>
    <View style={{paddingHorizontal: 20, paddingBottom: 10}}><Segmented options={views} value={shown} onChange={setShown} /></View>
    <FlatList key={shown} data={inRanked ? rows : rows.slice(3)} keyExtractor={row => row.symbol} renderItem={({item}) => <StockRow row={item} onOpen={onOpen} spark={!inRanked} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={["#2448e8"]} progressBackgroundColor="#ffffff" />}
      contentContainerStyle={{paddingBottom: 24}}
      ListHeaderComponent={<View style={{paddingHorizontal: 20, gap: 8, paddingBottom: 6}}>
        {problem && loaded ? <Notice text={problem} action="Try again" onPress={refresh} /> : null}
        {when ? <T size={14} line={20} color={t.sub}>Prices from {when}</T> : null}
        {inRanked && rows.length ? <T size={14} line={20} color={t.sub}>Strong and rising: up over 1, 3, 6 and 12 months, with growing sales and profit.</T> : null}
        {first ? <View style={{gap: 6}}>
          <Tile row={first} big price onOpen={onOpen} style={{minHeight: 150}} />
          {second ? <View style={{flexDirection: "row", gap: 6}}>{[second, third].map(row => row ? <Tile key={row.symbol} row={row} onOpen={onOpen} style={{flex: 1, minHeight: 112}} /> : null)}</View> : null}
        </View> : null}
      </View>}
      ListEmptyComponent={first ? undefined : <View style={{paddingHorizontal: 20}}>
        {loaded ? <Notice text={inRanked ? "No company passes every check right now." : shown === "gainers" ? "No gainers to show right now." : "No losers to show right now."} />
          : problem ? <Notice text={problem} action="Try again" onPress={refresh} /> : <ActivityIndicator accessibilityLabel="Loading markets" size="large" color={t.sub} style={{marginTop: 80}} />}
      </View>} />
  </View>;
}
