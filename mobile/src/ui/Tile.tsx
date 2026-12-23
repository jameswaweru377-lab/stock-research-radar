import {businessKind} from "@radar/business-color";
import {Pressable, type ViewStyle} from "react-native";
import {money} from "../format";
import {kindColors} from "../theme";
import {T, useTheme} from "./base";
import {Move} from "./Move";
import {spoken, type Row} from "./StockRow";

/** One stock as a block in its business colour. The big one leads the group. */
export function Tile({row, onOpen, big, price, style}: {row: Row; onOpen: (symbol: string) => void; big?: boolean; price?: boolean; style: ViewStyle}) {
  const t = useTheme(), {fill, ink} = kindColors(t.name)[businessKind(row.symbol, row.sector)];
  return <Pressable accessibilityRole="button" accessibilityLabel={spoken(row)} accessibilityHint="Opens the stock" onPress={() => onOpen(row.symbol)}
    style={({pressed}) => [{justifyContent: "space-between", gap: 6, padding: big ? 16 : 12, borderRadius: big ? 22 : 18, backgroundColor: fill, opacity: pressed ? 0.8 : 1}, style]}>
    <T size={big ? 18 : 15} line={big ? 23 : 19} weight={700} color={ink} numberOfLines={2} maxFontSizeMultiplier={1.4}>{row.name}</T>
    <Move value={row.price.changePercent} size={big ? 26 : 16} color={ink} />
    {price ? <T size={15} line={20} weight={600} color={ink}>{money(row.price.price)}</T> : null}
    {row.note ? <T size={12} line={16} weight={500} color={ink}>{row.note}</T> : null}
  </Pressable>;
}
