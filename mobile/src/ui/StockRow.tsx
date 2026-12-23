import {businessKind} from "@radar/business-color";
import {memo} from "react";
import {Pressable, View} from "react-native";
import Svg, {Path} from "react-native-svg";
import {points, thin} from "../chart";
import {money, percent} from "../format";
import type {Price} from "../price";
import {kindColors} from "../theme";
import {useCloses} from "../use-closes";
import {T, useTheme} from "./base";
import {Move} from "./Move";

export type Row = {symbol: string; name: string; sector: string | null; price: Price; note: string | null};

function Spark({symbol, color}: {symbol: string; color: string}) {
  const closes = useCloses(symbol);
  if (!closes || closes.length < 2) return <View style={{width: 58}} />;
  const line = points(thin(closes.map((close, i) => ({timestamp: String(i), close})), 32), 54, 26).map(p => `${(p.x + 2).toFixed(1)} ${(p.y + 3).toFixed(1)}`).join("L");
  return <Svg width={58} height={32}><Path d={"M" + line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" /></Svg>;
}
export const StockRow = memo(function StockRow({row, onOpen, onMenu}: {row: Row; onOpen: (symbol: string) => void; onMenu: (row: Row) => void}) {
  const t = useTheme(), {fill, ink} = kindColors(t.name)[businessKind(row.symbol, row.sector)], change = row.price.changePercent;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${row.name}, ${money(row.price.price)}, ${change === null ? "change unavailable" : percent(change)}${row.note ? ", " + row.note : ""}`}
    accessibilityHint="Opens the stock" accessibilityActions={[{name: "longpress", label: "Move or remove"}]} onAccessibilityAction={() => onMenu(row)}
    onPress={() => onOpen(row.symbol)} onLongPress={() => onMenu(row)} android_ripple={{color: t.surface}}
    style={{flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingHorizontal: 20, paddingVertical: 8}}>
    <View style={{width: 44, height: 44, borderRadius: 14, backgroundColor: fill, alignItems: "center", justifyContent: "center"}}><T size={20} weight={800} color={ink} allowFontScaling={false}>{row.name[0]?.toUpperCase()}</T></View>
    <View style={{flex: 1, minWidth: 0}}>
      <T weight={700} line={21} numberOfLines={2}>{row.name}</T>
      <T size={13} line={18} color={t.sub}>{row.symbol}{row.note ? ", " + row.note : ""}</T>
    </View>
    <Spark symbol={row.symbol} color={change === null ? t.sub : change < 0 ? t.down : t.up} />
    <View style={{minWidth: 84, alignItems: "flex-end"}}>
      <T size={row.price.price === null ? 14 : 16} weight={row.price.price === null ? 500 : 700} line={21} color={row.price.price === null ? t.sub : t.ink}>{money(row.price.price)}</T>
      {row.price.price === null ? null : <Move value={change} />}
    </View>
  </Pressable>;
});
