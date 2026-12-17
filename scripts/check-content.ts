// Check content/ashkenaz against docs/content-format.md:
// every leaf in the manifest exists, IDs are unique, and every segment has the fields it needs.
//
//   node scripts/check-content.ts [dir]

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'content/ashkenaz';
const errors: string[] = [];
const ids = new Map<string, string>(); // id -> where it's defined

interface TocEntry {
  title: { he: string; en: string };
  leaf?: string;
  file?: string;
  children?: TocEntry[];
}

function define(id: string, where: string) {
  if (ids.has(id)) errors.push(`duplicate id ${id} (${ids.get(id)} and ${where})`);
  else ids.set(id, where);
}

async function checkLeaf(e: TocEntry) {
  const leaf = JSON.parse(await readFile(join(dir, e.file!), 'utf8'));
  if (leaf.id !== e.leaf) errors.push(`${e.file}: id ${leaf.id}, manifest says ${e.leaf}`);
  define(leaf.id, e.file!);
  if (!leaf.source?.ref) errors.push(`${e.file}: no source.ref`);
  for (const [i, s] of (leaf.segments ?? []).entries()) {
    const at = `${e.file} segment ${i}`;
    if (typeof s.id !== 'string' || !s.id.startsWith(leaf.id + '.')) errors.push(`${at}: id ${s.id} isn't under ${leaf.id}`);
    else define(s.id, e.file!);
    if (!Number.isInteger(s.src)) errors.push(`${at}: no src`);
    for (const lang of ['he', 'en']) if (s[lang] === undefined) errors.push(`${at}: no ${lang}`);
  }
}

async function walk(entries: TocEntry[]) {
  for (const e of entries) {
    if (e.children) await walk(e.children);
    else if (e.file && e.leaf) await checkLeaf(e);
    else errors.push(`manifest entry "${e.title.en}" has neither children nor a leaf`);
  }
}

const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
await walk(manifest.toc);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${ids.size} ids`);
