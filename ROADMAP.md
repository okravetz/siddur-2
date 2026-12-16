# Roadmap

Status: ✅ done · 🟡 partly done · ⬜ not started

## Foundation: a liturgy layer on top of Sefaria

Several features below (calendar-driven text, beyichud/betzibur, textual variants, show/hide by kind)
need to know *what a piece of text is*: an Amidah insertion for Rosh Chodesh, a part that needs a minyan,
an instruction, one opinion among several. Sefaria doesn't encode this. Its siddurim are mostly plain
segments, with instructions mixed in as `<small>` text and seasonal inserts inline.

So the app needs its own annotation data, keyed by Sefaria ref + segment index, for example:

```json
{ "ref": "Siddur Ashkenaz, Weekday, Shacharit, Amidah, Patriarchs", "seg": 2,
  "tags": ["insert"], "when": "aseret-yemei-teshuvah" }
```

This is the core design decision for the next phase. It needs to settle the schema, how annotations are
authored (by hand, at first, probably a script plus manual review), and what happens when Sefaria edits
a text and the segment indexes shift.

## Features

| # | Feature | Status | Notes |
|---|---------|--------|-------|
| 1 | Font selection | ⬜ | Bundle 2–4 Hebrew fonts that render nikkud well (e.g. Frank Ruhl Libre, David Libre, Noto Serif Hebrew, Taamey Frank for te'amim). Easy. |
| 2 | Offline cache | 🟡 | Done: app shell, plus any text you've already opened. To do: "download this nusach" button that fetches everything up front, and a storage readout. |
| 3 | Dynamic by Hebrew calendar and clock | ⬜ | `@hebcal/core` for the date, holidays, Rosh Chodesh, Omer, and zmanim (needs location; ask permission or let the user enter it). Pick the current service by time of day; show and hide inserts (Ya'aleh Veyavo, Al HaNissim, Tachanun, Hallel, mashiv haruach / tal) using the liturgy layer. Biggest feature; depends on the foundation. |
| 4 | Light and dark modes | ✅ | Auto / light / dark. A sepia or low-light "night" theme is possible later. |
| 5 | Textual variants (Shulchan Aruch / Magen Avraham / Gra, etc.) | ⬜ | Sefaria mostly gives one text per nusach, so the variants would have to be our own data: alternate readings attached to segments, plus a profile that picks one per point of dispute. Needs sources for each variant. The hardest item, mostly a content problem, not a code problem. |
| 6 | Show/hide translation, notes, instructions | 🟡 | Translation toggle done. Instructions can be toggled from `<small>` markup soon. Footnotes are currently stripped; they could be brought back as tap-to-show. |
| 7 | Beyichud / betzibur | ⬜ | Hide or mark Kaddish, Kedusha, Barchu, chazarat hashatz and the Torah reading when praying alone, plus the bracketed substitutions said in their place. Needs the liturgy layer. |
| 8 | Names for refuah sheleima | ⬜ | Local list (name + mother's name), shown inside the Mi Sheberakh / Refa'enu insertion. Stored on the device only; optional export. |

## Suggested order

1. Quick wins: font selection (1), instruction toggle (6), full-download offline (2).
2. Design the liturgy annotation layer.
3. Calendar and clock (3), on top of that layer.
4. Beyichud/betzibur (7) and refuah names (8), which reuse the layer.
5. Textual variants (5), once there's a plan for sourcing the content.
