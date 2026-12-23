import {View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import Svg, {Circle, Path} from "react-native-svg";
import type {marketClock} from "../market-clock";
import {dark, yellow} from "../theme";
import {T, useTheme} from "./base";
import {NewYork} from "./Skyline";

type Clock = ReturnType<typeof marketClock>;

/** New York's sky: day while it trades, night otherwise. */
export function MarketBanner({clock}: {clock: Clock}) {
  const insets = useSafeAreaInsets(), {open} = clock, ink = open ? dark : "#ffffff";
  return <View style={{minHeight: 336 + insets.top, paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 150, overflow: "hidden", borderBottomLeftRadius: 32, borderBottomRightRadius: 32, backgroundColor: open ? "#5cbcf5" : "#17235e"}}>
    <Svg style={{position: "absolute", left: 0, right: 0, bottom: -56, transform: [{scaleX: -1}]}} width="100%" height={293} viewBox="388 130 412 310" preserveAspectRatio="xMidYMax meet" accessible={false}>
      {open ? <NewYork back="#2f8fd0" front="#ffffff" lights="#2f8fd0" /> : <NewYork back="#2c3d96" front="#dbe3ff" lights={yellow} />}
    </Svg>
    <Svg style={{position: "absolute", right: 26, top: insets.top + 74}} width={64} height={64} viewBox="0 0 64 64" accessible={false}>
      {open ? <Circle cx={32} cy={32} r={30} fill={yellow} /> : <Path d="M40 4a29 29 0 1 0 20 40A25 25 0 0 1 40 4z" fill="#f4f1dc" />}
    </Svg>
    <View style={{maxWidth: 250, gap: 6}}>
      <T size={15} line={20} weight={600} color={ink} maxFontSizeMultiplier={1.4}>{clock.nairobi} in Nairobi</T>
      <T accessibilityRole="header" size={38} line={41} weight={800} color={ink} maxFontSizeMultiplier={1.2} style={{letterSpacing: -1}}>{clock.headline}</T>
      {clock.detail ? <T line={22} weight={500} color={ink} maxFontSizeMultiplier={1.4}>{clock.detail}</T> : null}
    </View>
  </View>;
}
/** New York's trading day in Nairobi time, with a marker for now. */
export function TradingDay({clock}: {clock: Clock}) {
  const t = useTheme(), colors = t.name === "dark" ? ["#5cbcf5", yellow, "#7f90ee"] : ["#17235e", yellow, "#2448e8"];
  return <View accessible accessibilityLabel={`In Nairobi time: ${clock.parts.map(part => `${part.name === "Open" ? "open" : part.name.toLowerCase() + " hours"} from ${part.from}`).join(", ")}, until ${clock.until}`} style={{gap: 8}}>
    <View style={{height: 26, justifyContent: "center"}}>
      <View style={{flexDirection: "row", gap: 3, height: 14, borderRadius: 7, overflow: "hidden"}}>{clock.parts.map((part, i) => <View key={part.name} style={{flex: part.width, backgroundColor: colors[i]}} />)}</View>
      {clock.position === null ? null : <View style={{position: "absolute", left: `${clock.position}%`, marginLeft: -3, width: 6, height: 26, borderRadius: 3, backgroundColor: t.ink, borderWidth: 1, borderColor: t.bg}} />}
    </View>
    <View style={{flexDirection: "row", gap: 3}}>{clock.parts.map(part => <View key={part.name} style={{flex: part.width}}>
      <T size={14} line={19} weight={700} maxFontSizeMultiplier={1.3}>{part.from}</T><T size={13} line={18} color={t.sub} maxFontSizeMultiplier={1.3}>{part.name}</T>
    </View>)}</View>
  </View>;
}
