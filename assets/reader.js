"use strict";

const home = "README.md";
const libraryURL = new URL(".", window.location.href);
const fenceGrammar = {
  sv: "verilog", systemverilog: "verilog", verilog: "verilog", vhdl: "vhdl", vhd: "vhdl"
};
const files = new Map();
const sections = [];
const cache = new Map();
const ui = {
  library: document.querySelector("#library"),
  navigation: document.querySelector("#navigation"),
  filter: document.querySelector("#find"),
  menu: document.querySelector(".menu-toggle"),
  content: document.querySelector("#content"),
  notes: document.querySelector("#notes-pane"),
  location: document.querySelector("#location"),
  article: document.querySelector("#document"),
  outline: document.querySelector("#outline"),
  tabs: document.querySelector("#languages"),
  original: document.querySelector("#toggle-textbook"),
  copy: document.querySelector("#copy"),
  status: document.querySelector("#status")
};

let readerText;
let siteTitle;
let selectedPath;
let revision = 0;
let currentSource = "";
let openBeforeFilter;
let readingAnchor = "";
let lastReadingScroll;
let pendingReadingScroll;
const narrowLibrary = window.matchMedia("(max-width: 45rem)");

function element(tag, label, className) {
  const node = document.createElement(tag);
  if (label != null) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function route(path, anchor) {
  return anchor ? `#${path}#${encodeURIComponent(anchor)}` : `#${path}`;
}

function readRoute() {
  const [path, anchor] = window.location.hash.slice(1).split("#");
  try {
    const decoded = decodeURIComponent(path || home);
    return {
      path: decoded === "start" ? home : chapterPaths.get(decoded) ?? decoded,
      anchor: decodeURIComponent(anchor || "")
    };
  } catch {
    return { path: "", anchor: "" };
  }
}

const chapterPaths = new Map();
const contentPath = /^(?:README\.md|LICENSE|Makefile|scripts\/render-index\.mjs|(?:ch\d{2}_[\w-]+|app[A-Z]_[\w-]+|docs|review)(?:\/[\w-]+)*\/[\w.-]+\.(?:md|sv|vhd|py|txt))$/;
const guideDirectory = /^(?:ch\d{2}_[\w-]+|app[A-Z]_[\w-]+)(?:\/[\w-]+)*$/;
const grammars = { sv: "verilog", vhd: "vhdl" };

function languageFor(path) {
  if (path.endsWith(".md")) return undefined;
  const extension = path === "LICENSE" ? "license" : path.split(".").at(-1);
  return { label: readerText.languages[extension] ?? readerText.languages.txt, grammar: grammars[extension] };
}

function registerFiles(catalog) {
  siteTitle = catalog.title;
  const resources = catalog.resources.map(({ path, title }) => ({
    path, label: title, group: catalog.start.title, language: languageFor(path)
  }));
  for (const entry of resources) files.set(entry.path, entry);
  sections.push({ title: catalog.start.title, entries: resources, open: true });

  for (const group of catalog.groups) {
    const path = group.path + "/README.md";
    const chapter = { path, label: group.title, group: group.title };
    chapterPaths.set(group.path, path);
    files.set(path, chapter);
    const entries = [chapter];
    for (const example of group.examples) {
      const guide = example.path + "/README.md";
      const related = [
        { path: guide, label: readerText.guide },
        ...example.sources.map(({ path, title }) => ({ path, label: title }))
      ];
      const entry = {
        path: guide, label: example.title, group: group.title, related, guide,
        search: example.description
      };
      files.set(guide, entry);
      entries.push(entry);
      for (const source of related.slice(1)) {
        if (files.has(source.path) && !source.path.startsWith(example.path + "/")) continue;
        files.set(source.path, {
          ...source, guide, related, group: group.title, language: languageFor(source.path)
        });
      }
    }
    sections.push({ title: group.title, entries, open: false });
  }
}

function readablePath(path) {
  if (!path || path === "index.html") return home;
  if (contentPath.test(path)) return path;
  const directory = path.replace(/\/$/, "");
  if (guideDirectory.test(directory)) {
    const guide = directory + "/README.md";
    const example = directory.replace(/\/(?:sv|vhdl|python)$/, "") + "/README.md";
    return files.has(guide) ? guide : example;
  }
  return undefined;
}

function entryFor(path) {
  if (files.has(path)) return files.get(path);
  if (!contentPath.test(path)) return undefined;
  const chapter = files.get(chapterPaths.get(path.split("/")[0]));
  return {
    path, label: path.split("/").at(-1), group: chapter?.label ?? readerText.repositoryFiles,
    language: languageFor(path)
  };
}

function fileIsSelected(entry, path) {
  return entry.path === path || files.get(path)?.guide === entry.path;
}

function drawLibrary(path) {
  const query = ui.filter.value.trim().toLowerCase();
  const current = new Map([...ui.navigation.querySelectorAll("details")].map(node => [node.dataset.group, node.open]));
  if (query && !openBeforeFilter) openBeforeFilter = current;
  const remembered = !query && openBeforeFilter ? openBeforeFilter : current;
  const fragment = document.createDocumentFragment();

  for (const section of sections) {
    const matches = section.entries.filter(entry => {
      const paths = entry.related?.map(member => member.path).join(" ") ?? entry.path;
      return `${entry.label} ${entry.search ?? ""} ${paths}`.toLowerCase().includes(query);
    });
    if (!matches.length) continue;

    const details = element("details");
    details.dataset.group = section.title;
    const hasActiveFile = matches.some(entry => fileIsSelected(entry, path));
    details.open = Boolean(query) || hasActiveFile || (remembered.get(section.title) ?? section.open);
    details.append(element("summary", section.title));
    const list = element("ul");
    for (const entry of matches) {
      const item = element("li");
      const link = element("a", entry.label);
      const active = fileIsSelected(entry, path);
      link.href = route(entry.path);
      if (active) link.setAttribute("aria-current", "page");
      item.append(link);
      list.append(item);
    }
    details.append(list);
    fragment.append(details);
  }
  if (!fragment.childElementCount) fragment.append(element("p", readerText.noResults));
  ui.navigation.replaceChildren(fragment);
  if (!query) openBeforeFilter = undefined;
}

async function loadText(path) {
  if (!cache.has(path)) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    let source;
    try {
      source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      // The cache-policy guide in older checkouts uses Windows-1252.
      source = new TextDecoder("windows-1252").decode(bytes);
    }
    cache.set(path, source);
  }
  return cache.get(path);
}

