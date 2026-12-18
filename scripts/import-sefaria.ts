// Import Siddur Ashkenaz (weekday) from Sefaria into content/ashkenaz/, in the
// format described in docs/content-format.md.
//
//   node scripts/import-sefaria.ts [outDir]
//
// Run by hand, never by the app. With no argument it writes content/ashkenaz/;
// give another directory to import somewhere else (the re-import comparison, #12).
// Needs Node 22.18+ (it runs TypeScript directly).

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { isLearningOnly } from '../src/weekday.ts';

const API = 'https://www.sefaria.org/api';
const BOOK = 'Siddur Ashkenaz';
/** Top-level sections that count as weekday (see #2). Shabbat/Yom Tov-only parts are skipped via LEARNING_ONLY. */
const SECTIONS = ['Weekday', 'Festivals', 'Berachot', 'Kaddish'];
/**
 * The versions we import, in order of preference. A leaf with no Hebrew from this list stays
 * live from Sefaria. Each version's license must also be one of LICENSES at import time.
 */
const VERSIONS: Record<'he' | 'en', string[]> = {
  he: [
    'The Metsudah siddur, 1981', // CC-BY
    'The Metsudah siddur: a new linear siddur with English translation by Avrohom Davis, 1981', // CC-BY
    'Daat Siddur Ashkenaz', // Public Domain
  ],
  en: [
    'Translation based on the Metsudah linear siddur, by Avrohom Davis, 1981', // CC-BY
    'Sefaria Community Translation', // CC0
  ],
};
const LICENSES = new Set(['CC-BY', 'CC0', 'Public Domain']);
const ALLOWED_TAGS = new Set(['b', 'i', 'small', 'big', 'br', 'sup']);

const outDir = process.argv[2] ?? 'content/ashkenaz';

// ---------- Sefaria ----------

interface IndexNode {
  key?: string;
  titles?: { lang: string; text: string; primary?: boolean }[];
  nodes?: IndexNode[];
  default?: boolean;
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
const DELAY_MS = 400; // between requests, to be polite to Sefaria

async function getJson(url: string, tries = 6): Promise<any> {
  for (let i = 1; ; i++) {
    await sleep(DELAY_MS);
    try {
      const r = await fetch(url);
      if (r.status === 404) return { error: 'not found' };
      if (r.status === 429) {
        const wait = Number(r.headers.get('retry-after')) || 15 * i;
        console.error(`Rate limited; waiting ${wait}s`);
        await sleep(wait * 1000);
        throw new Error('HTTP 429');
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i >= tries) throw new Error(`${url}: ${e}`);
      await sleep(1000 * i);
    }
  }
}

const title = (n: IndexNode, lang: 'en' | 'he') =>
  n.titles?.find((t) => t.lang === lang && t.primary)?.text ?? n.titles?.find((t) => t.lang === lang)?.text ?? n.key ?? '';

// ---------- text cleanup ----------

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Keep the allowed tags (without attributes); drop every other tag but keep its text. */
function clean(html: string): string {
  return html
    .replace(/<\/?([a-zA-Z0-9]+)\b[^>]*>/g, (tag, name: string) => {
      name = name.toLowerCase();
      if (!ALLOWED_TAGS.has(name)) return '';
      return tag.startsWith('</') ? `</${name}>` : name === 'br' ? '<br>' : `<${name}>`;
    })
    .trim();
}

/** True if every allowed tag opens and closes in order. */
function balanced(html: string): boolean {
  const stack: string[] = [];
  for (const m of html.matchAll(/<(\/?)([a-z]+)>/g)) {
    if (m[2] === 'br') continue;
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) return false;
  }
  return stack.length === 0;
}

/**
 * Sefaria footnotes: <sup class="footnote-marker">n</sup><i class="footnote">…</i>, where the
 * note may contain nested <i>. Replace each with <sup>k</sup> (k counted per segment) and
 * collect the note text. Returns ok=false if a note doesn't close.
 */
