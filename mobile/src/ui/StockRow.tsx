import {businessKind} from "@radar/business-color";
import {memo, type ReactNode} from "react";
import {Pressable, View} from "react-native";
import Svg, {Path} from "react-native-svg";
import {points, thin} from "../chart";
import {money, percent} from "../format";
import type {Price} from "../price";
import {kindColors} from "../theme";
import {useCloses} from "../use-closes";
import {T, useTheme} from "./base";
import {Move} from "./Move";

export type Row = {symbol: string; name: string; sector: string | null; price: Price; note: string | null;
  /** Shown instead of the ticker. */
  about?: string;
  /** Shown instead of the price, such as what a holding is worth. */
  value?: string;
  /** Tells rows apart when the symbol alone does not. */
  key?: string;
  /** Position in a ranked list. */
  rank?: number;
  /** The price is still on its way, which is not the same as unavailable. */
  loading?: boolean};

function Spark({symbol, color}: {symbol: string; color: string}) {
  const closes = useCloses(symbol);
  if (!closes || closes.length < 2) return <View style={{width: 58}} />;
  const line = points(thin(closes.map((close, i) => ({timestamp: String(i), close})), 32), 54, 26).map(p => `${(p.x + 2).toFixed(1)} ${(p.y + 3).toFixed(1)}`).join("L");
  return <Svg width={58} height={32}><Path d={"M" + line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" /></Svg>;
}
/** Everything about a row in one spoken sentence. */
export const spoken = (row: Row) => {
  const change = row.price.changePercent;
  return [row.rank && "Number " + row.rank, row.name, row.about, ...(row.loading ? ["price loading"] : [row.value ?? money(row.price.price), change === null ? "change unavailable" : percent(change), row.note])].filter(Boolean).join(", ");
};
export const StockRow = memo(function StockRow({row, onOpen, onMenu, spark = true, end}: {row: Row; onOpen?: (symbol: string) => void; onMenu?: (row: Row) => void; spark?: boolean; end?: ReactNode}) {
  const t = useTheme(), {fill, ink} = kindColors(t.name)[businessKind(row.symbol, row.sector)], change = row.price.changePercent;
  const main = <Pressable accessibilityRole={onOpen ? "button" : "text"} accessibilityLabel={spoken(row)} disabled={!onOpen}
    accessibilityHint={onOpen && "Opens the stock"} {...(onMenu ? {accessibilityActions: [{name: "longpress", label: "Move or remove"}], onAccessibilityAction: () => onMenu(row), onLongPress: () => onMenu(row)} : {})}
    onPress={() => onOpen?.(row.symbol)} android_ripple={{color: t.surface}}
    style={{flex: end ? 1 : undefined, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingLeft: 20, paddingRight: end ? 8 : 20, paddingVertical: 8}}>
    {row.rank ? <T size={20} weight={800} maxFontSizeMultiplier={1.2} style={{minWidth: 24, textAlign: "center"}}>{row.rank}</T> : null}
    <View style={{width: 44, height: 44, borderRadius: 14, backgroundColor: fill, alignItems: "center", justifyContent: "center"}}><T size={20} weight={800} color={ink} allowFontScaling={false}>{row.name[0]?.toUpperCase()}</T></View>
    <View style={{flex: 1, minWidth: 0}}>
      <T weight={700} line={21} numberOfLines={2}>{row.name}</T>
      <T size={13} line={18} color={t.sub}>{row.about ?? row.symbol}{row.note ? ", " + row.note : ""}</T>
    </View>
    {spark ? <Spark symbol={row.symbol} color={change === null ? t.sub : change < 0 ? t.down : t.up} /> : null}
    <View style={{minWidth: 84, alignItems: "flex-end"}}>
      {row.loading ? <View style={{width: 64, height: 14, borderRadius: 7, backgroundColor: t.surface}} /> : <>
      <T size={row.price.price === null ? 14 : 16} weight={row.price.price === null ? 500 : 700} line={21} color={row.price.price === null ? t.sub : t.ink}>{row.value ?? money(row.price.price)}</T>
      {row.price.price === null ? null : <Move value={change} />}
      </>}
    </View>
  </Pressable>;
  return end ? <View style={{flexDirection: "row", alignItems: "center", paddingRight: 12}}>{main}{end}</View> : main;
});
