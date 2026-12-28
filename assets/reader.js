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
let pageSections;
let exam;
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
      path: decoded === "start" ? home
        : decoded === "exam-prep" ? "review/quantitative/README.md" : chapterPaths.get(decoded) ?? decoded,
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
      // The open page's sections sit under its own entry.
      if (active && entry.path === path && pageSections) item.append(pageSections);
      list.append(item);
    }
    details.append(list);
    fragment.append(details);
  }
  if (!fragment.childElementCount) fragment.append(element("p", readerText.noResults));
  ui.navigation.replaceChildren(fragment);
  showCurrentInLibrary();
  if (!query) openBeforeFilter = undefined;
}

// Scrolls only the library, so that the open page and its sections can be seen.
function showCurrentInLibrary() {
  const current = ui.navigation.querySelector('a[aria-current="page"]');
  if (!current) return;
  const panel = ui.library.getBoundingClientRect(), item = current.getBoundingClientRect();
  if (item.top < panel.top || item.bottom > panel.top + panel.height / 2) {
    ui.library.scrollTop += item.top - panel.top - panel.height / 4;
  }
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

// The chapter's worked problem from the exam-prep data, at the end of its guide.
function examPractice(path) {
  const [folder, file, ...rest] = path.split("/");
  const card = file === "README.md" && !rest.length ? exam?.cards[folder] : undefined;
  if (!card) return [];
  const paragraph = (label, text) => {
    const node = element("p");
    node.append(element("strong", label), ` ${text}`);
    return node;
  };
  const solution = element("details");
  solution.append(element("summary", readerText.examSolution), element("p", card.solution));
  const lab = element("a", readerText.examLab);
  lab.href = route(card.lab);
  const link = element("p");
  link.append(lab);
  return [element("h2", readerText.exam), paragraph(readerText.examReview, card.concept),
    paragraph(readerText.examProblem, card.prompt), solution, link];
}

// Mermaid is large, so it is fetched only for a page that has a diagram.
let mermaidLoad;
let diagramCount = 0;
function loadMermaid() {
  return mermaidLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "assets/vendor/mermaid.min.js";
    script.onload = () => {
      window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral" });
      resolve(window.mermaid);
    };
    script.onerror = () => {
      mermaidLoad = undefined;
      reject(new Error("could not load Mermaid"));
    };
    document.head.append(script);
  });
}

// Each diagram stays as its source text if it cannot be drawn.
async function drawDiagrams() {
  const request = revision;
  for (const code of ui.article.querySelectorAll("pre > code.language-mermaid")) {
    try {
      const mermaid = await loadMermaid();
      const { svg } = await mermaid.render(`diagram-${++diagramCount}`, code.textContent);
      if (request !== revision) return;
      const figure = element("div", null, "diagram");
      figure.innerHTML = svg;
      code.parentElement.replaceWith(figure);
    } catch (error) {
      console.warn(error);
    }
  }
}

function renderMarkdown(source, path) {
  const template = element("template");
  template.innerHTML = markdown.parse(source);
  const fragment = template.content;
  const ids = new Set([...fragment.querySelectorAll("[id]")].map(node => node.id));
  const outline = element("ul", null, "page-sections");
  outline.setAttribute("aria-label", readerText.outline);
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
  // Appended after rewriting: its links are already reader routes.
  const practice = examPractice(path);
  if (practice.length) {
    const [heading] = practice;
    heading.id = "exam-practice";
    const item = element("li");
    const link = element("a", heading.textContent);
    link.href = route(path, heading.id);
    item.append(link);
    outline.append(item);
    fragment.append(...practice);
  }
  ui.article.replaceChildren(fragment);
  pageSections = outline.childElementCount ? outline : undefined;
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

function markSection() {
  for (const link of pageSections?.querySelectorAll("a") ?? []) {
    if (link.hash === route(selectedPath, readingAnchor)) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

// The viewer is told which guide is open: a source file reads like its guide.
function followTextbook() {
  window.textbook.follow(files.get(selectedPath)?.guide ?? selectedPath ?? "", readingAnchor);
}

function showReadingSection(anchor) {
  scrollToAnchor(anchor);
  lastReadingScroll = readingScroller().scrollTop;
  readingAnchor = anchor;
  markSection();
  followTextbook();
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
  markSection();
  followTextbook();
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

// Returns a function that restores the reading position after the layout has changed.
function holdReadingPosition() {
  followReadingScroll();
  const target = sectionElement(readingAnchor) ?? ui.article;
  const top = target.getBoundingClientRect().top;
  const atStart = readingScroller().scrollTop === 0;
  return () => {
    const scroller = readingScroller();
    scroller.scrollTop = atStart ? 0 : scroller.scrollTop + target.getBoundingClientRect().top - top;
    lastReadingScroll = scroller.scrollTop;
  };
}

function preserveReadingPosition(changeLayout) {
  const restore = holdReadingPosition();
  changeLayout();
  restore();
}

// The viewer opens and closes itself; note the position before it does and restore it after.
let restoreReading;
ui.original.addEventListener("click", () => { restoreReading = holdReadingPosition(); }, true);
ui.original.addEventListener("click", () => {
  const open = splitViewOpen();
  if (open && narrowLibrary.matches) setMenu(false);
  if (open) ui.notes.tabIndex = 0;
  else ui.notes.removeAttribute("tabindex");
  restoreReading();
});

function setMenu(open) {
  ui.library.hidden = !open;
  ui.menu.setAttribute("aria-expanded", String(open));
}

function resetDocument() {
  ui.article.replaceChildren();
  ui.article.classList.remove("code-document");
  ui.article.removeAttribute("aria-busy");
  pageSections = undefined;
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
  resetDocument();
  drawLibrary(path);
  if (!entry) {
    ui.location.textContent = readerText.library;
    document.title = `${readerText.notFound} · ${siteTitle}`;
    ui.article.append(element("h1", readerText.notFound));
    ui.status.textContent = readerText.chooseFile;
    followTextbook();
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
      // Drawn before scrolling to a section, because diagrams change the heights above it.
      await drawDiagrams();
      if (request !== revision) return;
    }
    drawLibrary(path);
    showReadingSection(anchor);
  } catch {
    if (request !== revision) return;
    selectedPath = undefined;
    resetDocument();
    drawLibrary(path);
    followTextbook();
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
    const [library, labels, practice] = await Promise.all([
      loadText("data/index.json"),
      loadText("data/reader-ui.json"),
      loadText("data/exam-prep.json")
    ]);
    exam = JSON.parse(practice);
    readerText = JSON.parse(labels);
    registerFiles(JSON.parse(library));
    ui.menu.querySelector(".show-label").textContent = readerText.showBrowse;
    ui.menu.querySelector(".hide-label").textContent = readerText.hideBrowse;
    setMenu(!narrowLibrary.matches);
    ui.menu.hidden = false;
    narrowLibrary.addEventListener("change", event => preserveReadingPosition(() => setMenu(!event.matches)));
    window.textbook.init();
    window.addEventListener("hashchange", showRoute);
    await showRoute();
  } catch {
    showLibraryError(workspace.dataset.loadMessage);
  }
}

start();
