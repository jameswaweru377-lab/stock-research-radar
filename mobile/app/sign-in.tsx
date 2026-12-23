import {marketSessionState} from "@radar/studio/market-session";
import {StatusBar} from "expo-status-bar";
import {useState} from "react";
import {ActivityIndicator, Pressable, ScrollView, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {useAccount} from "../src/account";
import {configured} from "../src/config";
import {Brand, T} from "../src/ui/base";
import {Skyline} from "../src/ui/Skyline";

const ink = "#13202b";
const market = {regular: "New York is open.", "pre-market": "New York is waking up.", "after-hours": "New York is closing up."} as Record<string, string>;

export default function SignIn() {
  const {signIn} = useAccount(), insets = useSafeAreaInsets(), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const now = new Date(), hour = now.getHours();
  const start = async () => {
    setBusy(true);
    setProblem("");
    setProblem(await signIn());
    setBusy(false);
  };
  return <View style={{flex: 1, backgroundColor: "#5cbcf5"}}>
    <StatusBar style="dark" />
    <Skyline />
    <ScrollView contentContainerStyle={{paddingTop: insets.top + 28, paddingHorizontal: 24, paddingBottom: insets.bottom + 24, gap: 22}}>
      <View style={{flexDirection: "row", alignItems: "center", gap: 10}}><Brand /><T size={18} weight={700} color={ink}>Research Radar</T></View>
      <T accessibilityRole="header" size={46} line={48} weight={800} color={ink} maxFontSizeMultiplier={1.3} style={{letterSpacing: -1.6}}>
        Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}. {market[marketSessionState(now)] ?? "New York is asleep."}
      </T>
      <Pressable accessibilityRole="button" accessibilityState={{busy, disabled: busy || !configured}} disabled={busy || !configured} onPress={start}
        style={({pressed}) => ({minHeight: 58, padding: 14, borderRadius: 29, backgroundColor: ink, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1})}>
        {busy ? <ActivityIndicator color="#ffffff" /> : <T size={17} weight={700} color="#ffffff">Continue with Google</T>}
      </Pressable>
      {problem || !configured ? <View accessibilityLiveRegion="assertive" style={{padding: 16, borderRadius: 18, backgroundColor: "#ffffff"}}>
        <T size={15} line={21} weight={600} color={ink}>{configured ? problem : "This copy of Radar is missing its sign-in settings. Install a newer one."}</T>
      </View> : null}
    </ScrollView>
  </View>;
}
