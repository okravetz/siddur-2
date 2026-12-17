// Thin client for the parts of the Sefaria API the siddur needs.
// Docs: https://developers.sefaria.org/

import { SNAPSHOT_BOOK, snapshotEmpty, snapshotIndex, snapshotLeaf, type Source } from './snapshot';

const API = 'https://www.sefaria.org/api';

export interface SchemaNode {
  key?: string;
  title: string; // primary English title, used to build refs
  heTitle: string;
  nodes?: SchemaNode[];
  default?: boolean;
}

interface RawTitle {
  text: string;
  lang: 'en' | 'he';
  primary?: boolean;
}

interface RawNode {
  key?: string;
  title?: string;
  heTitle?: string;
  titles?: RawTitle[];
  nodes?: RawNode[];
  default?: boolean;
}

function primaryTitle(n: RawNode, lang: 'en' | 'he'): string {
  const t = n.titles?.find((x) => x.lang === lang && x.primary) ?? n.titles?.find((x) => x.lang === lang);
  return t?.text ?? (lang === 'en' ? n.title : n.heTitle) ?? n.key ?? '';
}

function normalize(n: RawNode): SchemaNode {
  return {
    key: n.key,
    title: primaryTitle(n, 'en'),
    heTitle: primaryTitle(n, 'he'),
    default: n.default,
    nodes: n.nodes?.map(normalize),
  };
}

const indexCache = new Map<string, Promise<SchemaNode>>();

/** The table of contents for a book (e.g. "Siddur Ashkenaz"). */
export function getIndex(book: string): Promise<SchemaNode> {
  let p = indexCache.get(book);
  if (!p) {
    const raw = book === SNAPSHOT_BOOK ? Promise.resolve(snapshotIndex) : fetchJson(`${API}/v2/index/${encodeURIComponent(book.replace(/ /g, '_'))}`);
    p = raw.then((d: any) => {
      const root = normalize(d.schema);
      root.title = d.title;
      root.heTitle = d.heTitle;
      return root;
    });
    p.catch(() => indexCache.delete(book));
    indexCache.set(book, p);
  }
  return p;
}

export type { Source };

export interface LeafText {
  he: string[];
  /** English. Live text has Sefaria's footnote markup; bundled text has <sup>n</sup> plus `notes`. */
  en: string[];
  /** Footnotes per segment (bundled text only). */
  notes?: (string[] | undefined)[];
  sources: Source[];
  /** True if this came from the bundled snapshot. */
  bundled: boolean;
}

function flatten(t: unknown): string[] {
  if (t == null) return [];
  if (typeof t === 'string') return t ? [t] : [];
  if (Array.isArray(t)) return t.flatMap(flatten);
  return [];
}

const textCache = new Map<string, Promise<LeafText>>();

/** Hebrew + English text for a leaf ref, flattened into segments: from the snapshot if it has the ref, else live. */
export function getText(ref: string): Promise<LeafText> {
  let p = textCache.get(ref);
  if (!p) {
    const bundled = snapshotLeaf(ref);
    p = bundled ? bundled.then(fromSnapshot) : fetchLive(ref);
    p.catch(() => textCache.delete(ref));
    textCache.set(ref, p);
  }
  return p;
}

function fromSnapshot(leaf: Awaited<NonNullable<ReturnType<typeof snapshotLeaf>>>): LeafText {
  return {
    he: leaf.segments.map((s) => s.he),
    en: leaf.segments.map((s) => s.en),
    notes: leaf.segments.map((s) => s.notes),
    sources: [leaf.source.he, ...(leaf.source.en ? [leaf.source.en] : [])],
    bundled: true,
  };
}

async function fetchLive(ref: string): Promise<LeafText> {
  const out: LeafText = { he: [], en: [], sources: [], bundled: false };
  // Some sections exist in the index but have no text on Sefaria (the import lists them).
  if (snapshotEmpty(ref)) return out;
  const d = await fetchJson(`${API}/v3/texts/${encodeURIComponent(ref)}?version=hebrew&version=english&return_format=default`);
  for (const v of d.versions ?? []) {
    const lang = v.language as 'he' | 'en';
    if ((lang === 'he' || lang === 'en') && !out[lang].length) {
      out[lang] = flatten(v.text);
      out.sources.push({ versionTitle: String(v.versionTitle ?? '').trim(), license: v.license ?? 'unknown' });
    }
  }
  return out;
}

async function fetchJson(url: string): Promise<any> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Sefaria returned ${r.status}`);
  const d = await r.json();
  if (d?.error) throw new Error(d.error);
  return d;
}

/** Ref for a node, given the chain of nodes from the book root down to it. */
export function refFor(chain: SchemaNode[]): string {
  return chain
    .filter((n, i) => i === 0 || !n.default)
    .map((n) => n.title)
    .join(', ');
}

/** Walk the schema by English titles; returns the chain of nodes or null. */
export function resolvePath(root: SchemaNode, path: string[]): SchemaNode[] | null {
  const chain = [root];
  let cur = root;
  for (const seg of path) {
    const next = cur.nodes?.find((c) => c.title === seg);
    if (!next) return null;
    chain.push(next);
    cur = next;
  }
  return chain;
}
