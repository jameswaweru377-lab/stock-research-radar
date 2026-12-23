import {View} from "react-native";
import Svg, {Path} from "react-native-svg";
import {percent} from "../format";
import {T, useTheme} from "./base";

/** Arrow, sign and colour together, so colour is never the only signal. */
export function Move({value, size = 14, color}: {value: number | null; size?: number; color?: string}) {
  const t = useTheme(), text = percent(value), flat = text === "0.00%";
  const ink = color ?? (value === null || flat ? t.sub : value > 0 ? t.up : t.down);
  return <View style={{flexDirection: "row", alignItems: "center", gap: 5}}>
    {value !== null && !flat ? <Svg width={10} height={9} viewBox="0 0 10 9"><Path d={value > 0 ? "M5 0l5 9H0z" : "M5 9L0 0h10z"} fill={ink} /></Svg> : null}
    <T size={size} weight={value === null ? 500 : 700} color={ink}>{text}</T>
  </View>;
}
