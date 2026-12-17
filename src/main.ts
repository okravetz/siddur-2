import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { getIndex, getText, refFor, resolvePath, type SchemaNode, type Source } from './sefaria';
import { HOME, isLearningOnly, type HomeGroup } from './weekday';
import { DEFAULT_FONT, FONTS, fontStack } from './fonts';

registerSW({ immediate: true });

// ---------- settings ----------

type Lang = 'he' | 'en' | 'both';
type Theme = 'auto' | 'light' | 'dark';
type Region = 'diaspora' | 'israel';
interface Settings {
  nusach: string; // a Sefaria book title from BOOKS
  region: Region;
  lang: Lang;
  fontScale: number;
  /** Hebrew font id from FONTS. */
  font: string;
  theme: Theme;
  /** Show Shabbat & Yom Tov-only sections, for learning. */
  showLearning: boolean;
  /** Show instruction (rubric) segments. */
  showInstructions: boolean;
  /** Show footnote markers. */
  showNotes: boolean;
}

// ---------- siddurim on offer ----------

const BOOKS = [
  { title: 'Siddur Ashkenaz', he: 'אשכנז', en: 'Ashkenaz' },
  { title: 'Siddur Sefard', he: 'ספרד', en: 'Sefard' },
  { title: 'Siddur Edot HaMizrach', he: 'עדות המזרח', en: 'Edot HaMizrach' },
];

const SETTINGS_KEY = 'siddur.settings';
const settings: Settings = {
  nusach: BOOKS[0].title,
  region: 'diaspora',
  lang: 'he',
  fontScale: 1,
  font: DEFAULT_FONT,
  theme: 'auto',
  showLearning: false,
  showInstructions: true,
  showNotes: true,
  ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'),
};
if (!BOOKS.some((b) => b.title === settings.nusach)) settings.nusach = BOOKS[0].title;
if (!FONTS.some((f) => f.id === settings.font)) settings.font = DEFAULT_FONT;

function applySettings() {
  const root = document.documentElement;
  root.dataset.lang = settings.lang;
  root.dataset.theme = settings.theme;
  root.dataset.instructions = settings.showInstructions ? 'show' : 'hide';
  root.dataset.notes = settings.showNotes ? 'show' : 'hide';
  root.style.setProperty('--font-scale', String(settings.fontScale));
  root.style.setProperty('--he-font', fontStack(settings.font));
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
applySettings();

// ---------- helpers ----------

const app = document.getElementById('app')!;
const crumbsEl = document.getElementById('crumbs')!;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

const hashFor = (mode: 'browse' | 'read', path: string[]) =>
  '#/' + mode + '/' + path.map(encodeURIComponent).join('/');

/**
 * Sefaria text is HTML. Keep the presentational tags, drop everything else.
 * Footnotes (`<sup class="footnote-marker">` + `<i class="footnote">`) become
 * tap-to-show markers; their text is pushed onto `notes` when given, else dropped.
 */
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'SMALL', 'BIG', 'BR', 'SPAN', 'SUP', 'SUB', 'U']);
function sanitize(html: string, notes?: DocumentFragment[]): DocumentFragment {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        if (el.classList.contains('footnote-marker')) {
          if (notes) el.replaceWith(noteMarker(String(notes.length + 1)));
          else el.remove();
          continue;
        }
        if (el.classList.contains('footnote')) {
          if (notes) notes.push(sanitize(el.innerHTML));
          el.remove();
          continue;
        }
        walk(el);
        if (!ALLOWED.has(el.tagName)) {
          el.replaceWith(...el.childNodes);
        } else {
          for (const a of [...el.attributes]) el.removeAttribute(a.name);
        }
      } else if (child.nodeType !== Node.TEXT_NODE) {
        child.remove();
      }
    }
  };
  walk(tpl.content);
  return tpl.content;
}

const noteMarker = (label: string, cls = '') =>
  h('button', { type: 'button', class: `fn-mark ${cls}`.trim(), 'aria-expanded': 'false', 'aria-label': `Note ${label}` }, label);

