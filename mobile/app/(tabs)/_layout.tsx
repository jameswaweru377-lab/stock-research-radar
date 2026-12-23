import {Tabs} from "expo-router";
import {View, type ColorValue} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {dark, yellow} from "../../src/theme";
import {Icon, T, useTheme} from "../../src/ui/base";
import {WatchlistProvider} from "../../src/watchlist";

const tabs = [["index", "Today", "today"], ["markets", "Markets", "markets"], ["search", "Search", "search"], ["watchlist", "Watchlist", "star"], ["portfolio", "Portfolio", "portfolio"]] as const;
type Shown = {focused: boolean; color: ColorValue};

export default function TabsLayout() {
  const t = useTheme(), insets = useSafeAreaInsets();
  return <WatchlistProvider>
    <Tabs screenOptions={{headerShown: false, tabBarHideOnKeyboard: true, tabBarIconStyle: {width: 58, height: 32}, tabBarItemStyle: {paddingVertical: 0},
      tabBarStyle: {height: 76 + insets.bottom, paddingTop: 10, paddingBottom: insets.bottom + 8, backgroundColor: t.panel, borderTopWidth: 0, elevation: 0}}}>
      {tabs.map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{
        title,
        tabBarIcon: ({focused}: Shown) => <View style={{width: 58, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: focused ? yellow : "transparent"}}><Icon name={icon} size={24} color={focused ? dark : t.sub} /></View>,
        tabBarLabel: ({focused}: Shown) => <T size={12} line={18} weight={focused ? 700 : 500} color={focused ? t.ink : t.sub} maxFontSizeMultiplier={1.2} style={{marginTop: 3}}>{title}</T>,
      }} />)}
    </Tabs>
  </WatchlistProvider>;
}