const markdown = new marked.Marked({
  gfm: true,
  extensions: [{
    // The example index uses empty named anchors to link to topic rows.
    name: "topicAnchor",
    level: "inline",
    start(text) {
      const offset = text.indexOf('<a id="');
      if (offset !== -1) return offset;
    },
    tokenizer(text) {
      const match = /^<a id="([a-z0-9-]+)"><\/a>/i.exec(text);
      if (match) return { type: "topicAnchor", raw: match[0], id: match[1] };
    },
    renderer({ id }) {
      return `<a id="${id}"></a>`;
    }
  }],
  renderer: {
    html({ text }) {
      return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    }
  }
});

function highlight(code, grammar) {
  if (!grammar || !Prism.languages[grammar]) return;
  code.className = `language-${grammar}`;
  Prism.highlightElement(code);
}

function slug(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "").replace(/\s/g, "-");
}

function withinLibrary(url) {
  return url.origin === libraryURL.origin && url.pathname.startsWith(libraryURL.pathname);
}

function rewriteLinks(fragment, path) {
  const base = new URL(path, libraryURL);
  for (const link of fragment.querySelectorAll("a[href]")) {
    const href = link.getAttribute("href");
    let target;
    try {
      target = new URL(href, base);
    } catch {
      link.removeAttribute("href");
      continue;
    }
    if (target.protocol === "mailto:") continue;
    if (target.protocol !== "http:" && target.protocol !== "https:") {
      link.removeAttribute("href");
      continue;
    }
    if (withinLibrary(target)) {
      const targetPath = readablePath(target.pathname.slice(libraryURL.pathname.length));
      if (targetPath) {
        try {
          link.href = route(targetPath, decodeURIComponent(target.hash.slice(1)));
        } catch {
          link.href = route(targetPath);
        }
        continue;
      }
    }
    link.href = target.href;
  }
  for (const image of fragment.querySelectorAll("img")) {
    let target;
    try {
      target = new URL(image.getAttribute("src"), base);
    } catch {
      image.replaceWith(document.createTextNode(image.alt));
      continue;
    }
    if (withinLibrary(target) && ["http:", "https:"].includes(target.protocol)) {
      image.src = target.href;
      image.loading = "lazy";
    } else {
      image.replaceWith(document.createTextNode(image.alt));
    }
  }
}