/**
 * An instruction: a Hebrew segment that is all small print (e.g. "ואומר החזן חצי קדיש:").
 * Some optional prayers (נחם, עננו, מודים דרבנן) are also printed small, but they are
 * vocalized throughout, while notes at most quote a vocalized word or two ("אם שכח לומר טַל
 * וּמָטָר…"): so a segment with at least half its words vocalized stays. Lines ending in ":"
 * introduce the text after them ("בקיץ:", "קהל וחזן:", "בראש חדש ובחול המועד אומרים זה:"):
 * they say when or by whom it is said, so they stay too.
 */
function isInstruction(he: HTMLElement): boolean {
  if (!he.querySelector('small')) return false;
  const allSmall = [...he.childNodes].every(
    (n) => (n as Element).tagName === 'SMALL' || (n as Element).tagName === 'BR' || !/[\p{L}\p{N}]/u.test(n.textContent ?? ''),
  );
  const text = he.textContent ?? '';
  const words = text.split(/\s+/).filter((w) => /[\u05D0-\u05EA]/.test(w));
  const vocalized = words.filter((w) => /[\u05B0-\u05BC\u05C1\u05C2\u05C7]/.test(w)).length;
  const mostlyVocalized = words.length > 0 && vocalized / words.length >= 0.5;
  const introducesNext = /:\s*\)?\s*$/.test(text);
  return allSmall && !mostlyVocalized && !introducesNext;
}

function setCrumbs(chain: SchemaNode[], path: string[]) {
  crumbsEl.replaceChildren();
  chain.forEach((n, i) => {
    if (i > 0) crumbsEl.append(h('span', { class: 'sep' }, '‹'));
    const last = i === chain.length - 1;
    const label = n.heTitle || n.title;
    const href = i === 0 && path[0] === settings.nusach ? '#/' : hashFor('browse', path.slice(0, i + 1));
    crumbsEl.append(last ? h('span', {}, label) : h('a', { href }, label));
  });
  // The bar scrolls when the trail is long: show its end (the current page), which in RTL is the far left.
  // Wait a frame: the top bar's buttons may still change width after this.
  requestAnimationFrame(() => (crumbsEl.scrollLeft = -crumbsEl.scrollWidth));
}

function showError(msg: string, retry?: () => void) {
  const box = h('div', { class: 'error' }, h('p', {}, msg));
  if (retry) {
    const b = h('button', {}, 'Try again');
    b.onclick = retry;
    box.append(b);
  }
  app.replaceChildren(box);
}

// ---------- views ----------

/** Home: the chosen nusach's weekday prayers, with a link back to where you left off. */
function homeView() {
  const book = settings.nusach;
  const parts: Node[] = [];
  const last = getLastRead();
  if (last && last.path[0] === book && last.path.length > 1) {
    const where = [...last.path.slice(1), ...(last.at ?? [])].join(' › ');
    parts.push(h('a', { class: 'resume', href: readHref(last.path, last.at) }, 'Continue: ', h('span', {}, where)));
  }
  const groups = HOME[book];
  if (!groups) return browseView([book], parts);
  return curatedHome(book, groups, parts);
}

async function curatedHome(book: string, groups: HomeGroup[], before: Node[]) {
  app.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
  let root: SchemaNode;
  try {
    root = await getIndex(book);
  } catch (e) {
    return showError(`Couldn't load the table of contents. ${(e as Error).message}`, () => curatedHome(book, groups, before));
  }
  setCrumbs([root], [book]);
  document.title = 'Siddur';

  const out: Node[] = [...before];
  for (const g of groups) {
    if (g.learningOnly && !settings.showLearning) continue;
    const list = h('ul', { class: 'nav-list' });
    for (const item of g.items) {
      const chain = resolvePath(root, item.path);
      if (!chain) {
        console.warn('Home item not found in Sefaria index:', item.path.join(' / '));
        continue;
      }
      const node = chain[chain.length - 1];
      const path = [book, ...item.path];
      const open = item.open ?? 'read';
      const row = h(
        'li',
        {},
        h('a', { href: hashFor(open, path) }, h('span', { class: 'he' }, item.he ?? node.heTitle), h('span', { class: 'en' }, item.en ?? node.title)),
      );
      if (open === 'read' && node.nodes) {
        row.append(h('a', { class: 'read-all', href: hashFor('browse', path), title: 'Show the sections' }, 'Contents'));
      }
      list.append(row);
    }
    out.push(h('h2', { class: 'home-group' }, h('span', { class: 'he' }, g.he), h('span', { class: 'en' }, g.en)), list);
  }
  out.push(h('a', { class: 'all-sections', href: hashFor('browse', [book]) }, 'All sections'));
  app.replaceChildren(...out);
}

