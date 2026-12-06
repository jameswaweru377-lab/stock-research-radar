# phase3 visual QA

Local production-build screenshots at 1440×900 and 390×844. Prices are explicitly labelled QA fixtures; no live provider access or production credentials were used. TradingView reference tabs were inspected separately; the headless browser could not load those pages, so these are not side-by-side comparisons.

Measured DOM boxes; errors list is browser runtime errors. The watchRow first match is the header (12px label), not a 14px data row.

```text
{
  "metrics": {
    "toolbar": {
      "w": 1440,
      "h": 38,
      "font": "14px"
    },
    "drawingRail": {
      "w": 52,
      "h": 720,
      "font": "14px"
    },
    "rightPanel": null,
    "rightRail": {
      "w": 45,
      "h": 819.5,
      "font": "14px"
    },
    "watchRow": null,
    "bottomBar": {
      "w": 1395,
      "h": 38,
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
      "h": 38,
      "font": "14px"
    },
    "drawingRail": {
      "w": 0,
      "h": 0,
      "font": "14px"
    },
    "rightPanel": null,
    "rightRail": {
      "w": 38,
      "h": 716.5,
      "font": "14px"
    },
    "watchRow": null,
    "bottomBar": {
      "w": 352,
      "h": 38,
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
}{
  "metrics": {
    "toolbar": {
      "w": 1440,
      "h": 38,
      "font": "14px"
    },
    "drawingRail": {
      "w": 52,
      "h": 720,
      "font": "14px"
    },
    "rightPanel": {
      "w": 300,
      "h": 862,
      "font": "14px"
    },
    "rightRail": {
      "w": 45,
      "h": 819.5,
      "font": "14px"
    },
    "watchRow": {
      "w": 298,
      "h": 31,
      "font": "12px"
    },
    "bottomBar": {
      "w": 1095,
      "h": 38,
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
      "h": 38,
      "font": "14px"
    },
    "drawingRail": {
      "w": 0,
      "h": 0,
      "font": "14px"
    },
    "rightPanel": {
      "w": 352,
      "h": 806,
      "font": "14px"
    },
    "rightRail": {
      "w": 38,
      "h": 716.5,
      "font": "14px"
    },
    "watchRow": {
      "w": 350,
      "h": 31,
      "font": "12px"
    },
    "bottomBar": {
      "w": 352,
      "h": 38,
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
