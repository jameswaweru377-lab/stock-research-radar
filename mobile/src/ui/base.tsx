import {ActivityIndicator, Pressable, Text, useColorScheme, View, type PressableProps, type TextProps, type TextStyle} from "react-native";
import Svg, {Circle, Path} from "react-native-svg";
import {themes, type Theme, type ThemeName} from "../theme";

export function useTheme(): Theme & {name: ThemeName} {
  const name = useColorScheme() === "light" ? "light" : "dark";
  return {...themes[name], name};
}
export function T({size = 16, weight = 400, color, line, style, ...props}: TextProps & {size?: number; weight?: 400 | 500 | 600 | 700 | 800; color?: string; line?: number}) {
  const t = useTheme();
  return <Text {...props} style={[{fontFamily: "Schibsted Grotesk", fontWeight: String(weight) as TextStyle["fontWeight"], fontSize: size, lineHeight: line ?? Math.round(size * 1.35), color: color ?? t.ink}, style]} />;
}
const paths = {
  today: "M3 20h18M5 20V11h5v9M10 20V5h5v15M15 20v-7h4v7", markets: "M4 20V10M10 20V4M16 20v-8M21 20H2",
  search: "M4.500 11a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M16 16l5 5",
  back: "M15 5l-7 7 7 7", add: "M12 5v14M5 12h14", close: "M6 6l12 12M18 6L6 18",
  portfolio: "M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0-17 0M12 3.500V12l6 6",
  star: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z",
};
export function Icon({name, color, size = 22, fill = "none"}: {name: keyof typeof paths; color: string; size?: number; fill?: string}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={paths[name]} fill={fill} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
export function Brand({size = 32}: {size?: number}) {
  return <Svg width={size} height={size} viewBox="0 0 30 30"><Circle cx={15} cy={15} r={15} fill="#ffbe0b" /><Path d="M15 0a15 15 0 0 0 0 30z" fill="#17235e" /></Svg>;
}
export function Round({label, background, children, ...props}: Omit<PressableProps, "children"> & {label: string; background: string; children: React.ReactNode}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} {...props} style={({pressed}) => ({width: 46, height: 46, borderRadius: 23, backgroundColor: background, alignItems: "center", justifyContent: "center", opacity: pressed || props.disabled ? 0.6 : 1})}>{children}</Pressable>;
}
export function Button({title, busy, quiet, ...props}: Omit<PressableProps, "children"> & {title: string; busy?: boolean; quiet?: boolean}) {
  const t = useTheme(), ink = quiet ? t.ink : t.actionInk;
  return <Pressable accessibilityRole="button" accessibilityState={{busy, disabled: Boolean(busy || props.disabled)}} {...props} disabled={busy || props.disabled}
    style={({pressed}) => ({minHeight: 50, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 25, backgroundColor: quiet ? t.panel : t.action, alignItems: "center", justifyContent: "center", opacity: pressed || busy ? 0.7 : 1})}>
    {busy ? <ActivityIndicator color={ink} /> : <T weight={700} color={ink}>{title}</T>}
  </Pressable>;
}
export function Title({children, action}: {children: string; action?: React.ReactNode}) {
  return <View style={{flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 76, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 14}}>
    <T accessibilityRole="header" size={34} line={40} weight={800} style={{letterSpacing: -0.8}}>{children}</T>
    {action}
  </View>;
}
/** What a screen or a section shows when it has nothing to draw. */
export function Notice({text, action, onPress}: {text: string; action?: string; onPress?: () => void}) {
  const t = useTheme();
  return <View style={{gap: 14, paddingVertical: 18, alignItems: "flex-start"}} accessibilityLiveRegion="polite">
    <T size={15} line={22} color={t.sub}>{text}</T>
    {action ? <Button title={action} quiet onPress={onPress} /> : null}
  </View>;
}
export function Segmented<K extends string>({options, value, onChange}: {options: readonly {key: K; label: string}[]; value: K; onChange: (key: K) => void}) {
  const t = useTheme();
  return <View accessibilityRole="tablist" style={{flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, backgroundColor: t.panel}}>
    {options.map(({key, label}) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{selected: key === value}} onPress={() => onChange(key)}
      style={{flex: 1, minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: key === value ? t.action : "transparent"}}>
      <T size={15} weight={700} color={key === value ? t.actionInk : t.ink}>{label}</T>
    </Pressable>)}
  </View>;
}