async function browseView(path: string[], before: Node[] = []) {
  app.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
  let root: SchemaNode;
  try {
    root = await getIndex(path[0]);
  } catch (e) {
    return showError(`Couldn't load the table of contents. ${(e as Error).message}`, () => browseView(path, before));
  }
  const chain = resolvePath(root, path.slice(1));
  if (!chain) return showError('That section was not found.');
  const node = chain[chain.length - 1];
  if (!node.nodes) return void (location.hash = hashFor('read', path));
  setCrumbs(chain, path);
  document.title = node.title;

  const list = h('ul', { class: 'nav-list' });
  for (const child of node.nodes) {
    const childPath = [...path, child.title];
    const learning = isLearningOnly(childPath);
    if (learning && !settings.showLearning) continue;
    const row = h('li', learning ? { class: 'learning' } : {});
    if (child.nodes) {
      row.append(
        h('a', { href: hashFor('browse', childPath) }, h('span', { class: 'he' }, child.heTitle), h('span', { class: 'en' }, child.title)),
        h('a', { class: 'read-all', href: hashFor('read', childPath), title: 'Read the whole section' }, 'Read'),
      );
    } else {
      // A leaf: open the parent's reader scrolled to it, so you can keep reading.
      row.append(
        h(
          'a',
          { href: readHref(path, [child.title]) },
          h('span', { class: 'he' }, child.heTitle),
          h('span', { class: 'en' }, child.title),
        ),
      );
    }
    list.append(row);
  }
  app.replaceChildren(...before, list);
}

interface Leaf {
  chain: SchemaNode[];
  depth: number; // depth below the node being read
}

function collectLeaves(chain: SchemaNode[], depth = 0, out: Leaf[] = []): Leaf[] {
  const node = chain[chain.length - 1];
  // Skip Shabbat/Yom Tov-only parts when reading a larger section, unless asked for.
  if (depth > 0 && !settings.showLearning && isLearningOnly(chain.map((n) => n.title))) return out;
  if (!node.nodes) out.push({ chain, depth });
  else for (const c of node.nodes) collectLeaves([...chain, c], depth + 1, out);
  return out;
}

// ---------- reader ----------

/** Where you were reading: the section opened, and the heading you'd reached inside it. */
interface LastRead {
  path: string[];
  at?: string[]; // titles from the opened section down to a heading inside it
}
const LAST_READ_KEY = 'siddur.lastRead';

function getLastRead(): LastRead | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_READ_KEY) ?? 'null');
    if (Array.isArray(v)) return { path: v }; // older format: just the path
    return v?.path ? v : null;
  } catch {
    return null;
  }
}

function readHref(path: string[], at?: string[]) {
  return hashFor('read', path) + (at?.length ? '?at=' + at.map(encodeURIComponent).join('/') : '');
}

/** One heading in the open reader, for the jump menu and for remembering your place. */
interface TocEntry {
  el: HTMLElement; // the heading (group) or the section (prayer)
  sub: string[]; // titles from the opened section down to this heading
  level: number; // indentation in the jump menu
  he: string;
  en: string;
}

interface ReaderState {
  path: string[];
  toc: TocEntry[];
}
let reader: ReaderState | null = null;
let readerObserver: IntersectionObserver | null = null;

const tocBtn = document.getElementById('toc-btn') as HTMLButtonElement;

