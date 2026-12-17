# Content format

How the app stores its own copy of the siddur text (phase 2, #8). It covers
the weekday parts of Siddur Ashkenaz: Weekday, plus the Festivals, Berachot and
Kaddish sections, minus the Shabbat/Yom Tov-only parts in `LEARNING_ONLY`
(`src/weekday.ts`). Everything else keeps reading live from Sefaria.

Status: **agreed** (December 2026). The decisions are recorded at the end.

## What we're starting from

These numbers come from a test download of every weekday leaf of Siddur
Ashkenaz on Sefaria (December 2026):

| | |
|---|---|
| Leaves (Sefaria's smallest sections) | 174: Shacharit 106, Minchah 30, Maariv 38 |
| Segments (Sefaria's lines) | 1,044 |
| Size, Hebrew + English + footnotes | 0.9 MB raw, 260 KB gzipped |
| English footnotes | 906 |
| Hebrew lines that mix small-print labels with prayer text | 138 |

Hebrew and English line up one-to-one, segment by segment, in every leaf that
has both. Most segments are a paragraph or a single beracha.

A few leaves need special handling:
- **Empty on Sefaria:** Minchah › Post Amidah › Vidui and 13 Middot, and
  Shacharit › Torah Reading › Prayers for Welfare of the People.
- **Not Metsudah:**
  - Hebrew of Shacharit › Post Service › Ten Commandments ("Tanach with Nikkud").
  - Hebrew of Maariv › Motza'ei Shabbat › Veyiten Lekha ("Siddur Veshinantam").

  Sefaria lists the license of both as "unknown", and neither has English. The
  import skips them, so they keep reading live, and reports them.
- **Licenses for everything else:**
  - Hebrew: "The Metsudah siddur, 1981", CC-BY.
  - English: "Translation based on the Metsudah linear siddur, by Avrohom Davis, 1981", CC-BY.

Inline small print comes in two shapes, and the format has to represent both:

```
<small>בעשי"ת יסיים:</small> בָּרוּךְ אַתָּה יְהֹוָה הַמֶּֽלֶךְ הַמִּשְׁפָּט:      ← a label in front of the text
עוֹשֶׂה שָׁלוֹם (<small>בעשי"ת</small> הַשָּׁלוֹם) בִּמְרוֹמָיו …                  ← an alternative inside a line
```

## Files

```
content/
  ashkenaz/
    manifest.json                      the tree of services → leaves, plus sources and licenses
    shacharit/
      amidah.patriarchs.json           one file per Sefaria leaf
      …
    minchah/…
    maariv/…
```

- **One file per Sefaria leaf.** Each one is small (a few KB), maps 1:1 to a
  Sefaria ref, and so is easy to diff against a fresh import (#12). It also
  diffs readably on GitHub.
- **Location doesn't identify anything.** IDs are global (see below), so a
  segment can move between files without breaking anything that points at it.
- **The manifest** holds:
  - the table of contents (titles in Hebrew and English, in order, pointing to leaf files);
  - the source and license of each version;
  - the date of the import.

  The reader's breadcrumbs and jump menu come from here, not from Sefaria's
  index.
- **The app imports all of it at build time** and the service worker precaches
  it, so everything works offline from first launch (#10).

## A leaf file

```jsonc
{
  "id": "shacharit.amidah.patriarchs",
  "title": { "he": "אבות", "en": "Patriarchs" },
  "source": {
    "ref": "Siddur Ashkenaz, Weekday, Shacharit, Amidah, Patriarchs",
    "he": { "versionTitle": "The Metsudah siddur, 1981", "license": "CC-BY" },
    "en": { "versionTitle": "Translation based on the Metsudah linear siddur, by Avrohom Davis, 1981", "license": "CC-BY" }
  },
  "segments": [
    {
      "id": "shacharit.amidah.patriarchs.1",
      "kind": "note",
      "he": "המתפלל צריך שיכוין בליבו …",
      "en": "Fundamentals of Kuzari …",
      "src": 0
    },
    {
      "id": "shacharit.amidah.patriarchs.zochreinu",
      "label": { "he": "בעשי\"ת:", "en": "During the Ten Days of Penitence add:" },
      "when": "aseretYemeiTeshuvah",
      "he": "זָכְרֵֽנוּ לְחַיִּים …",
      "en": "Remember us for life …",
      "src": 3
    }
  ]
}
```

### Segment fields

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Permanent ID (see below). |
| `he`, `en` | yes (may be `""`) | Text, using a short list of HTML tags: `b`, `i`, `small`, `br`, `sup`. Or a list of parts (see Inline alternatives). |
| `kind` | no | What the segment is. Leave it out for ordinary prayer text. Values are listed below. |
| `label` | no | A small-print heading that says when or by whom the text is said, e.g. "בעשי"ת:", "קהל וחזן:". It's kept apart from the text so the app can show it, or drop it once the calendar has decided (#16). |
| `when` | no | When this segment is said. If it's left out, the segment is always said. Grammar below. |
| `notes` | no | English footnotes. The English text marks each one with `<sup>n</sup>`. |
| `alt` | no | Alternative wordings for the whole segment (see Alternatives). |
| `join` | no | `true`: continue the previous segment's paragraph instead of starting a new one. Used after splitting a Sefaria line. |
| `src` | yes | Index (0-based) of the Sefaria segment this came from, in the leaf's `source.ref`. Pieces of a split share the same `src`. |

### Kinds

| `kind` | What it is | Setting that shows/hides it |
|---|---|---|
| (none) | Prayer text | — |
| `instruction` | A direction to do something ("ואומר החזן חצי קדיש") | Instructions |
| `note` | Halacha or kavanah ("אם שכח לומר…") | Instructions |
| `tzibur` | Said only with a minyan (Kaddish, Barchu, Kedusha, chazarat hashatz) | Beyichud/betzibur (#18) |
| `yachid` | Said only when praying alone, instead of a tzibur part | Beyichud/betzibur (#18) |

`tzibur` and `yachid` could be `when` conditions instead. A segment has exactly
one kind, though, and making them kinds keeps `when` purely about the calendar.
(Decision 3.)

### IDs

- **Form:** `<leaf id>.<name>`. The leaf ID is the English path in lower case,
  e.g. `shacharit.amidah.patriarchs` or `minchah.post-amidah.tachanun`.
- **Assigned at import:** the name is the 1-based Sefaria segment number, e.g.
  `shacharit.amidah.patriarchs.4`.
- **Renaming:** in the labeling pass (#11), anything later phases need to point
  at gets a readable name, e.g. `shacharit.amidah.patriarchs.zochreinu`,
  `shacharit.amidah.healing.names`.
- **IDs freeze once referenced.** Before anything (a `when`, a variant, a
  setting, a bookmark) refers to an ID, it can still be renamed. After that,
  it never changes.
- **Splits:** splitting segment `4` gives `4a`, `4b`, …, and `4` is retired. A
  piece that gets a readable name drops the letter.
- **Uniqueness:** IDs are unique across the whole siddur. A test checks this,
  and checks that every ID used in a reference exists.

### Inline alternatives

For a word or phrase that changes inside a line, `he` and `en` can be a list of
parts instead of a string:

```jsonc
"he": [
  "עוֹשֶׂה ",
  { "id": "minchah.post-amidah.kaddish-shalem.oseh-shalom", "text": "שָׁלוֹם", "alt": [{ "when": "aseretYemeiTeshuvah", "text": "הַשָּׁלוֹם" }] },
  " בִּמְרוֹמָיו …"
]
```

- Each alternative part has its own ID, so variants (phase 5) can point at it.
- The English gets the same structure when it can be matched. If it can't,
  it stays a plain string, and the parenthetical stays in the translation.
- The import keeps Sefaria's line as-is. The labeling pass turns
  "(<small>בעשי"ת</small> …)" into parts.

### Alternatives (whole segment)

```jsonc
"alt": [
  { "when": "israel", "he": "…", "en": "…" },
  { "when": { "opinion": "gra" }, "he": "…", "en": "…" }
]
```

The first alternative whose `when` holds replaces `he`/`en`. If none holds, the
segment's own text is used. Calendar alternatives (morid hatal vs. mashiv
haruach) and opinion variants (phase 5) use the same mechanism. Phase 5 only
needs one more condition, `opinion`.

### `when`

A condition is one of:
- **a name** from the vocabulary below: `"roshChodesh"`;
- `{ "all": [ … ] }`, `{ "any": [ … ] }` or `{ "not": … }`;
- `{ "opinion": "gra" | "soloveitchik" }` (phase 5).

Starting vocabulary (phase 3 fills in how each is computed, #13):

| Name | True on |
|---|---|
| `roshChodesh` | Rosh Chodesh |
| `cholHamoed` | Chol HaMoed (Pesach or Sukkot) |
| `chanukah`, `purim` | those days (Purim in the right city: decided in phase 3) |
| `fastDay` | public fast days |
| `tishaBav` | Tisha B'Av |
| `aseretYemeiTeshuvah` | Rosh Hashana through Yom Kippur |
| `mashivHaruach` / `moridHatal` | the winter/summer periods for Gevurot |
| `talUmatar` | the period for "veten tal umatar" (differs between Israel and the diaspora) |
| `omer` | the Omer, with the day number available to the renderer |
| `elul` | Rosh Chodesh Elul through Hoshana Rabbah (LeDavid) |
| `noTachanun` | days Tachanun is omitted |
| `israel` | the Diaspora/Israel setting is Israel |
| `motzaeiShabbat` | Saturday night |

Names can be added. Removing or renaming one needs a check that nothing uses it
(the same test as for IDs).

### Notes (footnotes)

```jsonc
"en": "Blessed<sup>1</sup> are You, Adonoy<sup>2</sup> …",
"notes": ["The word “blessed” is similar in concept …", "Generally speaking, the name Adonoy …"]
```

Sefaria's `<sup class="footnote-marker">`/`<i class="footnote">` pairs are
converted at import. Some of Sefaria's footnote markup is broken (e.g. a note
that runs into the text). The import flags those segments instead of guessing.

## Import and re-import

```
npm run import            # writes content/ashkenaz/ (scripts/import-sefaria.ts)
npm run check:content     # unique IDs, manifest matches files (scripts/check-content.ts)
```

- **Versions:** the import takes each leaf's text from the first version on its
  allowlist that has text and a license of CC-BY, CC0 or Public Domain:
  - **Hebrew:** Metsudah (CC-BY); then Metsudah under its longer title (CC-BY); then
    Daat Siddur Ashkenaz (Public Domain). Daat covers most of Festivals,
    Berachot and Kaddish.
  - **English:** Metsudah (CC-BY), then Sefaria Community Translation (CC0).

  Each leaf records the versions it used. The manifest lists all of them.
- **Mismatched translations:** if the English has a different number of
  segments from the Hebrew (different editions), the English is dropped for
  that leaf and reported, instead of being paired with the wrong lines.
- **Skipped leaves:** a leaf with no allowed Hebrew is skipped and listed under
  `skipped` in the manifest. It keeps reading live from Sefaria.

- **The import (#9)** writes the files with only `id`, `he`, `en`, `notes` and
  `src` filled in. Its first commit is untouched Sefaria text.
- **The labeling pass (#11)** adds `kind`, `label`, splits and readable IDs, as
  separate commits.
- **Re-import (#12)** compares a fresh download with our files by `source.ref`
  and `src`. For each Sefaria segment, it compares the joined text of our
  piece(s) with Sefaria's and lists the differences. It never overwrites.

## Rendering, in short

- **Text:** for each segment, pick the alternative (or own text), then hide it
  if its `when` is false or its `kind` is turned off. Show `label` in small
  print before the text.
- **Paragraphs:** segments with `join` continue the previous paragraph.
- **Until phase 3:** with no calendar yet, every `when` counts as "unknown".
  Everything is shown with its label, as now.

## Decisions

Agreed in #8:

1. **Files:** one file per Sefaria leaf, with a manifest.
2. **IDs:** dotted English paths, numbered at import and renamed to readable
   names during labeling. They freeze once anything refers to them.
3. **Minyan-only text:** `tzibur` and `yachid` are kinds, not `when` conditions.
4. **Opinion variants:** Gra and Rav Soloveitchik use the same `alt`/`when`
   mechanism as calendar alternatives, with an `opinion` condition.
