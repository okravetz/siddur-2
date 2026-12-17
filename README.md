# Siddur

A siddur reader as an installable web app (PWA), using texts from [Sefaria](https://www.sefaria.org).

## What it does today

- Browse Siddur Ashkenaz, Sefard, and Edot HaMizrach by Sefaria's table of contents.
- Read a whole service (e.g. weekday Shacharit) as one continuous scroll; sections load as you approach them.
- Hebrew, English, or both (side by side on wide screens); adjustable text size; light/dark/auto theme.
- Choice of seven Hebrew fonts with full niqqud and t'amim (Ezra SIL by default).
- Weekday Siddur Ashkenaz is built in (`content/ashkenaz/`), so it works offline from the first launch. Other nuschaot and the Shabbat/Yom Tov learning texts load live from Sefaria and work offline once opened.
- Each reading ends with its sources and their licenses.
- "Continue" link on the home screen returns to the last section you read.

## Develop

```bash
npm install
npm run dev
```

`npm run build` type-checks and writes the static site to `dist/`.

## Deploy

Hosted on Vercel, connected to this repo: every push to `main` deploys to production, and other branches
and PRs get preview URLs. Vercel detects Vite automatically (`npm run build`, output `dist/`).

## Install on a phone

- **iOS (Safari):** Share → Add to Home Screen.
- **Android (Chrome):** menu → Install app.

## Texts

All liturgical text and translations come from Sefaria's public API and remain under their original licenses
(e.g. the Metsudah Siddur text and translation in Siddur Ashkenaz).

`content/ashkenaz/` is a copy of the weekday Siddur Ashkenaz text taken from Sefaria with `npm run import`
(see [docs/content-format.md](docs/content-format.md)). Each file records its versions and licenses: Metsudah (CC-BY),
Daat Siddur Ashkenaz (Public Domain), and Sefaria Community Translation (CC0).

## Fonts

The Hebrew fonts come from the [Open Siddur Project's font list](https://opensiddur.org/help/fonts/). Sources, licences
(SIL OFL 1.1 and GPL 2 with the font exception) and what was changed are in [public/fonts/README.md](public/fonts/README.md).

## Plan

Tracked in GitHub: [milestones](https://github.com/okravetz/siddur-2/milestones) are phases,
[issues](https://github.com/okravetz/siddur-2/issues) are tasks, and the `backlog` label holds unscheduled ideas.
Decisions so far are recorded in [#2](https://github.com/okravetz/siddur-2/issues/2).