async function readView(path: string[], at?: string[]) {
  app.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
  let root: SchemaNode;
  try {
    root = await getIndex(path[0]);
  } catch (e) {
    return showError(`Couldn't load the table of contents. ${(e as Error).message}`, () => readView(path, at));
  }
  const chain = resolvePath(root, path.slice(1));
  if (!chain) return showError('That section was not found.');
  const node = chain[chain.length - 1];
  setCrumbs(chain, path);
  document.title = node.title;

  const leaves = collectLeaves(chain);
  const article = h('article', { class: 'reader' });
  const toc: TocEntry[] = [];
  let lastHeadings: SchemaNode[] = [];

  for (const leaf of leaves) {
    // Emit a heading for each intermediate group we enter (e.g. "Korbanot").
    const groups = leaf.chain.slice(chain.length, -1);
    let diverged = false;
    groups.forEach((g, i) => {
      if (diverged || lastHeadings[i] !== g) {
        diverged = true;
        const el = h('h2', { class: `group level-${i}` }, h('span', { class: 'he' }, g.heTitle), h('span', { class: 'en' }, g.title));
        article.append(el);
        toc.push({ el, sub: groups.slice(0, i + 1).map((n) => n.title), level: i, he: g.heTitle, en: g.title });
      }
    });
    lastHeadings = groups;

    const leafNode = leaf.chain[leaf.chain.length - 1];
    const section = h('section', { class: 'leaf', 'data-ref': refFor(leaf.chain) });
    if (leaf.depth > 0) {
      section.append(h('h3', {}, h('span', { class: 'he' }, leafNode.heTitle), h('span', { class: 'en' }, leafNode.title)));
      toc.push({
        el: section,
        sub: leaf.chain.slice(chain.length).map((n) => n.title),
        level: groups.length,
        he: leafNode.heTitle,
        en: leafNode.title,
      });
    }
    section.append(h('div', { class: 'body pending' }, h('p', { class: 'loading' }, '…')));
    article.append(section);
  }

  article.append(sourcesBox());
  app.replaceChildren(article);
  reader = { path, toc };
  tocBtn.hidden = toc.length < 2;

  readerObserver?.disconnect();
  readerObserver = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        readerObserver!.unobserve(e.target);
        loadLeaf(e.target as HTMLElement);
      }
    },
    { rootMargin: '1500px 0px' },
  );
  article.querySelectorAll<HTMLElement>('section.leaf').forEach((s) => readerObserver!.observe(s));

  // Open at the requested heading: an exact match, or the deepest heading on the way to it.
  let target: TocEntry | undefined;
  if (at?.length) {
    for (let n = at.length; n > 0 && !target; n--) {
      target = toc.find((e) => e.sub.length === n && e.sub.every((t, i) => t === at[i]));
    }
  }
  if (target) await jumpTo(target);
  else window.scrollTo(0, 0);
  saveReadingPosition(true);
}

/** Scroll to a heading. Text above it loads later; loadLeaf keeps the view steady when it does. */
async function jumpTo(entry: TocEntry) {
  const section = entry.el.matches('section.leaf') ? entry.el : (entry.el.nextElementSibling as HTMLElement | null);
  if (section?.matches('section.leaf')) await loadLeaf(section);
  entry.el.scrollIntoView();
}

/** The last heading at or above the top of the screen. */
function currentTocEntry(): TocEntry | undefined {
  if (!reader) return;
  const line = (document.querySelector('.topbar') as HTMLElement).offsetHeight + 8;
  let cur: TocEntry | undefined;
  for (const e of reader.toc) {
    if (e.el.getBoundingClientRect().top <= line) cur = e;
    else break;
  }
  return cur;
}

let lastSavedAt = '';
function saveReadingPosition(force = false) {
  if (!reader) return;
  const at = currentTocEntry()?.sub;
  const key = JSON.stringify(at ?? []);
  if (!force && key === lastSavedAt) return;
  lastSavedAt = key;
  const v: LastRead = { path: reader.path, at };
  localStorage.setItem(LAST_READ_KEY, JSON.stringify(v));
}

let scrollQueued = false;
window.addEventListener(
  'scroll',
  () => {
    if (scrollQueued || !reader) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      saveReadingPosition();
    });
  },
  { passive: true },
);

