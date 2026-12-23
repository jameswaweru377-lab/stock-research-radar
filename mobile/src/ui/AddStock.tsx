import {normalizeSymbol} from "@radar/data/symbol";
import {useState} from "react";
import {Modal, TextInput, View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {Button, Icon, Round, T, useTheme} from "./base";

/** onAdd resolves to a problem to show, or nothing once the stock is saved. */
export function AddStock({list, onAdd, onClose}: {list: string; onAdd: (symbol: string) => Promise<string>; onClose: () => void}) {
  const t = useTheme(), [text, setText] = useState(""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => {
    const symbol = normalizeSymbol(text);
    if (!symbol) return setProblem("Enter a ticker, such as NVDA.");
    setBusy(true);
    setProblem("");
    const result = await onAdd(symbol);
    setBusy(false);
    if (result) setProblem(result); else onClose();
  };
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={{flex: 1, backgroundColor: t.bg, paddingHorizontal: 20, gap: 18}}>
      <View style={{flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 12}}>
        <T accessibilityRole="header" size={28} weight={800}>Add a stock</T>
        <Round label="Close" background={t.panel} onPress={onClose}><Icon name="close" color={t.ink} /></Round>
      </View>
      <TextInput value={text} onChangeText={setText} onSubmitEditing={save} autoFocus autoCapitalize="characters" autoCorrect={false} maxLength={12} returnKeyType="done"
        accessibilityLabel="Ticker" placeholder="Ticker, such as NVDA" placeholderTextColor={t.name === "dark" ? "#53616c" : "#b0bbd0"} selectionColor="#5cbcf5"
        style={{minHeight: 56, paddingHorizontal: 20, borderRadius: 28, backgroundColor: t.action, color: t.actionInk, fontFamily: "Schibsted Grotesk", fontWeight: "600", fontSize: 18}} />
      {problem ? <T accessibilityLiveRegion="assertive" size={15} line={21} color={t.down}>{problem}</T> : null}
      <Button title={`Add to ${list}`} busy={busy} onPress={save} />
    </SafeAreaView>
  </Modal>;
}
