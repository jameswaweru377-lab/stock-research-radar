import {DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider} from "expo-router";
import {StatusBar} from "expo-status-bar";
import {useEffect} from "react";
import {GestureHandlerRootView} from "react-native-gesture-handler";
import {AccountProvider, useAccount} from "../src/account";
import {useTheme} from "../src/ui/base";

void SplashScreen.preventAutoHideAsync();

function Screens() {
  const {status} = useAccount(), t = useTheme(), base = t.name === "dark" ? DarkTheme : DefaultTheme;
  useEffect(() => {if (status !== "loading") SplashScreen.hide();}, [status]);
  if (status === "loading") return null;
  return <ThemeProvider value={{...base, colors: {...base.colors, background: t.bg, card: t.bg, text: t.ink, border: t.line}}}>
    <StatusBar style="auto" />
    <Stack screenOptions={{headerShown: false}}>
      <Stack.Protected guard={status === "in"}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="stocks/[symbol]" />
      </Stack.Protected>
      <Stack.Protected guard={status === "out"}><Stack.Screen name="sign-in" /></Stack.Protected>
    </Stack>
  </ThemeProvider>;
}
export default function RootLayout() {
  // Android needs this wrapper for the chart's touch handling.
  return <GestureHandlerRootView style={{flex: 1}}><AccountProvider><Screens /></AccountProvider></GestureHandlerRootView>;
}
