// The bundled copy of weekday Siddur Ashkenaz (content/ashkenaz/, see docs/content-format.md).
// Each leaf file becomes its own lazily loaded chunk; the service worker precaches them all,
// so the snapshot works offline from first launch.

import manifest from '../content/ashkenaz/manifest.json';
import index from '../content/ashkenaz/index.json';

export const SNAPSHOT_BOOK = manifest.book;
export const snapshotIndex = index;

export interface Source {
  versionTitle: string;
  license: string;
}

export interface Segment {
  id: string;
  he: string;
  en: string;
  notes?: string[];
  src: number;
}

export interface Leaf {
  id: string;
  title: { he: string; en: string };
  source: { ref: string; he: Source; en?: Source };
  segments: Segment[];
}

interface TocEntry {
  ref?: string;
  file?: string;
  children?: TocEntry[];
}

const loaders = import.meta.glob<Leaf>(['../content/ashkenaz/**/*.json', '!../content/ashkenaz/*.json'], { import: 'default' });

const byRef = new Map<string, () => Promise<Leaf>>();
(function collect(entries: TocEntry[]) {
  for (const e of entries) {
    if (e.children) collect(e.children);
    else if (e.ref && e.file) {
      const load = loaders[`../content/ashkenaz/${e.file}`];
      if (load) byRef.set(e.ref, load);
      else console.warn(`snapshot: no file for ${e.ref}`);
    }
  }
})(manifest.toc as TocEntry[]);

/** The bundled leaf for a Sefaria ref, or undefined if it isn't in the snapshot. */
export function snapshotLeaf(ref: string): Promise<Leaf> | undefined {
  return byRef.get(ref)?.();
}

const empty = new Set(manifest.skipped.filter((s) => s.reason === 'no text on Sefaria').map((s) => s.ref));

/** True if the import found no text on Sefaria for this ref, so there's nothing to fetch. */
export function snapshotEmpty(ref: string): boolean {
  return empty.has(ref);
}
