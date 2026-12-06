export type EvidenceLabel="Tested on our data: no edge on its own"|"Confirmed risk warning"|"Not tested yet";
const tested="Tested on our data: no edge on its own" as const, untested="Not tested yet" as const, risk="Confirmed risk warning" as const;
export const glossary={
 "Morning Star": ["Three candles showing a fall, a pause, then a recovery. The recovery may not last.",tested],
 "Engulfing": ["A candle body covers the previous candle body. It shows a change in pressure, not a promise of a reversal.",tested],
 "BOS": ["Break of structure: price moves beyond a previous swing high or low. It describes a break in the recent price pattern.",untested],
 "CHoCH": ["Change of character: price breaks a swing against its recent direction. The old trend may be weakening.",untested],
 "FVG": ["Fair value gap: a space between the first and third candles in a three-candle move. Price does not have to return to it.",tested],
 "Liquidity sweep": ["Price briefly moves beyond a previous high or low and then returns. This can happen around clusters of orders.",tested],
 "Order block": ["A marked candle area before a strong move. It is a possible area of interest, not a verified order book.",untested],
 "RSI": ["A 0–100 reading of recent price strength. Above 70 is conventionally called overbought and below 30 oversold, but either can persist.",untested],
 "MACD": ["The difference between two moving averages, compared with a smoother line. It describes changes in momentum.",untested],
 "Bollinger Bands": ["A moving average with bands that widen when prices vary more. Touching a band does not predict a reversal.",untested],
 "SMA": ["The simple average of the last N closing prices. It smooths out short moves.",untested],
 "EMA": ["A moving average that gives recent prices more weight. It reacts faster, but still follows past prices.",untested],
 "VWAP": ["Average traded price weighted by volume since the session began. Being more than two ATR above it is our tested risk observation, not a direction forecast.",risk],
 "ATR": ["Average true range measures how far prices typically swing per candle, including gaps. It does not measure direction.",untested],
 "Spread": ["The difference between the highest quoted bid and lowest quoted ask. A wider gap can make trading more expensive.",untested],
 "Relative volume": ["Volume compared with a usual volume baseline. Always check the time window and feed used.",untested],
 "Pre-market": ["Trading before the normal US session. Fewer trades and wider spreads are possible.",untested],
 "After-hours": ["Trading after the normal US session. Prices can move with fewer trades.",untested],
 "Opening volatility": ["The first 15 closed minutes of the regular US session. Our research found larger adverse moves in this period.",risk],
 "Recent sharp decline": ["Price fell more than 3% over 30 minutes. Our research found larger adverse moves afterwards.",risk],
} satisfies Record<string,readonly [string,EvidenceLabel]>;
export type GlossaryTerm=keyof typeof glossary;
