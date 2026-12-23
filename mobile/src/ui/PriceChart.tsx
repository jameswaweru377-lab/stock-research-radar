import {useMemo, useState} from "react";
import {View} from "react-native";
import {GestureDetector, usePanGesture} from "react-native-gesture-handler";
import Svg, {Circle, Line, Path} from "react-native-svg";
import {nearest, points, type Bar} from "../chart";

const height = 170, edge = 8;

/** Drag sideways to read a point; dragging up or down scrolls the page. */
export function PriceChart({bars, picked, onPick, line, area, dot, label}: {bars: Bar[]; picked: number | null; onPick: (index: number | null) => void; line: string; area: string; dot: string; label: string}) {
  const [width, setWidth] = useState(0), inner = Math.max(0, width - edge);
  const {spots, path} = useMemo(() => {
    const spots = points(bars, inner, height - 2 * edge).map(p => ({x: p.x, y: p.y + edge}));
    return {spots, path: "M" + spots.map(p => p.x.toFixed(1) + " " + p.y.toFixed(1)).join("L")};
  }, [bars, inner]);
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: [-8, 8], failOffsetY: [-12, 12],
    onActivate: event => onPick(nearest(event.x, inner, bars.length)),
    onUpdate: event => onPick(nearest(event.x, inner, bars.length)),
    onFinalize: () => onPick(null),
  });
  const at = spots[picked ?? spots.length - 1];
  return <GestureDetector gesture={pan}>
    <View accessible accessibilityRole="image" accessibilityLabel={label} collapsable={false} onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{height}}>
      {width > 0 && at ? <Svg width={width} height={height}>
        <Path d={`${path}L${inner} ${height}L0 ${height}z`} fill={area} />
        <Path d={path} fill="none" stroke={line} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {picked === null ? null : <Line x1={at.x} x2={at.x} y1={0} y2={height} stroke={line} strokeWidth={1.5} />}
        <Circle cx={at.x} cy={at.y} r={7} fill={dot} />
      </Svg> : null}
    </View>
  </GestureDetector>;
}