function extractNotes(html: string): { text: string; notes: string[]; ok: boolean } {
  const notes: string[] = [];
  let out = '';
  let pos = 0;
  let ok = true;
  const markerRe = /<sup class="footnote-marker">[^<]*<\/sup>\s*<i class="footnote">/g;
  for (let m; (m = markerRe.exec(html)); ) {
    out += html.slice(pos, m.index);
    // Find the </i> that closes the footnote, allowing nested <i>.
    let depth = 1;
    const tagRe = /<(\/?)i\b[^>]*>/g;
    tagRe.lastIndex = m.index + m[0].length;
    let t: RegExpExecArray | null = null;
    while (depth > 0 && (t = tagRe.exec(html))) depth += t[1] ? -1 : 1;
    if (depth > 0 || !t) {
      ok = false;
      pos = m.index; // leave the rest as is
      break;
    }
    notes.push(clean(html.slice(m.index + m[0].length, t.index)));
    out += `<sup>${notes.length}</sup>`;
    pos = tagRe.lastIndex;
    markerRe.lastIndex = pos;
  }
  out += html.slice(pos);
  return { text: out, notes, ok };
}

// ---------- import ----------

interface TocEntry {
  title: { he: string; en: string };
  leaf?: string; // leaf id
  ref?: string; // Sefaria ref of the leaf
  file?: string; // path relative to outDir
  children?: TocEntry[];
}

interface Report {
  leaves: number;
  segments: number;
  notes: number;
  skipped: { ref: string; reason: string }[];
  flagged: { id: string; reason: string }[];
}

const report: Report = { leaves: 0, segments: 0, notes: 0, skipped: [], flagged: [] };
const ids = new Set<string>();
const files = new Map<string, string>(); // file path -> JSON text
const used = new Map<string, { lang: string; license: string; source: string }>(); // versions actually imported

async function importLeaf(path: string[], node: IndexNode): Promise<TocEntry | null> {
  const ref = [BOOK, ...path].join(', ');
  const leafId = path.slice(path[0] === 'Weekday' ? 1 : 0).map(slug).join('.');
  if (ids.has(leafId)) throw new Error(`duplicate leaf id ${leafId}`);
  ids.add(leafId);

  const d = await getJson(`${API}/v3/texts/${encodeURIComponent(ref)}?version=hebrew%7Call&version=english%7Call&return_format=default`);
  const pick = (lang: 'he' | 'en') => {
    const found = (d.versions ?? []).filter((x: any) => x.language === lang && x.text?.length);
    for (const want of VERSIONS[lang]) {
      const v = found.find((x: any) => x.versionTitle.trim() === want);
      if (v && LICENSES.has(v.license)) return v;
    }
    return undefined;
  };
  const heV = pick('he');
  let enV = pick('en');
  if (!heV) {
    const others = (d.versions ?? []).filter((x: any) => x.language === 'he').map((x: any) => `${x.versionTitle.trim()} (${x.license})`);
    report.skipped.push({ ref, reason: others.length ? `Hebrew only in versions not on our list: ${others.join('; ')}` : 'no text on Sefaria' });
    return null;
  }
  const he: string[] = heV.text;
  if (enV && enV.text.length !== he.length) {
    // Different versions that don't line up: pairing them line by line would mistranslate.
    report.flagged.push({ id: leafId, reason: `English dropped: Hebrew has ${he.length} segments, English ${enV.text.length}` });
    enV = undefined;
  }
  const en: string[] = enV?.text ?? [];
  for (const v of [heV, enV]) if (v) used.set(v.versionTitle.trim(), { lang: v.language, license: v.license, source: v.versionSource ?? '' });
  if ([he, en].some((t) => t.some((s) => typeof s !== 'string'))) throw new Error(`${ref}: nested text, not handled`);

  const segments = [];
  for (let i = 0; i < Math.max(he.length, en.length); i++) {
    const id = `${leafId}.${i + 1}`;
    const heText = clean(he[i] ?? '');
    const fn = extractNotes(en[i] ?? '');
    const enText = clean(fn.text);
    if (!fn.ok) report.flagged.push({ id, reason: 'footnote does not close' });
    if (!balanced(heText)) report.flagged.push({ id, reason: 'unbalanced tags (he)' });
    if (!balanced(enText)) report.flagged.push({ id, reason: 'unbalanced tags (en)' });
    if (i >= he.length) report.flagged.push({ id, reason: 'English segment with no Hebrew' });
    segments.push({ id, he: heText, en: enText, ...(fn.notes.length ? { notes: fn.notes } : {}), src: i });
    report.notes += fn.notes.length;
  }
  report.leaves++;
  report.segments += segments.length;

  const file = `${leafId.split('.').join('/')}.json`; // the file path follows the leaf id
  const leaf = {
    id: leafId,
    title: { he: title(node, 'he'), en: title(node, 'en') },
    source: {
      ref,
      he: { versionTitle: heV.versionTitle.trim(), license: heV.license },
      ...(enV ? { en: { versionTitle: enV.versionTitle.trim(), license: enV.license } } : {}),
    },
    segments,
  };
  // One segment per line keeps diffs readable.
  files.set(
    file,
    `{\n  "id": ${JSON.stringify(leaf.id)},\n  "title": ${JSON.stringify(leaf.title)},\n  "source": ${JSON.stringify(leaf.source)},\n  "segments": [\n` +
      segments.map((s) => '    ' + JSON.stringify(s)).join(',\n') +
      '\n  ]\n}\n',
  );
  return { title: leaf.title, leaf: leafId, ref, file };
}

