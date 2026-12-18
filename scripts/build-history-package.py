"""Clean picked-stocks.csv and split into gzip chunks + index.json (history/v1)."""
import sys, os, json, gzip, math
import pandas as pd

SRC, OUT = sys.argv[1], sys.argv[2]
PER_CHUNK = 50
# Leveraged / inverse funds (decay by design). Names from public fund lists.
LEVERAGED = {
 'AGQ','DUST','FAS','GLL','NUGT','PSQ','QID','QLD','RWM','SCO','SDOW','SDS','SH','SOXL','SOXS',
 'SPXL','SPXS','SPXU','SQQQ','SSO','TECL','TMF','TNA','TQQQ','TZA','UCO','UDOW','UGL','UPRO','ZSL','DOG'}
# Confirmed data glitches / unadjusted splits (see notes); MDGL and OVV are real moves and are kept.
BAD_JUMP = {'ENSG','GVA','SUI','GSAT','ORKA'}
STALE_BEFORE = '2026-12-10'

df = pd.read_csv(SRC).sort_values(['ticker','date'], kind='stable')
last = df.groupby('ticker').date.max()
stale = set(last[last < STALE_BEFORE].index)
drop = (LEVERAGED | BAD_JUMP | stale) & set(df.ticker)
print('removed leveraged:', sorted(LEVERAGED & set(df.ticker)))
print('removed bad jump :', sorted(BAD_JUMP & set(df.ticker)))
print('removed stale    :', sorted(stale))
df = df[~df.ticker.isin(drop)]
syms = sorted(df.ticker.unique())
os.makedirs(OUT, exist_ok=True)
index = {}
for n in range(math.ceil(len(syms)/PER_CHUNK)):
    part = syms[n*PER_CHUNK:(n+1)*PER_CHUNK]; name = f'chunk-{n+1:02d}.json.gz'
    bars = {}
    for s, g in df[df.ticker.isin(part)].groupby('ticker', sort=True):
        bars[s] = g[['date','open','high','low','close']].values.tolist()
        index[s] = {'chunk': name, 'first': bars[s][0][0], 'last': bars[s][-1][0], 'rows': len(bars[s])}
    with gzip.open(os.path.join(OUT, name), 'wt', compresslevel=9) as f:
        json.dump({'source': 'Stooq U.S. daily (personal use only)', 'bars': bars}, f, separators=(',',':'))
json.dump({'version': 1, 'symbols': index}, open(os.path.join(OUT,'index.json'),'w'), separators=(',',':'))
print('symbols kept:', len(syms), 'chunks:', n+1)