function renderMarkdown(source, path) {
  const template = element("template");
  template.innerHTML = markdown.parse(source);
  const fragment = template.content;
  const ids = new Set([...fragment.querySelectorAll("[id]")].map(node => node.id));
  const outline = element("ul");
  for (const heading of fragment.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const label = heading.textContent;
    const base = slug(label) || "section";
    let id = base;
    for (let count = 1; ids.has(id); count += 1) id = `${base}-${count}`;
    ids.add(id);
    heading.id = id;
    if (!["H2", "H3"].includes(heading.tagName)) continue;
    const item = element("li", null, heading.tagName === "H3" ? "subheading" : "");
    const link = element("a", label);
    link.href = route(path, id);
    item.append(link);
    outline.append(item);
  }
  for (const table of fragment.querySelectorAll("table")) {
    const wrapper = element("div", null, "table-wrap");
    wrapper.tabIndex = 0;
    wrapper.setAttribute("role", "region");
    wrapper.setAttribute("aria-label", readerText.table);
    table.replaceWith(wrapper);
    wrapper.append(table);
  }
  for (const code of fragment.querySelectorAll("pre > code")) {
    const language = code.className.replace(/^language-/, "").toLowerCase();
    if (Object.hasOwn(fenceGrammar, language)) highlight(code, fenceGrammar[language]);
    code.parentElement.tabIndex = 0;
  }
  rewriteLinks(fragment, path);
  ui.article.replaceChildren(fragment);
  ui.outline.replaceChildren(element("p", readerText.outline), outline);
  ui.outline.hidden = !outline.childElementCount;
}

function renderCode(source, entry) {
  const title = element("h1", entry.path.split("/").at(-1));
  const pre = element("pre", null, "code-file");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", readerText.sourceCode.replace("{language}", entry.language.label));
  const lineCount = source.replace(/\r?\n$/, "").split("\n").length;
  const gutter = element("span", Array.from({ length: lineCount }, (_, index) => index + 1).join("\n"), "line-numbers");
  gutter.setAttribute("aria-hidden", "true");
  const code = element("code", source);
  highlight(code, entry.language.grammar);
  pre.append(gutter, code);
  ui.article.replaceChildren(title, pre);
}

function readingLine() {
  return document.querySelector(".topbar").getBoundingClientRect().bottom + 24;
}

function splitViewOpen() {
  return ui.original.getAttribute("aria-expanded") === "true";
}

function readingScroller() {
  return splitViewOpen() ? ui.notes : document.scrollingElement;
}

function sectionElement(anchor) {
  return [...ui.article.querySelectorAll("[id]")].find(node => node.id === anchor);
}

function scrollToAnchor(anchor) {
  if (!anchor) {
    readingScroller().scrollTop = 0;
    return;
  }
  const target = sectionElement(anchor);
  if (target) readingScroller().scrollTop += target.getBoundingClientRect().top - readingLine() + 8;
}

function showReadingSection(anchor) {
  scrollToAnchor(anchor);
  lastReadingScroll = readingScroller().scrollTop;
  readingAnchor = anchor;
  textbook.follow(selectedPath, readingAnchor, files.get(selectedPath)?.guide);
}

function followReadingScroll() {
  const position = readingScroller().scrollTop;
  if (!selectedPath || position === lastReadingScroll) return;
  lastReadingScroll = position;
  const line = readingLine();
  let anchor = "";
  for (const heading of ui.article.querySelectorAll(":is(h1, h2, h3, h4, h5, h6)[id]")) {
    if (heading.getBoundingClientRect().top > line) break;
    anchor = heading.id;
  }
  if (anchor === readingAnchor) return;
  readingAnchor = anchor;
  textbook.follow(selectedPath, anchor, files.get(selectedPath)?.guide);
}

function scheduleReadingScroll() {
  if (pendingReadingScroll) return;
  pendingReadingScroll = requestAnimationFrame(() => {
    pendingReadingScroll = undefined;
    followReadingScroll();
  });
}
window.addEventListener("scroll", scheduleReadingScroll, { passive: true });
ui.notes.addEventListener("scroll", scheduleReadingScroll, { passive: true });

function preserveReadingPosition(changeLayout) {
  followReadingScroll();
  const target = sectionElement(readingAnchor) ?? ui.article;
  const top = target.getBoundingClientRect().top;
  const atStart = readingScroller().scrollTop === 0;
  changeLayout();
  const scroller = readingScroller();
  scroller.scrollTop = atStart ? 0 : scroller.scrollTop + target.getBoundingClientRect().top - top;
  lastReadingScroll = scroller.scrollTop;
}

ui.original.addEventListener("click", () => {
  preserveReadingPosition(() => {
    const open = !splitViewOpen();
    if (narrowLibrary.matches) setMenu(false);
    textbook.setVisible(open);
    if (open) ui.notes.tabIndex = 0;
    else ui.notes.removeAttribute("tabindex");
  });
});

