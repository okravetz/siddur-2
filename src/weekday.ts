// Weekday-first navigation: what the home screen offers, and which sections are
// for Shabbat / Yom Tov only (hidden unless the learning setting is on).
//
// Paths are English schema titles below the book, as in Sefaria's table of contents.
// Only Siddur Ashkenaz is curated; other nuschaot fall back to the plain table of contents.

export interface HomeItem {
  path: string[];
  /** Override the schema's titles when they'd be ambiguous on the home screen. */
  he?: string;
  en?: string;
  /** Tapping the row reads (default) or opens the section's contents. */
  open?: 'read' | 'browse';
}

export interface HomeGroup {
  he: string;
  en: string;
  items: HomeItem[];
  /** Shown only when Shabbat & Yom Tov texts are turned on. */
  learningOnly?: boolean;
}

export const HOME: Record<string, HomeGroup[]> = {
  'Siddur Ashkenaz': [
    {
      he: 'תפילות',
      en: 'Daily prayers',
      items: [{ path: ['Weekday', 'Shacharit'] }, { path: ['Weekday', 'Minchah'] }, { path: ['Weekday', 'Maariv'] }],
    },
    {
      he: 'ימים מיוחדים',
      en: 'Special weekdays',
      items: [
        { path: ['Festivals', 'Rosh Chodesh', 'Hallel'], he: 'הלל', en: 'Hallel' },
        { path: ['Festivals', 'Rosh Chodesh', 'Musaf Amidah for Rosh Chodesh'], he: 'מוסף לראש חודש', en: 'Musaf for Rosh Chodesh' },
        { path: ['Festivals', 'Shalosh Regalim', 'Mussaf'], he: 'מוסף לחול המועד', en: 'Musaf for Chol HaMoed' },
        { path: ['Festivals', 'Chanukah', 'Service for Lighting Chanukah Candles'], he: 'הדלקת נרות חנוכה', en: 'Chanukah candles' },
        { path: ['Festivals', 'Sukkot', 'Blessing on Lulav'], he: 'נטילת לולב', en: 'Lulav' },
        { path: ['Festivals', 'Sukkot', "Hosha'anot"], open: 'browse' },
        { path: ['Festivals', 'Sukkot', 'Prayers in the Sukkah'] },
        { path: ['Festivals', 'Selichot'], he: 'סליחות לתעניות', en: 'Selichot for fast days', open: 'browse' },
      ],
    },
    {
      he: 'ברכות',
      en: 'Berachot',
      items: [
        { path: ['Berachot', 'Birkat HaMazon'] },
        { path: ['Berachot', 'Birkat Hanehenin'], open: 'browse' },
        { path: ['Berachot', 'Birkhot Hamitzvot'] },
        { path: ['Berachot', 'Tefillat HaDerech'] },
        { path: ['Berachot', 'Asher Yatzar Etchem Badin'], en: 'At a cemetery' },
        { path: ['Berachot', 'Havinenu'] },
      ],
    },
    {
      he: 'קדיש',
      en: 'Kaddish',
      items: [{ path: ['Kaddish'], open: 'browse' }],
    },
    {
      he: 'שבת ויום טוב',
      en: 'Shabbat & Yom Tov (learning)',
      learningOnly: true,
      items: [
        { path: ['Shabbat'], open: 'browse' },
        { path: ['Festivals', 'Shalosh Regalim', 'Amida for Maariv, Shacharit, Mincha'], he: 'עמידה ליום טוב', en: 'Yom Tov Amidah' },
        { path: ['Festivals', 'Prayer for Dew'] },
        { path: ['Festivals', 'Prayer for Rain'] },
      ],
    },
  ],
};

/** Sections said only on Shabbat or Yom Tov. Hidden everywhere unless the learning setting is on. */
export const LEARNING_ONLY: Record<string, string[][]> = {
  'Siddur Ashkenaz': [
    ['Shabbat'],
    ['Festivals', 'Shalosh Regalim', 'Amida for Maariv, Shacharit, Mincha'],
    ['Festivals', 'Prayer for Dew'],
    ['Festivals', 'Prayer for Rain'],
    ['Festivals', 'Sukkot', "Hosha'anot", 'For Shabbat Chol Hamoed'],
  ],
};

/** True if `path` (book first) is, or is inside, a Shabbat/Yom Tov-only section. */
export function isLearningOnly(path: string[]): boolean {
  const [book, ...rest] = path;
  return (LEARNING_ONLY[book] ?? []).some((p) => p.length <= rest.length && p.every((seg, i) => seg === rest[i]));
}