async function walk(node: IndexNode, path: string[]): Promise<TocEntry | null> {
  if (isLearningOnly([BOOK, ...path])) return null;
  if (!node.nodes) return importLeaf(path, node);
  const children: TocEntry[] = [];
  for (const child of node.nodes) {
    const e = await walk(child, child.default ? path : [...path, title(child, 'en')]);
    if (e) children.push(e);
  }
  return children.length ? { title: { he: title(node, 'he'), en: title(node, 'en') }, children } : null;
}

async function main() {
  const index = await getJson(`${API}/v2/index/${encodeURIComponent(BOOK)}`);
  const toc: TocEntry[] = [];
  for (const name of SECTIONS) {
    const node = (index.schema.nodes as IndexNode[]).find((n) => title(n, 'en') === name);
    if (!node) throw new Error(`section ${name} not found`);
    const e = await walk(node, [name]);
    if (e) toc.push(e);
    console.error(`${name}: done`);
  }

  const manifest = {
    book: BOOK,
    retrieved: new Date().toISOString().slice(0, 10),
    via: 'Sefaria (https://www.sefaria.org), API v3',
    sources: [...used].map(([versionTitle, v]) => ({ lang: v.lang, versionTitle, license: v.license, source: v.source })),
    skipped: report.skipped,
    toc,
  };

  await rm(outDir, { recursive: true, force: true });
  let raw = 0;
  let all = '';
  // Sefaria's table of contents for the whole book, so navigation works offline. Only the fields the app reads.
  const pickIndex = (n: any): any => ({
    ...(n.key ? { key: n.key } : {}),
    ...(n.default ? { default: true } : {}),
    titles: (n.titles ?? []).filter((t: any) => t.primary).map((t: any) => ({ text: t.text, lang: t.lang, primary: true })),
    ...(n.nodes ? { nodes: n.nodes.map(pickIndex) } : {}),
  });
  const indexJson = JSON.stringify({ title: index.title, heTitle: index.heTitle, schema: pickIndex(index.schema) }) + '\n';

  for (const [file, text] of [
    ...files,
    ['manifest.json', JSON.stringify(manifest, null, 2) + '\n'] as const,
    ['index.json', indexJson] as const,
  ]) {
    await mkdir(dirname(join(outDir, file)), { recursive: true });
    await writeFile(join(outDir, file), text);
    raw += Buffer.byteLength(text);
    all += text;
  }

  console.log(`Imported ${report.leaves} leaves, ${report.segments} segments, ${report.notes} notes into ${outDir}`);
  console.log(`Size: ${(raw / 1024).toFixed(0)} KB raw, ${(gzipSync(all).length / 1024).toFixed(0)} KB gzipped (all files together)`);
  console.log(`Skipped ${report.skipped.length}:`);
  for (const s of report.skipped) console.log(`  ${s.ref}: ${s.reason}`);
  console.log(`Flagged ${report.flagged.length}:`);
  for (const f of report.flagged) console.log(`  ${f.id}: ${f.reason}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
