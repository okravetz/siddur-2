import '@fontsource/frank-ruhl-libre/hebrew-400.css';
import '@fontsource/frank-ruhl-libre/hebrew-700.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { getIndex, getText, refFor, resolvePath, type SchemaNode } from './sefaria';

registerSW({ immediate: true });

// ---------- settings ----------

type Lang = 'he' | 'en' | 'both';
type Theme = 'auto' | 'light' | 'dark';
interface Settings {
  lang: Lang;
  fontScale: number;
  theme: Theme;
}

const SETTINGS_KEY = 'siddur.settings';
const settings: Settings = {
  lang: 'he',
  fontScale: 1,
  theme: 'auto',
  ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}'),
};

function applySettings() {
  const root = document.documentElement;
  root.dataset.lang = settings.lang;
  root.dataset.theme = settings.theme;
  root.style.setProperty('--font-scale', String(settings.fontScale));
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}
applySettings();

// ---------- siddurim on offer ----------

const BOOKS = [
  { title: 'Siddur Ashkenaz', he: 'סידור אשכנז', note: 'Metsudah (1981)' },
  { title: 'Siddur Sefard', he: 'סידור ספרד', note: 'Nusach Sefard' },
  { title: 'Siddur Edot HaMizrach', he: 'סידור עדות המזרח', note: 'Edot HaMizrach' },
];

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

/** Sefaria text is HTML. Keep the presentational tags, drop everything else. */
const ALLOWED = new Set(['B', 'STRONG', 'I', 'EM', 'SMALL', 'BIG', 'BR', 'SPAN', 'SUP', 'SUB', 'U']);
function sanitize(html: string): DocumentFragment {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walk = (node: Node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        if (el.classList.contains('footnote') || el.classList.contains('footnote-marker')) {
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

function setCrumbs(chain: SchemaNode[], path: string[]) {
  crumbsEl.replaceChildren();
  chain.forEach((n, i) => {
    if (i > 0) crumbsEl.append(h('span', { class: 'sep' }, '‹'));
    const last = i === chain.length - 1;
    const label = n.heTitle || n.title;
    crumbsEl.append(last ? h('span', {}, label) : h('a', { href: hashFor('browse', path.slice(0, i + 1)) }, label));
  });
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

function homeView() {
  crumbsEl.replaceChildren(h('span', {}, 'סידור'));
  document.title = 'Siddur';
  const last = localStorage.getItem('siddur.lastRead');
  const list = h('ul', { class: 'nav-list' });
  for (const b of BOOKS) {
    list.append(
      h('li', {}, h('a', { href: hashFor('browse', [b.title]) }, h('span', { class: 'he' }, b.he), h('span', { class: 'en' }, b.title), h('span', { class: 'note' }, b.note))),
    );
  }
  const parts: Node[] = [];
  if (last) {
    const path = JSON.parse(last) as string[];
    parts.push(h('a', { class: 'resume', href: hashFor('read', path) }, 'Continue: ', h('span', {}, path.slice(1).join(' › '))));
  }
  parts.push(list);
  app.replaceChildren(...parts);
}

async function browseView(path: string[]) {
  app.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
  let root: SchemaNode;
  try {
    root = await getIndex(path[0]);
  } catch (e) {
    return showError(`Couldn't load the table of contents. ${(e as Error).message}`, () => browseView(path));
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
    const row = h('li', {});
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
          { href: hashFor('read', path) + '?at=' + encodeURIComponent(child.title) },
          h('span', { class: 'he' }, child.heTitle),
          h('span', { class: 'en' }, child.title),
        ),
      );
    }
    list.append(row);
  }
  app.replaceChildren(list);
}

interface Leaf {
  chain: SchemaNode[];
  depth: number; // depth below the node being read
}

function collectLeaves(chain: SchemaNode[], depth = 0, out: Leaf[] = []): Leaf[] {
  const node = chain[chain.length - 1];
  if (!node.nodes) out.push({ chain, depth });
  else for (const c of node.nodes) collectLeaves([...chain, c], depth + 1, out);
  return out;
}

let readerObserver: IntersectionObserver | null = null;

async function readView(path: string[], at?: string) {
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
  localStorage.setItem('siddur.lastRead', JSON.stringify(path));

  const leaves = collectLeaves(chain);
  const article = h('article', { class: 'reader' });
  let lastHeadings: SchemaNode[] = [];
  let target: HTMLElement | null = null;

  for (const leaf of leaves) {
    // Emit a heading for each intermediate group we enter (e.g. "Korbanot").
    const groups = leaf.chain.slice(chain.length, -1);
    let diverged = false;
    groups.forEach((g, i) => {
      if (diverged || lastHeadings[i] !== g) {
        diverged = true;
        article.append(
          h('h2', { class: `group level-${i}` }, h('span', { class: 'he' }, g.heTitle), h('span', { class: 'en' }, g.title)),
        );
      }
    });
    lastHeadings = groups;

    const leafNode = leaf.chain[leaf.chain.length - 1];
    const section = h('section', { class: 'leaf', 'data-ref': refFor(leaf.chain) });
    if (leaf.depth > 0) {
      section.append(h('h3', {}, h('span', { class: 'he' }, leafNode.heTitle), h('span', { class: 'en' }, leafNode.title)));
    }
    section.append(h('div', { class: 'body pending' }, h('p', { class: 'loading' }, '…')));
    if (at && leaf.chain[chain.length]?.title === at && !target) target = section;
    article.append(section);
  }

  app.replaceChildren(article);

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

  if (target) {
    // Load the target and everything before it first, so the scroll position holds.
    const sections = [...article.querySelectorAll<HTMLElement>('section.leaf')];
    const idx = sections.indexOf(target);
    await Promise.all(sections.slice(Math.max(0, idx - 2), idx + 1).map(loadLeaf));
    target.scrollIntoView();
  } else {
    window.scrollTo(0, 0);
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
      en.append(sanitize(t.en[i] ?? ''));
      row.append(he, en);
      frag.append(row);
    }
    if (!rows) frag.append(h('p', { class: 'empty' }, 'No text available.'));
    body.replaceChildren(frag);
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

  const bindRadios = (name: 'lang' | 'theme') => {
    dialog.querySelectorAll<HTMLInputElement>(`input[name=${name}]`).forEach((r) => {
      r.checked = r.value === settings[name];
      r.onchange = () => {
        (settings as any)[name] = r.value;
        applySettings();
      };
    });
  };
  bindRadios('lang');
  bindRadios('theme');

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
  const at = new URLSearchParams(query).get('at') ?? undefined;
  if (mode === 'browse' && path.length) browseView(path);
  else if (mode === 'read' && path.length) readView(path, at);
  else homeView();
}

window.addEventListener('hashchange', route);
route();
