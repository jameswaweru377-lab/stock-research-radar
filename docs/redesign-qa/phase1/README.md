# phase1 visual QA

Local production-build screenshots at 1440×900 and 390×844. Prices are explicitly labelled QA fixtures; no live provider access or production credentials were used. TradingView reference tabs were inspected separately; the headless browser could not load those pages, so these are not side-by-side comparisons.

Measured DOM boxes; errors list is browser runtime errors. The watchRow first match is the header (12px label), not a 14px data row.

```text
{
  "metrics": {
    "toolbar": {
      "w": 968,
      "h": 57,
      "font": "12px"
    },
    "drawingRail": {
      "w": 43,
      "h": 550,
      "font": "12px"
    },
    "rightPanel": null,
    "rightRail": null,
    "watchRow": null,
    "bottomBar": {
      "w": 968,
      "h": 74,
      "font": "11px"
    },
    "h1": null,
    "h2": null,
    "tabs": null,
    "row": null,
    "pageWidth": 1440,
    "viewport": 1440
  },
  "errors": []
}{
  "metrics": {
    "toolbar": {
      "w": 390,
      "h": 57,
      "font": "12px"
    },
    "drawingRail": {
      "w": 374,
      "h": 107,
      "font": "12px"
    },
    "rightPanel": null,
    "rightRail": null,
    "watchRow": null,
    "bottomBar": {
      "w": 390,
      "h": 210,
      "font": "11px"
    },
    "h1": null,
    "h2": null,
    "tabs": null,
    "row": null,
    "pageWidth": 390,
    "viewport": 390
  },
  "errors": []
}
```