function initTocPanel() {
  const dialog = document.getElementById('toc') as HTMLDialogElement;
  const list = dialog.querySelector<HTMLElement>('.toc-list')!;
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  tocBtn.onclick = () => {
    if (!reader) return;
    const current = currentTocEntry() ?? reader.toc[0];
    list.replaceChildren();
    let currentLi: HTMLElement | null = null;
    for (const entry of reader.toc) {
      const btn = h('button', { type: 'button', class: `toc-item level-${Math.min(entry.level, 3)}` }, h('span', { class: 'he' }, entry.he), h('span', { class: 'en' }, entry.en));
      btn.onclick = () => {
        dialog.close();
        jumpTo(entry);
      };
      const li = h('li', {}, btn);
      if (entry === current) {
        li.classList.add('current');
        btn.setAttribute('aria-current', 'true');
        currentLi = li;
      }
      list.append(li);
    }
    dialog.showModal();
    (currentLi as HTMLElement | null)?.scrollIntoView({ block: 'center' });
  };
}
initTocPanel();

// Note markers open and close their segment's notes.
app.addEventListener('click', (e) => {
  const mark = (e.target as Element).closest<HTMLElement>('.fn-mark');
  const list = mark?.closest('.seg')?.querySelector<HTMLElement>('.notes');
  if (!mark || !list) return;
  list.hidden = !list.hidden;
  mark.closest('.seg')!.querySelectorAll('.fn-mark').forEach((m) => m.setAttribute('aria-expanded', String(!list.hidden)));
});

// ---------- sources (license credits) ----------

let sourcesList: HTMLUListElement | null = null;
const shownSources = new Set<string>();

/** The credits box at the end of a reading: filled in as sections load. */
function sourcesBox(): HTMLElement {
  shownSources.clear();
  sourcesList = h('ul', {});
  return h(
    'aside',
    { class: 'sources', hidden: '' },
    h('h2', {}, 'Sources'),
    sourcesList,
    h('p', { class: 'hint' }, 'Texts from ', h('a', { href: 'https://www.sefaria.org', target: '_blank', rel: 'noopener' }, 'Sefaria'), '.'),
  );
}

function addSources(sources: Source[], bundled: boolean) {
  if (!sourcesList) return;
  for (const src of sources) {
    const key = `${src.versionTitle}|${bundled}`;
    if (!src.versionTitle || shownSources.has(key)) continue;
    shownSources.add(key);
    sourcesList.append(
      h('li', {}, src.versionTitle, ' ', h('span', { class: 'hint' }, `${src.license}${bundled ? '' : ' · loaded live'}`)),
    );
    sourcesList.closest('aside')!.hidden = false;
  }
}

async function loadLeaf(section: HTMLElement) {
  const body = section.querySelector<HTMLElement>('.body')!;
  if (!body.classList.contains('pending')) return;
  body.classList.remove('pending');
  try {
    const t = await getText(section.dataset.ref!);
    const rows = Math.max(t.he.length, t.en.length);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < rows; i++) {
      const row = h('div', { class: 'seg' });
      const he = h('p', { class: 'he', lang: 'he', dir: 'rtl' });
      he.append(sanitize(t.he[i] ?? ''));
      const en = h('p', { class: 'en', lang: 'en', dir: 'ltr' });
      const notes: DocumentFragment[] = [];
      const bundledNotes = t.notes?.[i];
      if (bundledNotes) {
        // Bundled text marks notes with <sup>n</sup> and keeps them separately.
        en.append(sanitize(t.en[i] ?? ''));
        en.querySelectorAll('sup').forEach((sup) => {
          if (/^\d+$/.test(sup.textContent ?? '')) sup.replaceWith(noteMarker(sup.textContent!));
        });
        notes.push(...bundledNotes.map((n) => sanitize(n)));
      } else {
        en.append(sanitize(t.en[i] ?? '', notes));
      }
      row.append(he, en);
      if (isInstruction(he)) row.classList.add('instruction');
      if (notes.length) {
        // Notes are in English only; in Hebrew-only mode one marker at the end opens them all.
        if (he.hasChildNodes()) he.append(' ', noteMarker('*', 'he-mark'));
        const list = h('ol', { class: 'notes', lang: 'en', dir: 'ltr', hidden: '' });
        for (const n of notes) list.append(h('li', {}, n));
        row.append(list);
      }
      frag.append(row);
    }
    if (!rows) frag.append(h('p', { class: 'empty' }, 'No text available.'));
    addSources(t.sources, t.bundled);
    // If this section is above the screen, growing it would push what you're reading down.
    // Compensate, so the view stays put (browsers' own scroll anchoring isn't reliable on iOS).
    const above = section.getBoundingClientRect().top < 0;
    const before = section.offsetHeight;
    body.replaceChildren(frag);
    if (above) window.scrollBy(0, section.offsetHeight - before);
  } catch (e) {
    const b = h('button', {}, 'Retry');
    b.onclick = () => {
      body.classList.add('pending');
      loadLeaf(section);
    };
    body.replaceChildren(h('p', { class: 'error' }, `Couldn't load this section. `, b));
  }
}