function setMenu(open) {
  ui.library.hidden = !open;
  ui.menu.setAttribute("aria-expanded", String(open));
}

function resetDocument() {
  ui.article.replaceChildren();
  ui.article.classList.remove("code-document");
  ui.article.removeAttribute("aria-busy");
  ui.outline.hidden = true;
  ui.tabs.hidden = true;
  ui.copy.hidden = true;
  ui.copy.textContent = readerText.copy;
  currentSource = "";
}

async function showRoute() {
  const { path, anchor } = readRoute();
  if (selectedPath === path) {
    showReadingSection(anchor);
    return;
  }

  const request = ++revision;
  const entry = entryFor(path);
  selectedPath = undefined;
  textbook.follow();
  resetDocument();
  drawLibrary(path);
  if (!entry) {
    ui.location.textContent = readerText.library;
    document.title = `${readerText.notFound} · ${siteTitle}`;
    ui.article.append(element("h1", readerText.notFound));
    ui.status.textContent = readerText.chooseFile;
    scrollToAnchor("");
    return;
  }

  ui.location.textContent = `${entry.group} / ${entry.label}`;
  ui.status.textContent = readerText.loading;
  ui.article.setAttribute("aria-busy", "true");
  try {
    const source = await loadText(path);
    if (request !== revision) return;
    ui.status.textContent = "";
    selectedPath = path;
    document.title = `${entry.label} · ${siteTitle}`;

    if (entry.related) {
      ui.tabs.replaceChildren(...entry.related.map(member => {
        const link = element("a", member.label);
        link.href = route(member.path);
        if (member.path === path) link.setAttribute("aria-current", "page");
        return link;
      }));
      ui.tabs.hidden = false;
    }

    if (entry.language) {
      currentSource = source;
      ui.article.classList.add("code-document");
      ui.copy.hidden = false;
      renderCode(source, entry);
    } else {
      renderMarkdown(source, path);
    }
    showReadingSection(anchor);
  } catch {
    if (request !== revision) return;
    selectedPath = undefined;
    textbook.follow();
    resetDocument();
    ui.status.textContent = readerText.fileError;
  } finally {
    if (request === revision) ui.article.removeAttribute("aria-busy");
  }
}

ui.menu.addEventListener("click", () => {
  const open = ui.library.hidden;
  preserveReadingPosition(() => setMenu(open));
  if (open) ui.filter.focus({ preventScroll: true });
});
ui.library.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    preserveReadingPosition(() => setMenu(false));
    ui.menu.focus({ preventScroll: true });
  }
});
ui.navigation.addEventListener("click", event => {
  if (!event.target.closest("a") || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (narrowLibrary.matches) setMenu(false);
  ui.content.focus({ preventScroll: true });
});
ui.filter.addEventListener("input", () => drawLibrary(readRoute().path));
document.querySelector(".skip-link").addEventListener("click", event => {
  event.preventDefault();
  ui.content.focus();
});
ui.copy.addEventListener("click", async () => {
  const path = selectedPath;
  try {
    await navigator.clipboard.writeText(currentSource);
    if (path === selectedPath) {
      ui.copy.textContent = readerText.copied;
      ui.status.textContent = readerText.copySuccess;
    }
  } catch {
    if (path === selectedPath) ui.status.textContent = readerText.copyError;
  }
});

function showLibraryError(message) {
  ui.status.textContent = message;
  document.querySelector("#reader-fallback").hidden = false;
}

async function start() {
  const workspace = document.querySelector(".workspace");
  if (window.location.protocol === "file:") {
    showLibraryError(workspace.dataset.fileMessage);
    return;
  }
  try {
    const [library, labels] = await Promise.all([
      loadText("data/index.json"),
      loadText("data/reader-ui.json")
    ]);
    readerText = JSON.parse(labels);
    registerFiles(JSON.parse(library));
    ui.menu.querySelector(".show-label").textContent = readerText.showBrowse;
    ui.menu.querySelector(".hide-label").textContent = readerText.hideBrowse;
    setMenu(!narrowLibrary.matches);
    ui.menu.hidden = false;
    narrowLibrary.addEventListener("change", event => preserveReadingPosition(() => setMenu(!event.matches)));
    textbook.init();
    window.addEventListener("hashchange", showRoute);
    await showRoute();
  } catch {
    showLibraryError(workspace.dataset.loadMessage);
  }
}

start();