// ---------- settings panel ----------

function initSettingsPanel() {
  const dialog = document.getElementById('settings') as HTMLDialogElement;
  document.getElementById('settings-btn')!.onclick = () => dialog.showModal();
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  // Nusach choices come from BOOKS.
  const nusachSet = dialog.querySelector<HTMLElement>('[data-group=nusach]')!;
  for (const b of BOOKS) {
    nusachSet.append(
      h('label', {}, h('input', { type: 'radio', name: 'nusach', value: b.title }), ' ', h('span', { lang: 'he' }, b.he), ' ', h('span', { class: 'hint' }, b.en)),
    );
  }

  // Font choices come from FONTS, each shown in its own face.
  const fontSet = dialog.querySelector<HTMLElement>('[data-group=font]')!;
  for (const f of FONTS) {
    fontSet.append(
      h(
        'label',
        { class: 'font-choice' },
        h('input', { type: 'radio', name: 'font', value: f.id }),
        h('span', { class: 'font-sample', lang: 'he', dir: 'rtl', style: `font-family: ${fontStack(f.id)}` }, 'בָּרוּךְ אַתָּה יְהֹוָה'),
        h('span', { class: 'font-name' }, f.name, ' ', h('span', { class: 'hint' }, f.note)),
      ),
    );
  }

  const bindRadios = (name: 'nusach' | 'region' | 'lang' | 'theme' | 'font', onChange?: () => void) => {
    dialog.querySelectorAll<HTMLInputElement>(`input[name=${name}]`).forEach((r) => {
      r.checked = r.value === settings[name];
      r.onchange = () => {
        (settings as any)[name] = r.value;
        applySettings();
        onChange?.();
      };
    });
  };
  bindRadios('nusach', () => {
    // The home screen shows the chosen nusach: refresh it if that's where we are.
    if (!location.hash || location.hash === '#/') route();
  });
  bindRadios('region');

  const learning = dialog.querySelector<HTMLInputElement>('input[name=showLearning]')!;
  learning.checked = settings.showLearning;
  learning.onchange = () => {
    settings.showLearning = learning.checked;
    applySettings();
    route(); // re-render so sections appear or disappear
  };
  for (const name of ['showInstructions', 'showNotes'] as const) {
    const box = dialog.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
    box.checked = settings[name];
    box.onchange = () => {
      settings[name] = box.checked;
      applySettings();
    };
  }
  bindRadios('lang');
  bindRadios('theme');
  bindRadios('font');

  const size = dialog.querySelector<HTMLInputElement>('input[name=size]')!;
  size.value = String(settings.fontScale);
  size.oninput = () => {
    settings.fontScale = Number(size.value);
    applySettings();
  };
}
initSettingsPanel();

// ---------- router ----------

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, query = ''] = raw.split('?');
  const [mode, ...segs] = pathPart.split('/').filter(Boolean);
  const path = segs.map(decodeURIComponent);
  // `at` is a '/'-separated list of encoded titles; read it raw so a '/' inside a title survives.
  const atRaw = /(?:^|&)at=([^&]*)/.exec(query)?.[1];
  const at = atRaw ? atRaw.split('/').map(decodeURIComponent) : undefined;
  reader = null;
  tocBtn.hidden = true;
  if (mode === 'browse' && path.length) browseView(path);
  else if (mode === 'read' && path.length) readView(path, at);
  else homeView();
}

window.addEventListener('hashchange', route);
route();
